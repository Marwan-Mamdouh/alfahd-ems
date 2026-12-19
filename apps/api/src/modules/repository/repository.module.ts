import { Global, Module } from '@nestjs/common';
import { RepositoryService } from './repository.service.js';
import { ProductsRepository } from './repositories/products.repository.js';
import { WarehousesRepository } from './repositories/warehouses.repository.js';
import { InventoryRepository } from './repositories/inventory.repository.js';
import { RoutersRepository } from './repositories/routers.repository.js';
import { IpRepository } from './repositories/ip.repository.js';
import { UsersRepository } from './repositories/users.repository.js';
import { TechnicianLocationsRepository } from './repositories/technician-locations.repository.js';
import { TicketRoutesRepository } from './repositories/ticket-routes.repository.js';
import { DeviceTokensRepository } from './repositories/device-tokens.repository.js';
import { CustomersRepository } from './repositories/customers.repository.js';
import { TicketsRepository } from './repositories/tickets.repository.js';

@Global()
@Module({
  providers: [
    RepositoryService,
    ProductsRepository,
    WarehousesRepository,
    InventoryRepository,
    RoutersRepository,
    IpRepository,
    UsersRepository,
    TechnicianLocationsRepository,
    TicketRoutesRepository,
    DeviceTokensRepository,
    CustomersRepository,
    TicketsRepository,
  ],
  exports: [
    RepositoryService,
    ProductsRepository,
    WarehousesRepository,
    InventoryRepository,
    RoutersRepository,
    IpRepository,
    UsersRepository,
    TechnicianLocationsRepository,
    TicketRoutesRepository,
    DeviceTokensRepository,
    CustomersRepository,
    TicketsRepository,
  ],
})
export class RepositoryModule {}
