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
} from '@nestjs/common';
import { Role } from '@alfahd/types';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiExtraModels,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import { CustomersService } from './customers.service.js';
import { routes } from '../../common/constants/routes.constants.js';
import {
  CreateCustomerDto,
  CustomerListResponseDto,
  CustomerResponseDto,
  QueryCustomersDto,
  UpdateCustomerDto,
} from './dto/index.js';
import { Roles } from '../../auth/decorators/roles.decorator.js';

@ApiTags('customers')
@ApiBearerAuth()
@ApiExtraModels(CustomerResponseDto, CustomerListResponseDto)
@Controller(routes.customers.root)
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Post()
  @Roles(Role.ADMIN, Role.CS)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a new customer stub',
    description:
      'Creates a customer stub with non-empty trimmed name, phone, and address, plus optional GPS coordinates.',
  })
  @ApiCreatedResponse({
    description: 'Customer stub created successfully',
    schema: {
      type: 'object',
      properties: { data: { $ref: getSchemaPath(CustomerResponseDto) } },
      required: ['data'],
    },
  })
  @ApiBadRequestResponse({ description: 'Validation failed or invalid GPS coordinates' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin or CS role' })
  async create(@Body() createCustomerDto: CreateCustomerDto) {
    return this.customersService.createCustomer(createCustomerDto);
  }

  @Get()
  @Roles(Role.ADMIN, Role.CS, Role.TECHNICIAN)
  @ApiOperation({
    summary: 'List customers with status filter, search, and pagination',
    description:
      'Returns a paginated list of customer stubs filtered by optional status and escaped name/phone search.',
  })
  @ApiOkResponse({
    description: 'Paginated customers list',
    schema: {
      type: 'object',
      properties: { data: { $ref: getSchemaPath(CustomerListResponseDto) } },
      required: ['data'],
    },
  })
  @ApiBadRequestResponse({ description: 'Invalid query parameters' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin, CS, or Technician role' })
  async findAll(@Query() query: QueryCustomersDto) {
    return this.customersService.findAll(query);
  }

  @Get(routes.customers.id)
  @Roles(Role.ADMIN, Role.CS, Role.TECHNICIAN)
  @ApiOperation({
    summary: 'Get customer stub details by ID',
    description: 'Returns a single customer stub record by UUID.',
  })
  @ApiParam({ name: 'id', description: 'Customer UUID' })
  @ApiOkResponse({
    description: 'Customer stub details',
    schema: {
      type: 'object',
      properties: { data: { $ref: getSchemaPath(CustomerResponseDto) } },
      required: ['data'],
    },
  })
  @ApiBadRequestResponse({ description: 'Invalid customer UUID' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin, CS, or Technician role' })
  @ApiNotFoundResponse({ description: 'Customer not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.customersService.findById(id);
  }

  @Patch(routes.customers.id)
  @Roles(Role.ADMIN, Role.CS)
  @ApiOperation({
    summary: 'Update customer stub profile, coordinates, or soft status',
    description:
      'Updates customer stub fields. Non-nullable fields reject null with 400; gpsLat and gpsLng accept null to clear.',
  })
  @ApiParam({ name: 'id', description: 'Customer UUID' })
  @ApiOkResponse({
    description: 'Customer stub updated successfully',
    schema: {
      type: 'object',
      properties: { data: { $ref: getSchemaPath(CustomerResponseDto) } },
      required: ['data'],
    },
  })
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
