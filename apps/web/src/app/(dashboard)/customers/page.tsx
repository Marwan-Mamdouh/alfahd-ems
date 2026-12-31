"use client";

import { useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { CustomerStatus } from "@alfahd/types";
import { RoleGuard } from "@/core/auth/guards";
import { useAuthStore } from "@/core/auth/auth.store";
import { getCustomerCapabilities } from "@/core/permissions/permissions";
import {
  extractErrorMessage,
  useCreateCustomer,
  useCustomer,
  useCustomers,
  useUpdateCustomer,
} from "@/core/query/use-customers";
import { useTickets } from "@/core/query/use-tickets";
import {
  CustomerDetail,
  CustomerForm,
  CustomerTable,
  customerStatusLabel,
} from "@/components/customers";
import { PageHeader } from "@/components/shared/page-header/page-header";
import { toTicketRow } from "@/components/tickets/ticket-mappers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type {
  CreateCustomerDto,
  CustomerStubFilter,
  CustomerStubFormValues,
  CustomerStubRow,
  Remote,
} from "@/phase3-proposal/contracts";

const PAGE_SIZE = 20;

function CustomersContent() {
  const role = useAuthStore((s) => s.user?.role ?? null);
  const capabilities = useMemo(() => getCustomerCapabilities(role), [role]);

  const [filter, setFilter] = useState<CustomerStubFilter>({});
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formState, setFormState] = useState<{
    open: boolean;
    mode: "create" | "edit";
    target: CustomerStubRow | null;
  }>({ open: false, mode: "create", target: null });
  const [formError, setFormError] = useState<string | null>(null);

  const customersQuery = useCustomers({
    status: filter.status,
    search: filter.search?.trim() || undefined,
    page,
    limit: PAGE_SIZE,
  });

  const customerDetailQuery = useCustomer(selectedId ?? undefined, {
    enabled: Boolean(selectedId),
  });

  const linkedTicketsQuery = useTickets(
    selectedId ? { customerId: selectedId, limit: 50 } : undefined,
    { enabled: Boolean(selectedId) }
  );

  const createCustomerMutation = useCreateCustomer();
  const updateCustomerMutation = useUpdateCustomer();

  const tableRemote: Remote<{
    items: readonly CustomerStubRow[];
    total: number;
    page: number;
    pageSize: number;
  }> = customersQuery.isLoading
    ? { kind: "loading" }
    : customersQuery.isError
      ? {
          kind: "error",
          message: extractErrorMessage(customersQuery.error, "تعذر تحميل بيانات العملاء."),
          retry: () => void customersQuery.refetch(),
        }
      : !customersQuery.data || customersQuery.data.items.length === 0
        ? { kind: "empty" }
        : {
            kind: "ready",
            value: {
              items: customersQuery.data.items,
              total: customersQuery.data.total,
              page,
              pageSize: PAGE_SIZE,
            },
          };

  const detailRemote: Remote<CustomerStubRow> = customerDetailQuery.isLoading
    ? { kind: "loading" }
    : customerDetailQuery.isError
      ? {
          kind: "error",
          message: extractErrorMessage(customerDetailQuery.error, "تعذر تحميل تفاصيل العميل."),
          retry: () => void customerDetailQuery.refetch(),
        }
      : customerDetailQuery.data
        ? { kind: "ready", value: customerDetailQuery.data }
        : { kind: "empty" };

  const linkedTickets = useMemo(
    () => (linkedTicketsQuery.data?.items ?? []).map(toTicketRow),
    [linkedTicketsQuery.data]
  );

  const handleCreate = async (values: CreateCustomerDto) => {
    setFormError(null);
    try {
      await createCustomerMutation.mutateAsync(values);
      setFormState({ open: false, mode: "create", target: null });
    } catch (err) {
      setFormError(extractErrorMessage(err, "تعذر إضافة العميل."));
      throw err;
    }
  };

  const handleEdit = async (values: CustomerStubFormValues) => {
    if (!formState.target) return;
    setFormError(null);
    try {
      await updateCustomerMutation.mutateAsync({
        id: formState.target.id,
        dto: values,
      });
      setFormState({ open: false, mode: "create", target: null });
    } catch (err) {
      setFormError(extractErrorMessage(err, "تعذر تعديل بيانات العميل."));
      throw err;
    }
  };

  return (
    <div className="space-y-6" dir="rtl" data-testid="customers-page">
      {selectedId ? (
        <CustomerDetail
          data={detailRemote}
          linkedTickets={linkedTickets}
          capabilities={capabilities}
          onBack={() => setSelectedId(null)}
          onEdit={(cust) => {
            setFormError(null);
            setFormState({ open: true, mode: "edit", target: cust });
          }}
        />
      ) : (
        <>
          <PageHeader
            title="العملاء"
            description="إدارة بيانات المشتركين الأساسية المرتبطة بالتذاكر الميدانية."
            action={
              capabilities.create && (
                <Button
                  type="button"
                  onClick={() => {
                    setFormError(null);
                    setFormState({ open: true, mode: "create", target: null });
                  }}
                  className="bg-teal-600 text-white hover:bg-teal-700"
                  data-testid="customer-create-open-btn"
                >
                  <Plus data-icon="inline-start" aria-hidden="true" />
                  إضافة عميل
                </Button>
              )
            }
          />

          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-xs sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="text"
                value={filter.search ?? ""}
                onChange={(e) => {
                  setFilter((p) => ({ ...p, search: e.target.value || undefined }));
                  setPage(1);
                }}
                placeholder="بحث بالاسم أو الهاتف أو العنوان..."
                className="h-10 rounded-xl pe-4 ps-10 text-xs"
                data-testid="customer-search-input"
              />
            </div>

            <select
              aria-label="تصفية حسب حالة العميل"
              value={filter.status ?? ""}
              onChange={(e) => {
                setFilter((p) => ({
                  ...p,
                  status: (e.target.value || undefined) as CustomerStatus | undefined,
                }));
                setPage(1);
              }}
              className="h-10 rounded-xl border border-input bg-background px-3 text-xs font-medium"
              data-testid="customer-filter-status"
            >
              <option value="">كل الحالات</option>
              {[CustomerStatus.ACTIVE, CustomerStatus.SUSPENDED, CustomerStatus.INACTIVE].map(
                (st) => (
                  <option key={st} value={st}>
                    {customerStatusLabel(st)}
                  </option>
                )
              )}
            </select>
          </div>

          <CustomerTable
            data={tableRemote}
            capabilities={capabilities}
            onPageChange={setPage}
            onViewDetail={(c) => setSelectedId(c.id)}
            onEdit={(c) => {
              setFormError(null);
              setFormState({ open: true, mode: "edit", target: c });
            }}
          />
        </>
      )}

      {formState.mode === "create" ? (
        <CustomerForm
          key={`create-new-${formState.open}`}
          isOpen={formState.open}
          mode="create"
          action={{ pending: createCustomerMutation.isPending, error: formError }}
          onClose={() => setFormState({ open: false, mode: "create", target: null })}
          onSubmit={handleCreate}
        />
      ) : (
        <CustomerForm
          key={`edit-${formState.target?.id ?? "none"}-${formState.open}`}
          isOpen={formState.open}
          mode="edit"
          action={{ pending: updateCustomerMutation.isPending, error: formError }}
          initialValues={
            formState.target
              ? {
                  name: formState.target.name,
                  phone: formState.target.phone,
                  address: formState.target.address,
                  gpsLat: formState.target.gpsLat,
                  gpsLng: formState.target.gpsLng,
                  status: formState.target.status,
                }
              : undefined
          }
          onClose={() => setFormState({ open: false, mode: "create", target: null })}
          onSubmit={handleEdit}
        />
      )}
    </div>
  );
}

export default function CustomersPage() {
  return (
    <RoleGuard permission="customers.read">
      <CustomersContent />
    </RoleGuard>
  );
}
