"use client";

import { useCallback, useMemo, useState } from "react";
import { Role } from "@alfahd/types";
import { useAuthStore } from "@/core/auth/auth.store";
import { extractErrorMessage, httpStatus } from "@/core/api/errors";
import {
  useCreateEmployee,
  useEmployees,
  useUpdateEmployee,
  useUpdateEmployeeStatus,
} from "@/core/query/use-employees";
import { useWarehouses } from "@/core/query/use-warehouses";
import type {
  CreateEmployeeDto,
  EmployeeDto,
  EmployeeQueryDto,
  UpdateEmployeeDto,
  UpdateEmployeeStatusDto,
} from "@/core/api/types";
import type {
  ActionState,
  EmployeeCapabilities,
  EmployeeFilter,
  EmployeeProps,
  EmployeeRow,
  Mutation,
  Page,
  Remote,
} from "@/phase2-handoff/interfaces";

const DEFAULT_PAGE_SIZE = 20;

export function mapEmployeeToRow(
  employee: EmployeeDto,
  warehouseNames: ReadonlyMap<string, string>
): EmployeeRow {
  return {
    id: employee.id,
    name: employee.name,
    email: employee.email,
    role: employee.role,
    department: employee.department,
    phone: employee.phone,
    nationalId: employee.nationalId,
    hireDate: employee.hireDate,
    status: employee.status,
    assignedWarehouseId: employee.assignedWarehouseId,
    createdAt: employee.createdAt,
    updatedAt: employee.updatedAt,
    warehouseName: employee.assignedWarehouseId
      ? warehouseNames.get(employee.assignedWarehouseId) ?? null
      : null,
    photoUrl: null,
  };
}

/**
 * Picks only backend-supported editable metadata fields so creation-only
 * fields (email, role, nationalId) or status are never silently submitted.
 */
export function sanitizeUpdateEmployeeDto(
  value: UpdateEmployeeDto & Record<string, unknown>
): UpdateEmployeeDto {
  const dto: UpdateEmployeeDto = {};
  if (value.name !== undefined) dto.name = value.name;
  if (value.department !== undefined) dto.department = value.department;
  if (value.phone !== undefined) dto.phone = value.phone;
  if (value.hireDate !== undefined) dto.hireDate = value.hireDate;
  if (value.assignedWarehouseId !== undefined) {
    dto.assignedWarehouseId = value.assignedWarehouseId;
  }
  return dto;
}

export function buildQueryParams(filter: EmployeeFilter): EmployeeQueryDto {
  const params: EmployeeQueryDto = {
    page: filter.page ?? 1,
    pageSize: filter.pageSize ?? DEFAULT_PAGE_SIZE,
  };
  if (filter.q?.trim()) params.q = filter.q.trim();
  if (filter.role) params.role = filter.role;
  if (filter.department) params.department = filter.department;
  if (filter.status) params.status = filter.status;
  if (filter.warehouse_id) params.warehouse_id = filter.warehouse_id;
  return params;
}

export function toMutationState<T>(
  isPending: boolean,
  isError: boolean,
  error: unknown,
  fallbackMessage: string
): Mutation<T> {
  if (!isError) {
    return { pending: isPending, error: null, fieldErrors: {}, conflict: null };
  }
  const message = extractErrorMessage(error, fallbackMessage);
  const status = httpStatus(error);
  return {
    pending: isPending,
    error: message,
    fieldErrors: {},
    conflict: status === 409 ? message : null,
  };
}

export interface UseEmployeesControllerResult extends EmployeeProps {
  warehouses: { id: string; name: string }[];
  isFetching: boolean;
}

