import {
  Inject,
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { eq } from 'drizzle-orm';
import { Role } from '@alfahd/types';
import * as schema from '../../../database/schema/index.js';
import { users, type User } from '../../../database/schema/index.js';
import { DRIZZLE } from '../../../database/database.module.js';
import { BaseRepository } from './base.repository.js';

function assertActiveEmployee(
  user: User | null | undefined,
  options: {
    id: string;
    entityLabel: string;
    allowedRoles: readonly Role[];
    roleError: (role: Role) => string;
    inactiveError: (name: string, effectiveStatus: string) => string;
  },
): User {
  if (!user) {
    throw new NotFoundException(`${options.entityLabel} with ID "${options.id}" was not found`);
  }
  if (!options.allowedRoles.includes(user.role)) {
    throw new BadRequestException(options.roleError(user.role));
  }
  if (user.status !== 'ACTIVE' || !user.isActive) {
    const effectiveStatus = !user.isActive ? 'INACTIVE' : user.status;
    throw new ConflictException(options.inactiveError(user.name, effectiveStatus));
  }
  return user;
}

/**
 * Shared domain validator ensuring an employee exists, has TECHNICIAN role,
 * and is currently ACTIVE. Used across inventory and router operations to prevent drift.
 */
export function validateActiveTechnician(
  technician: User | null | undefined,
  technicianId: string,
  actionDescription = 'mutate stock or routers',
): User {
  return assertActiveEmployee(technician, {
    id: technicianId,
    entityLabel: 'Technician',
    allowedRoles: [Role.TECHNICIAN],
    roleError: (role) =>
      `Employee with ID "${technicianId}" does not have role TECHNICIAN (Role: ${role})`,
    inactiveError: (name, effectiveStatus) =>
      `Cannot ${actionDescription} for technician "${name}" because status is ${effectiveStatus}`,
  });
}

export const WAREHOUSE_MANAGER_ROLES: readonly Role[] = [Role.ADMIN, Role.WAREHOUSE_STAFF];

/**
 * Shared domain validator ensuring a warehouse manager exists, has ADMIN or
 * WAREHOUSE_STAFF role, and is currently ACTIVE.
 */
export function validateActiveWarehouseManager(
  manager: User | null | undefined,
  managerId: string,
): User {
  return assertActiveEmployee(manager, {
    id: managerId,
    entityLabel: 'Manager',
    allowedRoles: WAREHOUSE_MANAGER_ROLES,
    roleError: (role) =>
      `Employee with ID "${managerId}" cannot be assigned as a warehouse manager (Role: ${role}; must be ADMIN or WAREHOUSE_STAFF)`,
    inactiveError: (name, effectiveStatus) =>
      `Cannot assign warehouse manager "${name}" because status is ${effectiveStatus}`,
  });
}

@Injectable()
export class UsersRepository extends BaseRepository<
  User,
  typeof users.$inferInsert,
  typeof users,
  typeof schema
> {
  constructor(@Inject(DRIZZLE) protected override readonly db: NodePgDatabase<typeof schema>) {
    super(db, users);
  }

  private getClient(tx?: NodePgDatabase<typeof schema>): NodePgDatabase<typeof schema> {
    return tx ?? this.db;
  }

  override async findById(id: string, tx?: NodePgDatabase<typeof schema>): Promise<User | null> {
    const client = this.getClient(tx);
    const [row] = await client.select().from(users).where(eq(users.id, id));
    return row ?? null;
  }

  async findByIdForUpdate(id: string, tx?: NodePgDatabase<typeof schema>): Promise<User | null> {
    const client = this.getClient(tx);
    const [row] = await client.select().from(users).where(eq(users.id, id)).for('update');
    return row ?? null;
  }

  /**
   * Revalidates technician existence, TECHNICIAN role, and ACTIVE status under transaction lock.
   */
  async ensureActiveTechnician(
    technicianId: string,
    tx?: NodePgDatabase<typeof schema>,
    actionDescription = 'mutate stock or routers',
  ): Promise<User> {
    const technician = await this.findByIdForUpdate(technicianId, tx);
    return validateActiveTechnician(technician, technicianId, actionDescription);
  }

  /**
   * Revalidates warehouse manager existence, ADMIN/WAREHOUSE_STAFF role, and ACTIVE status under transaction lock.
   */
  async ensureActiveWarehouseManager(
    managerId: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<User> {
    const manager = await this.findByIdForUpdate(managerId, tx);
    return validateActiveWarehouseManager(manager, managerId);
  }
}
