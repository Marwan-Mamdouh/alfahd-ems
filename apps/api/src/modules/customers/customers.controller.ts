import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@alfahd/types';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CustomersService } from './customers.service.js';
import { routes } from '../../common/constants/routes.constants.js';
import { CreateCustomerDto, QueryCustomersDto, UpdateCustomerDto } from './dto/index.js';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { Roles } from '../../auth/decorators/roles.decorator.js';

@ApiTags('customers')
@ApiBearerAuth()
@Controller(routes.customers.root)
@UseGuards(JwtAuthGuard)
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Post()
  @Roles(Role.ADMIN, Role.CS)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new customer stub' })
  @ApiCreatedResponse({ description: 'Customer stub created successfully' })
  @ApiBadRequestResponse({ description: 'Validation failed or invalid GPS coordinates' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin or CS role' })
  async create(@Body() createCustomerDto: CreateCustomerDto) {
    return this.customersService.createCustomer(createCustomerDto);
  }

  @Get()
  @Roles(Role.ADMIN, Role.CS, Role.TECHNICIAN)
  @ApiOperation({ summary: 'List customers with status filter, search, and pagination' })
  @ApiOkResponse({ description: 'Paginated customers list' })
  @ApiBadRequestResponse({ description: 'Invalid query parameters' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin, CS, or Technician role' })
  async findAll(@Query() query: QueryCustomersDto) {
    return this.customersService.findAll(query);
  }

  @Get(routes.customers.id)
  @Roles(Role.ADMIN, Role.CS, Role.TECHNICIAN)
  @ApiOperation({ summary: 'Get customer stub details by ID' })
  @ApiParam({ name: 'id', description: 'Customer UUID' })
  @ApiOkResponse({ description: 'Customer stub details' })
  @ApiBadRequestResponse({ description: 'Invalid customer UUID' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin, CS, or Technician role' })
  @ApiNotFoundResponse({ description: 'Customer not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.customersService.findById(id);
  }

  @Patch(routes.customers.id)
  @Roles(Role.ADMIN, Role.CS)
  @ApiOperation({ summary: 'Update customer stub profile, coordinates, or soft status' })
  @ApiParam({ name: 'id', description: 'Customer UUID' })
  @ApiOkResponse({ description: 'Customer stub updated successfully' })
  @ApiBadRequestResponse({ description: 'Validation failed or invalid status/GPS' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin or CS role' })
  @ApiNotFoundResponse({ description: 'Customer not found' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateCustomerDto: UpdateCustomerDto,
  ) {
    return this.customersService.update(id, updateCustomerDto);
  }
}
