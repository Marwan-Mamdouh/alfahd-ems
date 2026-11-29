"use client";

import { useCallback, useMemo, useState } from "react";
import { Role } from "@alfahd/types";
import { useAuthStore } from "@/core/auth/auth.store";
import {
  useCreateEmployee,
  useEmployee,
  useEmployees,
  useUpdateEmployee,
  useUpdateEmployeeStatus,
} from "@/core/query/use-employees";
import { useAllWarehouses } from "@/core/query/use-warehouses";
import {
  DEFAULT_EMPLOYEE_PAGE_SIZE,
  applyFilterChange,
  buildQueryParams,
  mapEmployeeToRow,
  sanitizeUpdateEmployeeDto,
  submitEmployeeFormWithHandlers,
  toAdminRemote,
  toMutationState,
  toRemote,
  type EmployeeFormSubmit,
  type WarehouseOption,
} from "./employee-adapters";
import type {
  CreateEmployeeDto,
  UpdateEmployeeDto,
  UpdateEmployeeStatusDto,
} from "@/core/api/types";
import type {
  ActionState,
  EmployeeCapabilities,
  EmployeeFilter,
  EmployeeProps,
  EmployeeRow,
  Page,
  Remote,
} from "@/phase2-handoff/interfaces";

/** Controller-supplied inputs that keep EmployeesPresenter free of transport. */
export type EmployeeContainerExtras = {
  warehouses: WarehouseOption[];
  warehouseLookup: Remote<readonly WarehouseOption[]>;
  isFetching: boolean;
  detail: Remote<EmployeeRow>;
  onOpenDetail: (employeeId: string) => void;
  onCloseDetail: () => void;
  onSubmitForm: EmployeeFormSubmit;
  onClearErrors: () => void;
};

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
    pageSize: DEFAULT_EMPLOYEE_PAGE_SIZE,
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
    const hasContent =
      employeesQuery.employees.length > 0 ||
      employeesQuery.total > 0 ||
      employeesQuery.page > 1;
    const value = hasContent
      ? {
          items: employeesQuery.employees.map((emp) => mapEmployeeToRow(emp, warehouseNames)),
          total: employeesQuery.total,
          page: employeesQuery.page,
          pageSize: employeesQuery.pageSize,
        }
      : null;
    return toAdminRemote({
      isAdmin,
      unauthorizedMessage: "غير مصرح بعرض بيانات الموظفين",
      isLoading: employeesQuery.isLoading,
      isError: employeesQuery.isError,
      error: employeesQuery.error,
      fallbackMessage: "تعذر تحميل بيانات الموظفين",
      value,
      retry: () => void employeesQuery.refetch(),
    });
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
    (cleanedValues, employee) =>
      submitEmployeeFormWithHandlers(cleanedValues, employee, {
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
  const onClearErrors = useCallback(() => {
    createMutation.reset();
    updateMutation.reset();
    statusMutation.reset();
  }, [createMutation, statusMutation, updateMutation]);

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
    onClearErrors,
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
    const value = detailQuery.employee
      ? mapEmployeeToRow(detailQuery.employee, warehouseNames)
      : null;
    return toAdminRemote({
      isAdmin,
      unauthorizedMessage: "غير مصرح بعرض بيانات الموظف",
      isLoading: detailQuery.isLoading,
      isError: detailQuery.isError,
      error: detailQuery.error,
      fallbackMessage: "تعذر تحميل بيانات الموظف",
      value,
      retry: () => void detailQuery.refetch(),
    });
  }, [detailQuery, isAdmin, warehouseNames]);
}
