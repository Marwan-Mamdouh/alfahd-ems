"use client";

import { useCallback, useMemo, useState } from "react";
import { Role, type Department } from "@alfahd/types";
import { useAuthStore } from "@/core/auth/auth.store";
import { extractErrorMessage, httpStatus } from "@/core/api/errors";
import {
  useCreateEmployee,
  useEmployee,
  useEmployees,
  useUpdateEmployee,
  useUpdateEmployeeStatus,
} from "@/core/query/use-employees";
import { useAllWarehouses } from "@/core/query/use-warehouses";
import { submitEmployeeForm, type EmployeeFormValues } from "./employee-form";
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

export type WarehouseOption = { id: string; name: string };
export type EmployeeFormSubmitResult = { ok: true } | { ok: false; error: string };
export type EmployeeFormSubmit = (
  values: EmployeeFormValues,
  employee: EmployeeRow | null,
  warehouses: readonly WarehouseOption[]
) => Promise<EmployeeFormSubmitResult>;

/** Controller-supplied inputs that keep EmployeesPresenter free of transport. */
export type EmployeeContainerExtras = {
  warehouses: WarehouseOption[];
  warehouseLookup: Remote<readonly WarehouseOption[]>;
  isFetching: boolean;
  detail: Remote<EmployeeRow>;
  onOpenDetail: (employeeId: string) => void;
  onCloseDetail: () => void;
  onSubmitForm: EmployeeFormSubmit;
};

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
 * Picks and normalizes backend-supported editable metadata fields so creation-only /
 * immutable fields (email, role, nationalId, hireDate) or status are never
 * silently submitted, and blank optional fields (`phone`, `assignedWarehouseId`)
 * normalize to `null` for clearing.
 */
export function sanitizeUpdateEmployeeDto(
  value: UpdateEmployeeDto & Record<string, unknown>
): UpdateEmployeeDto {
  const dto: UpdateEmployeeDto = {};
  if (value.name !== undefined) {
    dto.name = typeof value.name === "string" ? value.name.trim() : value.name;
  }
  if (value.department !== undefined) dto.department = value.department;
  if (value.phone !== undefined) {
    dto.phone = typeof value.phone === "string" ? value.phone.trim() || null : value.phone;
  }
  if (value.assignedWarehouseId !== undefined) {
    dto.assignedWarehouseId =
      typeof value.assignedWarehouseId === "string"
        ? value.assignedWarehouseId.trim() || null
        : value.assignedWarehouseId;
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

export function applyFilterChange(
  prev: EmployeeFilter,
  nextFilter: EmployeeFilter
): EmployeeFilter {
  return {
    ...nextFilter,
    page: 1,
    pageSize: nextFilter.pageSize ?? prev.pageSize ?? DEFAULT_PAGE_SIZE,
  };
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

function toRemote<T>(
  isLoading: boolean,
  isError: boolean,
  error: string | null,
  fallbackMessage: string,
  value: T | null | undefined,
  retry: () => void
): Remote<T> {
  if (isLoading) return { kind: "loading" };
  if (isError) return { kind: "error", message: error ?? fallbackMessage, retry };
  if (value === null || value === undefined) return { kind: "empty" };
  return { kind: "ready", value };
}

export function adaptFormToCreateDto(values: EmployeeFormValues): CreateEmployeeDto {
  return {
    name: values.name,
    email: values.email,
    role: values.role as CreateEmployeeDto["role"],
    ...(values.department ? { department: values.department as Department } : {}),
    ...(values.phone ? { phone: values.phone } : {}),
    ...(values.warehouseId ? { assignedWarehouseId: values.warehouseId } : {}),
  };
}

export function adaptFormToUpdateDto(values: EmployeeFormValues): UpdateEmployeeDto {
  return sanitizeUpdateEmployeeDto({
    name: values.name,
    ...(values.department ? { department: values.department as Department } : {}),
    phone: values.phone,
    assignedWarehouseId: values.warehouseId,
  });
}

export function hasMetadataChanged(dto: UpdateEmployeeDto, row: EmployeeRow): boolean {
  const baseline = sanitizeUpdateEmployeeDto({
    name: row.name,
    ...(row.department ? { department: row.department } : {}),
    phone: row.phone ?? null,
    assignedWarehouseId: row.assignedWarehouseId ?? null,
  });
  return (
    dto.name !== baseline.name ||
    dto.department !== baseline.department ||
    dto.phone !== baseline.phone ||
    dto.assignedWarehouseId !== baseline.assignedWarehouseId
  );
}

/** Pure submit orchestration shared by the controller and its unit tests. */
export async function submitEmployeeFormWithHandlers(
  values: EmployeeFormValues,
  employee: EmployeeRow | null,
  warehouses: readonly WarehouseOption[],
  handlers: {
    onCreate: (dto: CreateEmployeeDto) => Promise<void>;
    onUpdate: (id: string, dto: UpdateEmployeeDto) => Promise<void>;
    onStatus: (id: string, dto: UpdateEmployeeStatusDto) => Promise<void>;
  }
): Promise<EmployeeFormSubmitResult> {
  const result = await submitEmployeeForm(values, employee, warehouses, async (cleanedValues) => {
    if (!employee) {
      await handlers.onCreate(adaptFormToCreateDto(cleanedValues));
      return;
    }

    const statusChanged = cleanedValues.status !== employee.status;
    const updateDto = adaptFormToUpdateDto(cleanedValues);

    if (statusChanged && hasMetadataChanged(updateDto, employee)) {
      throw new Error("يرجى حفظ تعديل البيانات أو تغيير الحالة كلٌ على حدة.");
    }

    if (statusChanged) {
      await handlers.onStatus(employee.id, {
        status: cleanedValues.status,
        reason: cleanedValues.statusReason,
      });
      return;
    }

    await handlers.onUpdate(employee.id, updateDto);
  });

  return result.ok ? { ok: true } : { ok: false, error: result.error };
}

export interface UseEmployeesControllerResult extends EmployeeProps, EmployeeContainerExtras {}

function useIsAdmin(): boolean {
  return useAuthStore((s) => s.user?.role) === Role.ADMIN;
}

function useWarehouseLookupData(enabled: boolean) {
  const warehousesQuery = useAllWarehouses({ enabled });

  const warehouseNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const wh of warehousesQuery.warehouses) {
      map.set(wh.id, wh.name);
    }
    return map;
  }, [warehousesQuery.warehouses]);

  const warehouses = useMemo<WarehouseOption[]>(
    () => warehousesQuery.warehouses.map((wh) => ({ id: wh.id, name: wh.name })),
    [warehousesQuery.warehouses]
  );

  const { isLoading, isError, error, refetch } = warehousesQuery;
  const warehouseLookup = useMemo<Remote<readonly WarehouseOption[]>>(
    () =>
      toRemote(
        isLoading,
        isError,
        error,
        "تعذر تحميل بيانات المخازن",
        warehouses.length > 0 ? warehouses : null,
        () => void refetch()
      ),
    [error, isError, isLoading, refetch, warehouses]
  );

  return { warehouseNames, warehouses, warehouseLookup };
}

