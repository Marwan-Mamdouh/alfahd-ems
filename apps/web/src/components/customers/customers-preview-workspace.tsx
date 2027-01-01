"use client";

import { useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { CustomerStatus, Role } from "@alfahd/types";
import { PageHeader } from "@/components/shared/page-header/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type {
  CreateCustomerDto,
  CustomerStubFilter,
  CustomerStubFormValues,
  CustomerStubRow,
  Remote,
} from "@/phase3-proposal/contracts";
import { PREVIEW_CUSTOMERS, PREVIEW_TICKETS } from "@/phase3-proposal/fixtures";
import { getProposedCustomerCapabilities } from "@/phase3-proposal/permissions-proposal";
import { CustomerDetail } from "./customer-detail";
import { CustomerForm } from "./customer-form";
import { customerStatusLabel } from "./customer-status-badge";
import { CustomerTable } from "./customer-table";

export function CustomersPreviewWorkspace() {
  const [customers, setCustomers] = useState<CustomerStubRow[]>([...PREVIEW_CUSTOMERS]);
  const [filter, setFilter] = useState<CustomerStubFilter>({});
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formState, setFormState] = useState<{
    open: boolean;
    mode: "create" | "edit";
    target: CustomerStubRow | null;
  }>({ open: false, mode: "create", target: null });

  const capabilities = useMemo(() => getProposedCustomerCapabilities(Role.CS), []);

  const filtered = useMemo(() => {
    const q = filter.search?.trim().toLowerCase();
    return customers.filter((c) => {
      if (filter.status && c.status !== filter.status) return false;
      if (q) {
        const hit =
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.address.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [customers, filter]);

  const pageSize = 10;
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const tableRemote: Remote<{
    items: readonly CustomerStubRow[];
    total: number;
    page: number;
    pageSize: number;
  }> =
    filtered.length === 0
      ? { kind: "empty" }
      : { kind: "ready", value: { items: paged, total: filtered.length, page, pageSize } };

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedId) ?? null,
    [customers, selectedId]
  );

  const handleCreate = async (values: CreateCustomerDto) => {
    const now = new Date().toISOString();
    setCustomers((prev) => [
      {
        id: `cust-${Date.now()}`,
        name: values.name,
        phone: values.phone,
        address: values.address,
        nationalId: values.nationalId ?? null,
        subscriptionPlan: values.subscriptionPlan ?? null,
        gpsLat: values.gpsLat ?? null,
        gpsLng: values.gpsLng ?? null,
        // Simulated server default for isolated preview (POST /customers omits `status`).
        status: CustomerStatus.ACTIVE,
        createdAt: now,
        updatedAt: now,
        openTicketsCount: 0,
      },
      ...prev,
    ]);
    setFormState({ open: false, mode: "create", target: null });
  };

  const handleEdit = async (values: CustomerStubFormValues) => {
    if (!formState.target) return;
    const now = new Date().toISOString();
    setCustomers((prev) =>
      prev.map((c) =>
        c.id === formState.target!.id
          ? {
              ...c,
              name: values.name,
              phone: values.phone,
              address: values.address,
              gpsLat: values.gpsLat ?? null,
              gpsLng: values.gpsLng ?? null,
              status: values.status,
              updatedAt: now,
            }
          : c
      )
    );
    setFormState({ open: false, mode: "create", target: null });
  };

  return (
    <div className="space-y-6" dir="rtl" data-testid="customers-preview-workspace">
      <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
        <strong>معاينة المرحلة الثالثة (M3a Customer Stub — بيانات تجريبية معزولة):</strong> نطاق
        أولي لبيانات العميل الداعمة للتذاكر فقط، منفصل عن نظام M4 CRM الكامل.
      </div>

      {selectedCustomer ? (
        <CustomerDetail
          data={{ kind: "ready", value: selectedCustomer }}
          linkedTickets={PREVIEW_TICKETS.filter((t) => t.customerId === selectedCustomer.id)}
          capabilities={capabilities}
          onBack={() => setSelectedId(null)}
          onEdit={(cust) => setFormState({ open: true, mode: "edit", target: cust })}
        />
      ) : (
        <>
          <PageHeader
            title="العملاء — النطاق الأولي (معاينة M3a)"
            description="تسجيل وتعديل بيانات المشتركين الأساسية المرتبطة بالتذاكر الميدانية."
            action={
              capabilities.create && (
                <Button
                  type="button"
                  onClick={() => setFormState({ open: true, mode: "create", target: null })}
                  className="bg-teal-600 text-white hover:bg-teal-700"
                  data-testid="customer-create-open-btn"
                >
                  <Plus className="me-1.5 size-4" aria-hidden="true" />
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
            onEdit={(c) => setFormState({ open: true, mode: "edit", target: c })}
          />
        </>
      )}

      {formState.mode === "create" ? (
        <CustomerForm
          key={`create-new-${formState.open}`}
          isOpen={formState.open}
          mode="create"
          onClose={() => setFormState({ open: false, mode: "create", target: null })}
          onSubmit={handleCreate}
        />
      ) : (
        <CustomerForm
          key={`edit-${formState.target?.id ?? "none"}-${formState.open}`}
          isOpen={formState.open}
          mode="edit"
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
