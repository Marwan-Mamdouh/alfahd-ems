import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@alfahd/types';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { WarehousesService } from './warehouses.service.js';
import { routes } from '../../common/constants/routes.constants.js';
import { CreateWarehouseDto, UpdateWarehouseDto, QueryWarehousesDto } from './dto/index.js';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { Roles } from '../../auth/decorators/roles.decorator.js';

@ApiTags('warehouses')
@ApiBearerAuth()
@Controller(routes.warehouses.root)
@UseGuards(JwtAuthGuard)
export class WarehousesController {
  constructor(private readonly warehousesService: WarehousesService) {}

  @Post()
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new warehouse' })
  @ApiCreatedResponse({ description: 'Warehouse created successfully' })
  @ApiBadRequestResponse({ description: 'Validation failed or ineligible manager role' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin role' })
  @ApiNotFoundResponse({ description: 'Assigned manager not found' })
  @ApiConflictResponse({
    description: 'Warehouse name already exists or assigned manager is inactive/on leave',
  })
  async create(@Body() createWarehouseDto: CreateWarehouseDto) {
    return this.warehousesService.createWarehouse(createWarehouseDto);
  }

  @Get()
  @Roles(Role.ADMIN, Role.WAREHOUSE_STAFF, Role.CS)
  @ApiOperation({ summary: 'List warehouses with search and pagination' })
  @ApiOkResponse({ description: 'Paginated warehouses list' })
  @ApiBadRequestResponse({ description: 'Invalid query parameters' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin, Warehouse Staff, or CS role' })
  async findAll(@Query() query: QueryWarehousesDto) {
    return this.warehousesService.findAll(query);
  }

  @Get(routes.warehouses.id)
  @Roles(Role.ADMIN, Role.WAREHOUSE_STAFF, Role.CS)
  @ApiOperation({ summary: 'Get warehouse details by ID' })
  @ApiParam({ name: 'id', description: 'Warehouse UUID' })
  @ApiOkResponse({ description: 'Warehouse details' })
  @ApiBadRequestResponse({ description: 'Invalid warehouse UUID' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin, Warehouse Staff, or CS role' })
  @ApiNotFoundResponse({ description: 'Warehouse not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.warehousesService.findById(id);
  }

  @Patch(routes.warehouses.id)
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Update warehouse details' })
  @ApiParam({ name: 'id', description: 'Warehouse UUID' })
  @ApiOkResponse({ description: 'Warehouse updated successfully' })
  @ApiBadRequestResponse({ description: 'Validation failed or ineligible manager role' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin role' })
  @ApiNotFoundResponse({ description: 'Warehouse or assigned manager not found' })
  @ApiConflictResponse({
    description: 'Warehouse name already taken or assigned manager is inactive/on leave',
  })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateWarehouseDto: UpdateWarehouseDto,
  ) {
    return this.warehousesService.update(id, updateWarehouseDto);
  }

  @Delete(routes.warehouses.id)
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-deactivate a warehouse' })
  @ApiParam({ name: 'id', description: 'Warehouse UUID' })
  @ApiNoContentResponse({ description: 'Warehouse deactivated successfully' })
  @ApiBadRequestResponse({ description: 'Invalid warehouse UUID' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin role' })
  @ApiNotFoundResponse({ description: 'Warehouse not found' })
  @ApiConflictResponse({
    description: 'Warehouse has active inventory, staff, located routers, or active custody',
  })
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.warehousesService.remove(id);
  }
}
