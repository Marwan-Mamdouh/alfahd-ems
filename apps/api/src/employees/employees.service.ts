import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import type { EmployeeDto, EmployeeLookupDto, UserStatus } from '@alfahd/types';
import { Role } from '@alfahd/types';
import { UsersService } from '../users/users.service.js';
import { StorageService } from '../storage/storage.interface.js';
import { SessionService } from '../redis/session.service.js';
import { getImageMimeTypeFromBuffer } from '../common/utils/file.utils.js';
import { toEmployeeDto, toEmployeeLookupDto } from '../database/schema/mappers.js';
import type { CreateEmployeeRequestDto } from './dto/create-employee.dto.js';
import type { UpdateEmployeeRequestDto } from './dto/update-employee.dto.js';
import type { EmployeeQueryRequestDto } from './dto/employee-query.dto.js';
import type { EmployeeLookupQueryRequestDto } from './dto/employee-lookup-query.dto.js';
import type { JwtUser } from '../auth/strategies/jwt.strategy.js';
import type { User } from '../database/schema/index.js';

@Injectable()
export class EmployeesService {
  private readonly logger = new Logger(EmployeesService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly storageService: StorageService,
    private readonly sessionService: SessionService,
  ) {}

  private mapEmployee(user: User): EmployeeDto {
    const photoUrl = user.profilePhotoKey
      ? this.storageService.getOptimizedUrl(user.profilePhotoKey)
      : null;
    return toEmployeeDto(user, photoUrl);
  }

  async create(dto: CreateEmployeeRequestDto): Promise<EmployeeDto> {
    const user = await this.usersService.createEmployee(dto);
    return this.mapEmployee(user);
  }

  async findAll(query: EmployeeQueryRequestDto): Promise<{
    data: EmployeeDto[];
    meta: { page: number; pageSize: number; total: number };
  }> {
    // Defaults and bounds (1..100) come from EmployeeQueryRequestDto via the
    // global ValidationPipe — no service-side clamping.
    const result = await this.usersService.findEmployees(query);
    return {
      data: result.data.map((user) => this.mapEmployee(user)),
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        total: result.total,
      },
    };
  }

  async lookup(query: EmployeeLookupQueryRequestDto): Promise<EmployeeLookupDto[]> {
    const users = await this.usersService.findEmployeesForLookup(query);
    return users.map(toEmployeeLookupDto);
  }

  async findOne(id: string, currentUser?: JwtUser): Promise<EmployeeDto> {
    if (currentUser && currentUser.role !== Role.ADMIN && currentUser.userId !== id) {
      throw new ForbiddenException('Access denied');
    }
    const user = await this.usersService.findEmployeeById(id);
    return this.mapEmployee(user);
  }

  async update(id: string, dto: UpdateEmployeeRequestDto): Promise<EmployeeDto> {
    const user = await this.usersService.updateEmployee(id, dto);
    return this.mapEmployee(user);
  }

  async updateStatus(
    id: string,
    status: UserStatus,
    reason: string,
    actorId: string,
  ): Promise<EmployeeDto> {
    if (!reason || !reason.trim()) {
      throw new BadRequestException('Reason is mandatory for status changes');
    }
    if (status === 'INACTIVE' && id.toLowerCase() === actorId.toLowerCase()) {
      throw new BadRequestException('Admin cannot deactivate their own account');
    }

    const updatedUser = await this.usersService.updateEmployeeStatus(id, status, reason, actorId);

    // If status is changed to INACTIVE, revoke all active sessions in Redis
    if (status === 'INACTIVE') {
      await this.sessionService.revokeAllSessions(updatedUser.id);
    }

    return this.mapEmployee(updatedUser);
  }

  async uploadPhoto(
    id: string,
    file?: Express.Multer.File,
  ): Promise<{ profilePhotoKey: string; url: string }> {
    if (!file || !file.buffer) {
      throw new BadRequestException('Photo file is required');
    }

    // 5 MB limit
    if (file.buffer.length > 5 * 1024 * 1024) {
      throw new BadRequestException('File size exceeds the 5 MB limit');
    }

    // Validate magic bytes
    const mimeType = getImageMimeTypeFromBuffer(file.buffer);
    if (!mimeType) {
      throw new BadRequestException('Invalid file type: only JPEG and PNG are allowed');
    }

    await this.usersService.findEmployeeById(id);

    const uploadResult = await this.storageService.uploadFile(
      file.buffer,
      'employees/photos',
      mimeType,
    );

    let oldPhotoKey: string | null;
    try {
      oldPhotoKey = await this.usersService.updateProfilePhotoKey(id, uploadResult.publicId);
    } catch (dbError) {
      // Rollback compensation: delete uploaded asset from Cloudinary
      try {
        await this.storageService.deleteFile(uploadResult.publicId);
      } catch (error) {
        this.logger.warn(
          `Failed to delete rolled-back profile photo ${uploadResult.publicId}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      throw dbError;
    }

    // Upon successful database update, delete previous asset if existed
    if (oldPhotoKey) {
      try {
        await this.storageService.deleteFile(oldPhotoKey);
      } catch (error) {
        // Deletion failure must not fail the request, but it must be visible
        // server-side: silently swallowed errors leak orphaned assets.
        this.logger.warn(
          `Failed to delete superseded profile photo ${oldPhotoKey} from storage: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    return {
      profilePhotoKey: uploadResult.publicId,
      url: uploadResult.url,
    };
  }
}
