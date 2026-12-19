import { Inject, Injectable } from '@nestjs/common';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { eq } from 'drizzle-orm';
import * as schema from '../../../database/schema/index.js';
import { users, type User } from '../../../database/schema/index.js';
import { DRIZZLE, type DbOrTx } from '../../../database/database.module.js';
import {
  WAREHOUSE_MANAGER_ROLES,
  getEffectiveUserStatus,
  isEligibleTechnician,
  validateActiveTechnician,
  validateActiveWarehouseManager,
} from '../../../users/user-eligibility.js';
import { BaseRepository } from './base.repository.js';

export {
  WAREHOUSE_MANAGER_ROLES,
  getEffectiveUserStatus,
  isEligibleTechnician,
  validateActiveTechnician,
  validateActiveWarehouseManager,
};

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

  private getClient(tx?: DbOrTx): DbOrTx {
    return tx ?? this.db;
  }

  override async findById(id: string, tx?: DbOrTx): Promise<User | null> {
    const client = this.getClient(tx);
    const [row] = await client.select().from(users).where(eq(users.id, id));
    return row ?? null;
  }

  async findByIdForUpdate(id: string, tx?: DbOrTx): Promise<User | null> {
    const client = this.getClient(tx);
    const [row] = await client.select().from(users).where(eq(users.id, id)).for('update');
    return row ?? null;
  }

  /**
   * Revalidates technician existence, TECHNICIAN role, and ACTIVE status under transaction lock.
   */
  async ensureActiveTechnician(
    technicianId: string,
    tx?: DbOrTx,
    actionDescription = 'mutate stock or routers',
  ): Promise<User> {
    const technician = await this.findByIdForUpdate(technicianId, tx);
    return validateActiveTechnician(technician, technicianId, actionDescription);
  }

  /**
   * Revalidates warehouse manager existence, ADMIN/WAREHOUSE_STAFF role, and ACTIVE status under transaction lock.
   */
  async ensureActiveWarehouseManager(managerId: string, tx?: DbOrTx): Promise<User> {
    const manager = await this.findByIdForUpdate(managerId, tx);
    return validateActiveWarehouseManager(manager, managerId);
  }
}
