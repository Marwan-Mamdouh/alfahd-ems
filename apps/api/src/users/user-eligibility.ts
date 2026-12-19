import { Role, type UserStatus } from '@alfahd/types';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { User } from '../database/schema/index.js';

export const WAREHOUSE_MANAGER_ROLES: readonly Role[] = [Role.ADMIN, Role.WAREHOUSE_STAFF];

/**
 * Resolves the effective account status across both `isActive` and `status`.
 * An `isActive === false` flag always takes precedence as `INACTIVE`.
 */
export function getEffectiveUserStatus(user: Pick<User, 'status' | 'isActive'>): UserStatus {
  return user.isActive === false ? 'INACTIVE' : ((user.status as UserStatus) ?? 'ACTIVE');
}

/**
 * Canonical **account-level** technician eligibility predicate.
 * Checks `role === TECHNICIAN`, `status === 'ACTIVE'`, and `isActive !== false`.
 * Pass `{ requireWarehouse: true }` when callers require an assigned warehouse.
 *
 * Phase 3 dispatch (M3b/M3c) layers daily ticket cap, warehouse GPS, and
 * intraday check-in on top per `GLOSSARY.md`.
 */
export function isEligibleTechnician(
  user: Pick<User, 'role' | 'status' | 'isActive'> & { assignedWarehouseId?: string | null },
  options?: { requireWarehouse?: boolean },
): boolean {
  if (user.role !== Role.TECHNICIAN || getEffectiveUserStatus(user) !== 'ACTIVE') {
    return false;
  }
  if (options?.requireWarehouse && !user.assignedWarehouseId) {
    return false;
  }
  return true;
}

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
    const effectiveStatus = getEffectiveUserStatus(user);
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