export function useEmployeesController(): UseEmployeesControllerResult {
  const isAdmin = useIsAdmin();

  const [filter, setFilter] = useState<EmployeeFilter>({
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  const [detailEmployeeId, setDetailEmployeeId] = useState<string | null>(null);

  const queryParams = useMemo(() => buildQueryParams(filter), [filter]);
  const employeesQuery = useEmployees(queryParams, { enabled: isAdmin });
  const { warehouseNames, warehouses, warehouseLookup } = useWarehouseLookupData(isAdmin);
  const detail = useEmployeeDetailController(detailEmployeeId ?? undefined, warehouseNames);

  const createMutation = useCreateEmployee();
  const updateMutation = useUpdateEmployee();
  const statusMutation = useUpdateEmployeeStatus();

  const data: Remote<Page<EmployeeRow>> = useMemo(() => {
    if (!isAdmin) {
      return {
        kind: "error",
        message: "غير مصرح بعرض بيانات الموظفين",
        retry: () => void employeesQuery.refetch(),
      };
    }
    const value = employeesQuery.employees.length
      ? {
          items: employeesQuery.employees.map((emp) => mapEmployeeToRow(emp, warehouseNames)),
          total: employeesQuery.total,
          page: employeesQuery.page,
          pageSize: employeesQuery.pageSize,
        }
      : null;
    return toRemote(
      employeesQuery.isLoading,
      employeesQuery.isError,
      employeesQuery.error,
      "تعذر تحميل بيانات الموظفين",
      value,
      () => void employeesQuery.refetch()
    );
  }, [employeesQuery, isAdmin, warehouseNames]);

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
    setFilter((prev) => applyFilterChange(prev, nextFilter));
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

  const onSubmitForm = useCallback<EmployeeFormSubmit>(
    (values, employee, warehouseOptions) =>
      submitEmployeeFormWithHandlers(values, employee, warehouseOptions, {
        onCreate,
        onUpdate,
        onStatus,
      }),
    [onCreate, onStatus, onUpdate]
  );

  const onPhoto = useCallback(async (_id: string, _file: File) => {
    // Photo upload integration is owned by #73 (A8).
  }, []);

  const openDetail = useCallback((employeeId: string) => setDetailEmployeeId(employeeId), []);
  const closeDetail = useCallback(() => setDetailEmployeeId(null), []);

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
    warehouseLookup,
    isFetching: employeesQuery.isFetching && !employeesQuery.isLoading,
    detail,
    onOpenDetail: openDetail,
    onCloseDetail: closeDetail,
    onSubmitForm,
  };
}

/**
 * Container-owned detail controller wrapping `useEmployee` transport and
 * `Remote<EmployeeRow>` mapping for the employee detail view.
 */
const NO_WAREHOUSE_NAMES: ReadonlyMap<string, string> = new Map();

export function useEmployeeDetailController(
  employeeId?: string,
  warehouseNames: ReadonlyMap<string, string> = NO_WAREHOUSE_NAMES
): Remote<EmployeeRow> {
  const isAdmin = useIsAdmin();
  const detailQuery = useEmployee(employeeId, { enabled: isAdmin && Boolean(employeeId) });

  return useMemo(() => {
    if (!isAdmin) {
      return {
        kind: "error",
        message: "غير مصرح بعرض بيانات الموظف",
        retry: () => void detailQuery.refetch(),
      };
    }
    const value = detailQuery.employee
      ? mapEmployeeToRow(detailQuery.employee, warehouseNames)
      : null;
    return toRemote(
      detailQuery.isLoading,
      detailQuery.isError,
      detailQuery.error,
      "تعذر تحميل بيانات الموظف",
      value,
      () => void detailQuery.refetch()
    );
  }, [detailQuery, isAdmin, warehouseNames]);
}
