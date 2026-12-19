import type {
  CreateEmployeeDto,
  CreateUserDto,
  EmployeeLookupQueryDto,
  UpdateEmployeeDto,
  UpdateUserDto,
  UserDto,
  UserStatus,
} from '@alfahd/types';
import type { EmployeeQueryRequestDto } from '../employees/dto/employee-query.dto.js';
import { Role } from '@alfahd/types';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { hash } from 'argon2';
import { and, asc, count, desc, eq, ilike, isNotNull, ne, or } from 'drizzle-orm';
import { DRIZZLE, type Db, type DbOrTx } from '../database/database.module.js';
import { employeeStatusHistory, users, warehouses, type User } from '../database/schema/index.js';
import { ARGON2_OPTIONS, toUserDto } from '../database/schema/mappers.js';
import { EmailService } from '../email/email.service.js';
import { SessionService } from '../redis/session.service.js';
import { escapeHtml } from '../common/utils/html.utils.js';
import {
  isEligibleTechnician,
  validateActiveTechnician,
  validateActiveWarehouseManager,
} from './user-eligibility.js';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly emailService: EmailService,
    private readonly sessionService: SessionService,
  ) {}

  private assertTechnicianWarehouse(role: Role, warehouseId: string | null | undefined): void {
    if (role === Role.TECHNICIAN && !warehouseId) {
      throw new BadRequestException({
        code: 'TECHNICIAN_REQUIRES_WAREHOUSE',
        message: 'Technicians must have an assigned warehouse',
      });
    }
  }

  public async findRowOrThrow(id: string): Promise<User> {
    const rows = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    const user = rows[0];
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  async findByIdForUpdate(id: string, tx: DbOrTx = this.db): Promise<User | null> {
    const [row] = await tx.select().from(users).where(eq(users.id, id)).for('update');
    return row ?? null;
  }

  isEligibleTechnician(
    user: Pick<User, 'role' | 'status' | 'isActive'> & { assignedWarehouseId?: string | null },
    options?: { requireWarehouse?: boolean },
  ): boolean {
    return isEligibleTechnician(user, options);
  }

  async ensureActiveTechnician(
    technicianId: string,
    tx?: DbOrTx,
    actionDescription = 'mutate stock or routers',
  ): Promise<User> {
    const technician = await this.findByIdForUpdate(technicianId, tx);
    return validateActiveTechnician(technician, technicianId, actionDescription);
  }

  async ensureActiveWarehouseManager(managerId: string, tx?: DbOrTx): Promise<User> {
    const manager = await this.findByIdForUpdate(managerId, tx);
    return validateActiveWarehouseManager(manager, managerId);
  }

  async create(dto: CreateUserDto): Promise<UserDto> {
    // The legacy user endpoint cannot assign a warehouse; technicians must be
    // created through the employee endpoint instead.
    this.assertTechnicianWarehouse(dto.role, null);
    const existing = await this.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, dto.email.toLowerCase()))
      .limit(1);
    if (existing.length > 0) {
      throw new ConflictException('Email already in use');
    }
    const passwordHash = await hash(dto.password, ARGON2_OPTIONS);
    const rows = await this.db
      .insert(users)
      .values({ email: dto.email.toLowerCase(), passwordHash, role: dto.role })
      .returning();
    const created = rows[0];
    if (!created) {
      throw new BadRequestException('Failed to create user');
    }
    return toUserDto(created);
  }

  private async assertActiveWarehouseForAssignment(warehouseId: string, tx: DbOrTx): Promise<void> {
    const [wh] = await tx
      .select({ id: warehouses.id, isActive: warehouses.isActive })
      .from(warehouses)
      .where(eq(warehouses.id, warehouseId))
      .for('update')
      .limit(1);

    if (!wh) {
      throw new BadRequestException('Assigned warehouse not found');
    }
    if (!wh.isActive) {
      throw new BadRequestException('Cannot assign employee to a deactivated warehouse');
    }
  }

  async createEmployee(dto: CreateEmployeeDto): Promise<User> {
    const existing = await this.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, dto.email.toLowerCase()))
      .limit(1);
    if (existing.length > 0) {
      throw new ConflictException('Email already in use');
    }

    this.assertTechnicianWarehouse(dto.role, dto.assignedWarehouseId);

    const tempPassword = `Temp-${randomBytes(12).toString('hex')}!Aa1`;
    const passwordHash = await hash(tempPassword, ARGON2_OPTIONS);

    const values = {
      name: dto.name,
      email: dto.email.toLowerCase(),
      passwordHash,
      role: dto.role,
      department: dto.department,
      phone: dto.phone,
      nationalId: dto.nationalId,
      hireDate: dto.hireDate,
      assignedWarehouseId: dto.assignedWarehouseId,
      status: 'ACTIVE' as const,
      isActive: true,
    };

    let created: User | undefined;

    if (dto.assignedWarehouseId) {
      created = await this.db.transaction(async (tx) => {
        await this.assertActiveWarehouseForAssignment(dto.assignedWarehouseId!, tx);
        const rows = await tx.insert(users).values(values).returning();
        return rows[0];
      });
    } else {
      const rows = await this.db.insert(users).values(values).returning();
      created = rows[0];
    }

    if (!created) {
      throw new BadRequestException('Failed to create employee');
    }

    try {
      await this.emailService.send({
        to: dto.email.toLowerCase(),
        subject: 'Welcome to AlFahd EMS - Temporary Credentials',
        text: `Welcome to AlFahd EMS, ${dto.name}!\n\nYour account has been created with temporary password: ${tempPassword}\n\nPlease log in and update your password immediately.`,
        // dto.name is untrusted admin input: interpolating it unescaped would
        // allow HTML injection in the recipient's mail client (CWE-79).
        html: `<p>Welcome to AlFahd EMS, <strong>${escapeHtml(dto.name)}</strong>!</p><p>Your account has been created with temporary password: <code>${tempPassword}</code></p><p>Please log in and update your password immediately.</p>`,
      });
    } catch (error) {
      this.logger.warn(
        `Temporary credentials email delivery failed for ${dto.email}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    return created;
  }

  async findEmployees(query: EmployeeQueryRequestDto): Promise<{ data: User[]; total: number }> {
    const offset = (query.page - 1) * query.pageSize;

    const conditions = [];

    if (query.role) {
      conditions.push(eq(users.role, query.role));
    }
    if (query.department) {
      conditions.push(eq(users.department, query.department));
    }
    if (query.status) {
      conditions.push(eq(users.status, query.status));
    }
    if (query.warehouse_id) {
      conditions.push(eq(users.assignedWarehouseId, query.warehouse_id));
    }
    if (query.q) {
      const search = `%${query.q}%`;
      conditions.push(or(ilike(users.name, search), ilike(users.email, search)));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [totalRows, data] = await Promise.all([
      this.db.select({ value: count() }).from(users).where(whereClause),
      this.db
        .select()
        .from(users)
        .where(whereClause)
        .orderBy(desc(users.createdAt))
        .limit(query.pageSize)
        .offset(offset),
    ]);

    const total = totalRows[0]?.value ? Number(totalRows[0].value) : 0;
    return { data, total };
  }

  async findEmployeesForLookup(query: EmployeeLookupQueryDto): Promise<User[]> {
    const conditions = [];

    if (query.role) {
      conditions.push(eq(users.role, query.role));
    }
    const targetWarehouseId = query.warehouseId ?? query.warehouse_id;
    if (targetWarehouseId) {
      conditions.push(eq(users.assignedWarehouseId, targetWarehouseId));
    }
    if (query.status === 'ACTIVE') {
      conditions.push(and(eq(users.status, 'ACTIVE'), eq(users.isActive, true)));
    } else if (query.status === 'INACTIVE') {
      conditions.push(or(eq(users.status, 'INACTIVE'), eq(users.isActive, false)));
    } else if (query.status === 'ON_LEAVE') {
      conditions.push(and(eq(users.status, 'ON_LEAVE'), eq(users.isActive, true)));
    }
    if (query.q && query.q.trim()) {
      const search = `%${query.q.trim()}%`;
      // Strictly match name only — never search email or phone (PII minimization)
      conditions.push(ilike(users.name, search));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const limit = query.limit && query.limit > 0 ? Math.min(query.limit, 100) : 50;

    return this.db.select().from(users).where(whereClause).orderBy(asc(users.name)).limit(limit);
  }

  async findEmployeeById(id: string): Promise<User> {
    return this.findRowOrThrow(id);
  }

  async updateEmployee(id: string, dto: UpdateEmployeeDto): Promise<User> {
    const user = await this.findRowOrThrow(id);

    this.assertTechnicianWarehouse(
      user.role,
      dto.assignedWarehouseId === undefined ? user.assignedWarehouseId : dto.assignedWarehouseId,
    );

    const updates = {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.department !== undefined ? { department: dto.department } : {}),
      ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
      ...(dto.assignedWarehouseId !== undefined
        ? { assignedWarehouseId: dto.assignedWarehouseId }
        : {}),
      updatedAt: new Date(),
    };

    let updated: User | undefined;

    if (dto.assignedWarehouseId) {
      updated = await this.db.transaction(async (tx) => {
        await this.assertActiveWarehouseForAssignment(dto.assignedWarehouseId!, tx);
        const rows = await tx.update(users).set(updates).where(eq(users.id, id)).returning();
        return rows[0];
      });
    } else {
      const rows = await this.db
        .update(users)
        .set(updates)
        .where(
          dto.assignedWarehouseId === null
            ? and(eq(users.id, id), ne(users.role, Role.TECHNICIAN))
            : eq(users.id, id),
        )
        .returning();
      updated = rows[0];
      if (!updated && dto.assignedWarehouseId === null) {
        this.assertTechnicianWarehouse(Role.TECHNICIAN, null);
      }
    }

    if (!updated) {
      throw new NotFoundException('Employee not found');
    }
    return updated;
  }

  async updateEmployeeStatus(
    id: string,
    status: UserStatus,
    reason: string,
    actorId: string,
  ): Promise<User> {
    // Only INACTIVE deactivates the account flag. ON_LEAVE employees keep a
    // live account and valid sessions (spec: Acceptance Scenario 5); they are
    // simply not ACTIVE, so activity checks keyed on `status` (check-in,
    // assignment eligibility) already exclude them.
    const isActive = status !== 'INACTIVE';
    const updated = await this.db.transaction(async (tx) => {
      const [previous] = await tx
        .select()
        .from(users)
        .where(eq(users.id, id))
        .for('update')
        .limit(1);
      if (!previous) {
        throw new NotFoundException('Employee not found');
      }
      const [row] = await tx
        .update(users)
        .set({ status, isActive, updatedAt: new Date() })
        .where(eq(users.id, id))
        .returning();
      if (!row) {
        throw new NotFoundException('Employee not found');
      }
      await tx.insert(employeeStatusHistory).values({
        employeeId: row.id,
        actorId,
        previousStatus: previous.status,
        status,
        reason,
      });
      return row;
    });

    if (status === 'INACTIVE') {
      await this.sessionService.revokeAllSessions(updated.id);
    }

    return updated;
  }

  async updateProfilePhotoKey(id: string, profilePhotoKey: string | null): Promise<string | null> {
    return this.db.transaction(async (tx) => {
      const [previous] = await tx
        .select({ profilePhotoKey: users.profilePhotoKey })
        .from(users)
        .where(eq(users.id, id))
        .for('update')
        .limit(1);
      if (!previous) {
        throw new NotFoundException('Employee not found');
      }
      await tx
        .update(users)
        .set({ profilePhotoKey, updatedAt: new Date() })
        .where(eq(users.id, id));
      return previous.profilePhotoKey;
    });
  }

  async findAll(): Promise<UserDto[]> {
    const rows = await this.db.select().from(users);
    return rows.map(toUserDto);
  }

  async findOne(id: string): Promise<UserDto> {
    return toUserDto(await this.findRowOrThrow(id));
  }

  async update(id: string, dto: UpdateUserDto, requestingUserId?: string): Promise<UserDto> {
    const user = await this.findRowOrThrow(id);
    if (dto.role !== undefined) {
      this.assertTechnicianWarehouse(dto.role, user.assignedWarehouseId);
    }
    // The self-deactivation guard belongs here (not in the controller) so any
    // caller of update({isActive: false}) enforces it. Missing
    // requestingUserId means an internal call, which skips the guard.
    if (
      dto.isActive === false &&
      requestingUserId !== undefined &&
      user.id.toLowerCase() === requestingUserId.toLowerCase()
    ) {
      throw new BadRequestException('Admin cannot deactivate their own account');
    }
    if (dto.email !== undefined && dto.email !== user.email) {
      const existing = await this.db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, dto.email.toLowerCase()))
        .limit(1);
      if (existing.length > 0) {
        throw new ConflictException('Email already in use');
      }
    }
    const nextStatus: UserStatus | undefined =
      dto.isActive === false
        ? 'INACTIVE'
        : dto.isActive === true && user.status === 'INACTIVE'
          ? 'ACTIVE'
          : undefined;

    const updated = await this.db.transaction(async (tx) => {
      const [previous] = await tx
        .select()
        .from(users)
        .where(eq(users.id, id))
        .for('update')
        .limit(1);
      if (!previous) {
        throw new NotFoundException('User not found');
      }
      const rows = await tx
        .update(users)
        .set({
          ...(dto.email !== undefined ? { email: dto.email.toLowerCase() } : {}),
          ...(dto.role !== undefined ? { role: dto.role } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(nextStatus !== undefined ? { status: nextStatus } : {}),
          updatedAt: new Date(),
        })
        .where(
          dto.role === Role.TECHNICIAN
            ? and(eq(users.id, id), isNotNull(users.assignedWarehouseId))
            : eq(users.id, id),
        )
        .returning();
      const row = rows[0];
      if (!row) {
        if (dto.role === Role.TECHNICIAN) {
          this.assertTechnicianWarehouse(Role.TECHNICIAN, null);
        }
        throw new NotFoundException('User not found');
      }
      if (dto.isActive === false && requestingUserId !== undefined) {
        await tx.insert(employeeStatusHistory).values({
          employeeId: row.id,
          actorId: requestingUserId,
          previousStatus: previous.status,
          status: 'INACTIVE',
          reason: 'Account deactivated',
        });
      }
      return row;
    });
    // Deactivating an account must also terminate its live refresh sessions —
    // otherwise active sessions linger in Redis until natural expiry (both
    // update({ isActive: false }) and updateEmployeeStatus(..., 'INACTIVE')
    // live here in the service rather than in controllers).
    if (dto.isActive === false) {
      await this.sessionService.revokeAllSessions(updated.id);
    }
    return toUserDto(updated);
  }

  async deactivate(id: string, requestingUserId: string): Promise<UserDto> {
    if (id.toLowerCase() === requestingUserId.toLowerCase()) {
      throw new BadRequestException('Admin cannot deactivate their own account');
    }
    // Session revocation happens inside `update` (isActive === false).
    return this.update(id, { isActive: false }, requestingUserId);
  }
}