export function useEmployeesController(): UseEmployeesControllerResult {
  const role = useAuthStore((s) => s.user?.role);
  const isAdmin = role === Role.ADMIN;

  const [filter, setFilter] = useState<EmployeeFilter>({
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });

  const queryParams = useMemo(() => buildQueryParams(filter), [filter]);
  const employeesQuery = useEmployees(queryParams, { enabled: isAdmin });
  const warehousesQuery = useWarehouses({ limit: 100, offset: 0 }, { enabled: isAdmin });

  const createMutation = useCreateEmployee();
  const updateMutation = useUpdateEmployee();
  const statusMutation = useUpdateEmployeeStatus();

  const warehouseNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const wh of warehousesQuery.warehouses) {
      map.set(wh.id, wh.name);
    }
    return map;
  }, [warehousesQuery.warehouses]);

  const warehouses = useMemo(
    () => warehousesQuery.warehouses.map((wh) => ({ id: wh.id, name: wh.name })),
    [warehousesQuery.warehouses]
  );

  const data: Remote<Page<EmployeeRow>> = useMemo(() => {
    if (employeesQuery.isLoading) {
      return { kind: "loading" };
    }
    if (employeesQuery.isError) {
      return {
        kind: "error",
        message: employeesQuery.error ?? "تعذر تحميل بيانات الموظفين",
        retry: () => void employeesQuery.refetch(),
      };
    }
    if (employeesQuery.employees.length === 0) {
      return { kind: "empty" };
    }
    return {
      kind: "ready",
      value: {
        items: employeesQuery.employees.map((emp) => mapEmployeeToRow(emp, warehouseNames)),
        total: employeesQuery.total,
        page: employeesQuery.page,
        pageSize: employeesQuery.pageSize,
      },
    };
  }, [employeesQuery, warehouseNames]);

  const capabilities: EmployeeCapabilities = useMemo(
    () => ({
      create: isAdmin,
      edit: isAdmin,
      changeStatus: isAdmin,
      uploadPhoto: false,
    }),
    [isAdmin]
  );

  const onFilterChange = useCallback((nextFilter: EmployeeFilter) => {
    setFilter((prev) => ({
      ...nextFilter,
      page: 1,
      pageSize: nextFilter.pageSize ?? prev.pageSize ?? DEFAULT_PAGE_SIZE,
    }));
  }, []);

  const onPageChange = useCallback((page: number) => {
    setFilter((prev) => ({ ...prev, page: Math.max(1, page) }));
  }, []);

  const onCreate = useCallback(
    async (value: CreateEmployeeDto) => {
      await createMutation.mutateAsync(value);
    },
    [createMutation]
  );

  const onUpdate = useCallback(
    async (id: string, value: UpdateEmployeeDto) => {
      const sanitized = sanitizeUpdateEmployeeDto(
        value as UpdateEmployeeDto & Record<string, unknown>
      );
      await updateMutation.mutateAsync({ id, dto: sanitized });
    },
    [updateMutation]
  );

  const onStatus = useCallback(
    async (id: string, value: UpdateEmployeeStatusDto) => {
      await statusMutation.mutateAsync({ id, dto: value });
    },
    [statusMutation]
  );

  const onPhoto = useCallback(async (_id: string, _file: File) => {
    // Photo upload integration is owned by #73 (A8).
  }, []);

  const photoAction: ActionState = { pending: false, error: null, conflict: null };

  return {
    data,
    filter,
    capabilities,
    onFilterChange,
    onPageChange,
    actions: {
      create: toMutationState<CreateEmployeeDto>(
        createMutation.isPending,
        createMutation.isError,
        createMutation.error,
        "تعذر إنشاء الموظف"
      ),
      update: toMutationState<UpdateEmployeeDto>(
        updateMutation.isPending,
        updateMutation.isError,
        updateMutation.error,
        "تعذر تحديث بيانات الموظف"
      ),
      status: toMutationState<UpdateEmployeeStatusDto>(
        statusMutation.isPending,
        statusMutation.isError,
        statusMutation.error,
        "تعذر تغيير حالة الموظف"
      ),
      photo: photoAction,
    },
    createdPhotoRetry: null,
    onCreate,
    onUpdate,
    onStatus,
    onPhoto,
    warehouses,
    isFetching: employeesQuery.isFetching,
  };
}
