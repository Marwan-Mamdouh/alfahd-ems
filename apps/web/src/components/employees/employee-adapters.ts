import { extractErrorMessage, httpStatus } from "@/core/api/errors";
import type {
  CreateEmployeeDto,
  EmployeeDto,
  EmployeeQueryDto,
  UpdateEmployeeDto,
  UpdateEmployeeStatusDto,
} from "@/core/api/types";
import type {
  EmployeeFilter,
  EmployeeRow,
  Mutation,
  Remote,
} from "@/phase2-handoff/interfaces";
import type { EmployeeFormValues } from "./employee-form";

export const DEFAULT_EMPLOYEE_PAGE_SIZE = 20;

export type WarehouseOption = { id: string; name: string };
export type EmployeeFormSubmitResult = { ok: true } | { ok: false; error: string };
export type EmployeeFormSubmit = (
  values: EmployeeFormValues,
  employee: EmployeeRow | null
) => Promise<EmployeeFormSubmitResult>;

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
    pageSize: filter.pageSize ?? DEFAULT_EMPLOYEE_PAGE_SIZE,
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
    pageSize: nextFilter.pageSize ?? prev.pageSize ?? DEFAULT_EMPLOYEE_PAGE_SIZE,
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

export function toRemote<T>(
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

export function toAdminRemote<T>(options: {
  isAdmin: boolean;
  unauthorizedMessage: string;
  isLoading: boolean;
  isError: boolean;
  error: string | null;
  fallbackMessage: string;
  value: T | null | undefined;
  retry: () => void;
}): Remote<T> {
  if (!options.isAdmin) {
    return { kind: "error", message: options.unauthorizedMessage, retry: options.retry };
  }
  return toRemote(
    options.isLoading,
    options.isError,
    options.error,
    options.fallbackMessage,
    options.value,
    options.retry
  );
}

export function adaptFormToCreateDto(values: EmployeeFormValues): CreateEmployeeDto {
  if (!values.role) {
    throw new Error("يرجى اختيار القسم والدور.");
  }
  return {
    name: values.name,
    email: values.email,
    role: values.role,
    ...(values.department ? { department: values.department } : {}),
    ...(values.phone ? { phone: values.phone } : {}),
    ...(values.warehouseId ? { assignedWarehouseId: values.warehouseId } : {}),
  };
}

export function adaptFormToUpdateDto(values: EmployeeFormValues): UpdateEmployeeDto {
  return sanitizeUpdateEmployeeDto({
    name: values.name,
    ...(values.department ? { department: values.department } : {}),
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
  cleanedValues: EmployeeFormValues,
  employee: EmployeeRow | null,
  handlers: {
    onCreate: (dto: CreateEmployeeDto) => Promise<void>;
    onUpdate: (id: string, dto: UpdateEmployeeDto) => Promise<void>;
    onStatus: (id: string, dto: UpdateEmployeeStatusDto) => Promise<void>;
  }
): Promise<EmployeeFormSubmitResult> {
  try {
    if (!employee) {
      await handlers.onCreate(adaptFormToCreateDto(cleanedValues));
      return { ok: true };
    }

    const statusChanged = cleanedValues.status !== employee.status;
    const updateDto = adaptFormToUpdateDto(cleanedValues);

    if (statusChanged && hasMetadataChanged(updateDto, employee)) {
      return { ok: false, error: "يرجى حفظ تعديل البيانات أو تغيير الحالة كلٌ على حدة." };
    }

    if (statusChanged) {
      await handlers.onStatus(employee.id, {
        status: cleanedValues.status,
        reason: cleanedValues.statusReason,
      });
      return { ok: true };
    }

    await handlers.onUpdate(employee.id, updateDto);
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "حدث خطأ أثناء تنفيذ العملية.",
    };
  }
}
