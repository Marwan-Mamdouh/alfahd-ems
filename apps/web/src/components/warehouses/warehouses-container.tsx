"use client";

import { useMemo, useState } from "react";
import { Role } from "@alfahd/types";
import { useAuthStore } from "@/core/auth/auth.store";
import { getWarehouseCapabilities } from "@/core/permissions/permissions";
import { httpStatus } from "@/core/api/errors";
import {
  useWarehouses,
  useCreateWarehouse,
  useUpdateWarehouse,
  useDeleteWarehouse,
  useWarehouseStaff,
  useWarehouseStock,
  useWarehouseMovements,
  extractErrorMessage,
} from "@/core/query/use-warehouses";
import { useWarehouseManagersLookup } from "@/core/query/use-employee-lookup";
import { useRouters } from "@/core/query/use-routers";
import type { CreateWarehouseDto, UpdateWarehouseDto } from "@/core/api/types";
import { WarehouseManagement } from "./warehouse-management";
import type {
  ManagerOption,
  ManagerSelector,
  WarehouseFilter,
  WarehouseFormValues,
  WarehouseMovementRow,
  WarehouseRouterRow,
  WarehouseRow,
  WarehouseStaffRow,
  WarehouseStockRow,
} from "./types";

const PAGE_SIZE = 20;

function toWarehousePayload(values: WarehouseFormValues): CreateWarehouseDto {
  return {
    name: values.name,
    address: values.address,
    latitude: Number(values.latitude),
    longitude: Number(values.longitude),
    geofenceRadiusMeters: Number(values.geofenceRadiusMeters),
    managerId: values.managerId.trim() || null,
  };
}

export function WarehousesContainer() {
  const user = useAuthStore((s) => s.user);
  const userRole = user?.role ?? null;
  const capabilities = useMemo(() => getWarehouseCapabilities(userRole), [userRole]);
  const canManageWarehouses = capabilities.create || capabilities.edit;

  const [filter, setFilter] = useState<WarehouseFilter>({ search: "" });
  const [page, setPage] = useState(1);
  const [managerSearch, setManagerSearch] = useState("");
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string | null>(null);
  const [formServerError, setFormServerError] = useState<string | null>(null);
  const [deactivateError, setDeactivateError] = useState<string | null>(null);
  const [deactivateConflict, setDeactivateConflict] = useState<string | null>(null);

  const searchTerm = filter.search?.trim() || undefined;
  const {
    warehouses: rawWarehouses,
    total,
    isLoading,
    error,
    refetch,
  } = useWarehouses({
    search: searchTerm,
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });

  // Least-privilege network gating: only ADMIN needs eligible manager lookup.
  const {
    managers: rawManagers,
    isLoading: isLoadingManagers,
    isError: isManagersError,
    error: managersError,
    refetch: refetchManagers,
  } = useWarehouseManagersLookup(managerSearch, { enabled: canManageWarehouses });

  const managerOptions: ManagerOption[] = useMemo(
    () =>
      rawManagers
        .filter((m) => m.role === Role.ADMIN || m.role === Role.WAREHOUSE_STAFF)
        .map((m) => ({
          id: m.id,
          name: m.name,
          role: m.role as "ADMIN" | "WAREHOUSE_STAFF",
          status: "ACTIVE" as const,
        })),
    [rawManagers]
  );

  const managerNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const option of managerOptions) {
      map.set(option.id, option.name);
    }
    return map;
  }, [managerOptions]);

  const warehouses: WarehouseRow[] = useMemo(
    () =>
      rawWarehouses.map((w) => ({
        id: w.id,
        name: w.name,
        address: w.address,
        latitude: w.latitude,
        longitude: w.longitude,
        geofenceRadiusMeters: w.geofenceRadiusMeters,
        managerId: w.managerId,
        managerName: w.managerId ? (managerNameById.get(w.managerId) ?? null) : null,
        isActive: w.isActive,
        createdAt: w.createdAt,
        updatedAt: w.updatedAt,
      })),
    [rawWarehouses, managerNameById]
  );

  const selectedWarehouse = useMemo(
    () => warehouses.find((w) => w.id === selectedWarehouseId) ?? null,
    [warehouses, selectedWarehouseId]
  );

  const managers: ManagerSelector = useMemo(() => {
    const options: ManagerSelector["options"] = isLoadingManagers
      ? { kind: "loading" }
      : isManagersError
        ? {
            kind: "error",
            message: managersError ?? "تعذر تحميل قائمة المديرين.",
            retry: () => {
              void refetchManagers();
            },
          }
        : managerOptions.length === 0
          ? { kind: "empty" }
          : { kind: "ready", value: managerOptions };

    const selectedManagerId = selectedWarehouse?.managerId;
    const isResolved = selectedManagerId
      ? managerOptions.some((opt) => opt.id === selectedManagerId)
      : true;
    const currentOnly =
      selectedManagerId && !isLoadingManagers && !isManagersError && !isResolved
        ? {
            id: selectedManagerId,
            name: selectedWarehouse?.managerName ?? null,
            reason: "unresolved" as const,
          }
        : null;

    return {
      options,
      search: managerSearch,
      onSearchChange: setManagerSearch,
      currentOnly,
    };
  }, [
    isLoadingManagers,
    isManagersError,
    managersError,
    refetchManagers,
    managerOptions,
    selectedWarehouse,
    managerSearch,
  ]);

  // Detail sub-queries (strictly role-gated)
  const {
    stockItems,
    total: totalStock,
    isLoading: isLoadingStock,
    error: stockError,
    refetch: refetchStock,
  } = useWarehouseStock(selectedWarehouseId ?? undefined);

  const {
    employees: staffList,
    isLoading: isLoadingStaff,
    error: staffError,
    isForbidden: isStaffForbidden,
    refetch: refetchStaff,
  } = useWarehouseStaff(selectedWarehouseId ?? undefined, userRole);

  const {
    movements: rawMovements,
    total: totalMovements,
    isLoading: isLoadingMovements,
    error: movementsError,
    isForbidden: isMovementsForbidden,
    refetch: refetchMovements,
  } = useWarehouseMovements(selectedWarehouseId ?? undefined, userRole);

  const {
    routers: rawRouters,
    total: totalRouters,
    isLoading: isLoadingRouters,
    error: routersError,
    refetch: refetchRouters,
  } = useRouters(
    selectedWarehouseId ? { warehouseId: selectedWarehouseId, limit: 100 } : undefined,
    { enabled: Boolean(selectedWarehouseId) }
  );

  const selectedWarehouseStock: WarehouseStockRow[] = useMemo(
    () =>
      stockItems.map((s) => ({
        id: s.id,
        itemId: s.productId,
        itemName: s.product?.name ?? s.productId,
        model: s.product?.model ?? "—",
        category: s.product?.category ?? "—",
        quantity: s.quantity,
        lowStockThreshold: s.product?.lowStockThreshold ?? 10,
      })),
    [stockItems]
  );

  const selectedWarehouseStaff: WarehouseStaffRow[] = useMemo(
    () =>
      staffList.map((s) => ({
        id: s.id,
        name: s.name,
        role: s.role,
        status: s.status,
        isEligible: s.isEligible,
      })),
    [staffList]
  );

  const productNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of stockItems) {
      if (s.product?.name) {
        map.set(s.productId, s.product.name);
      }
    }
    return map;
  }, [stockItems]);

  const staffNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of staffList) {
      map.set(s.id, s.name);
    }
    return map;
  }, [staffList]);

  const selectedWarehouseMovements: WarehouseMovementRow[] = useMemo(
    () =>
      rawMovements.map((m) => ({
        id: m.id,
        itemName: m.product?.name ?? productNameById.get(m.productId) ?? m.productId,
        type: m.movementType,
        quantity: m.quantity,
        createdAt: m.createdAt,
        performedBy:
          m.responsibleUserName?.trim() || staffNameById.get(m.responsibleUserId) || null,
      })),
    [rawMovements, productNameById, staffNameById]
  );

  const selectedWarehouseRouters: WarehouseRouterRow[] = useMemo(
    () =>
      rawRouters.map((r) => ({
        id: r.id,
        serialNumber: r.serialNumber,
        model: r.product?.model ?? r.product?.name ?? "—",
        status: r.status,
        physicalCondition: r.physicalCondition,
      })),
    [rawRouters]
  );

  const createMutation = useCreateWarehouse();
  const updateMutation = useUpdateWarehouse();
  const deleteMutation = useDeleteWarehouse();

  function handleFilterChange(nextFilter: WarehouseFilter) {
    setFilter(nextFilter);
    setPage(1);
  }

  function handleSelectWarehouse(warehouse: WarehouseRow | null) {
    setSelectedWarehouseId(warehouse?.id ?? null);
    setFormServerError(null);
    setDeactivateError(null);
    setDeactivateConflict(null);
  }

  async function handleCreate(values: WarehouseFormValues) {
    setFormServerError(null);
    const dto = toWarehousePayload(values);
    try {
      await createMutation.mutateAsync(dto);
    } catch (err) {
      const msg = extractErrorMessage(err, "تعذر إنشاء المخزن.");
      setFormServerError(msg);
      throw new Error(msg);
    }
  }

  async function handleUpdate(id: string, values: WarehouseFormValues) {
    setFormServerError(null);
    const dto: UpdateWarehouseDto = toWarehousePayload(values);
    try {
      await updateMutation.mutateAsync({ id, dto });
    } catch (err) {
      const msg = extractErrorMessage(err, "تعذر تحديث بيانات المخزن.");
      setFormServerError(msg);
      throw new Error(msg);
    }
  }

  async function handleDeactivate(id: string) {
    setDeactivateError(null);
    setDeactivateConflict(null);
    try {
      await deleteMutation.mutateAsync(id);
    } catch (err) {
      const status = httpStatus(err);
      const msg = extractErrorMessage(err, "تعذر تعطيل المخزن.");
      if (status === 409) {
        setDeactivateConflict(msg);
      } else {
        setDeactivateError(msg);
      }
      throw new Error(msg);
    }
  }

  return (
    <WarehouseManagement
      warehouses={warehouses}
      isLoading={isLoading}
      error={error}
      onRetry={() => {
        void refetch();
      }}
      capabilities={capabilities}
      canManage={canManageWarehouses}
      managers={managers}
      isLoadingManagers={isLoadingManagers}
      page={page}
      pageSize={PAGE_SIZE}
      total={total}
      onPageChange={setPage}
      filter={filter}
      onFilterChange={handleFilterChange}
      onCreate={handleCreate}
      onUpdate={handleUpdate}
      onDeactivate={handleDeactivate}
      onSelectWarehouse={handleSelectWarehouse}
      isCreating={createMutation.isPending}
      isUpdating={updateMutation.isPending}
      isDeactivating={deleteMutation.isPending}
      formServerError={formServerError}
      deactivateError={deactivateError}
      deactivateConflict={deactivateConflict}
      onDeactivateDialogClose={() => {
        setDeactivateError(null);
        setDeactivateConflict(null);
      }}
      selectedWarehouseStock={selectedWarehouseStock}
      selectedWarehouseStaff={selectedWarehouseStaff}
      selectedWarehouseMovements={selectedWarehouseMovements}
      selectedWarehouseRouters={selectedWarehouseRouters}
      isLoadingStock={isLoadingStock}
      isLoadingStaff={isLoadingStaff}
      isLoadingMovements={isLoadingMovements}
      isLoadingRouters={isLoadingRouters}
      stockError={stockError}
      staffError={staffError}
      movementsError={movementsError}
      routersError={routersError}
      isStaffForbidden={isStaffForbidden}
      isMovementsForbidden={isMovementsForbidden}
      isRoutersForbidden={false}
      onRetryStock={() => {
        void refetchStock();
      }}
      onRetryStaff={() => {
        void refetchStaff();
      }}
      onRetryMovements={() => {
        void refetchMovements();
      }}
      onRetryRouters={() => {
        void refetchRouters();
      }}
      totalStock={totalStock}
      totalStaff={staffList.length}
      totalMovements={totalMovements}
      totalRouters={totalRouters}
    />
  );
}
