"use client";

import { useMemo, useState } from "react";
import { Plus, Ticket } from "lucide-react";
import { CustomerStatus, Role, TicketStatus, TicketType } from "@alfahd/types";
import { CustomerForm } from "@/components/customers/customer-form";
import { PageHeader } from "@/components/shared/page-header/page-header";
import { Button } from "@/components/ui/button";
import type {
  AssignTicketDto,
  CancelTicketDto,
  CreateCustomerDto,
  CreateTicketFormValues,
  CustomerStubRow,
  Remote,
  SubmitTicketRatingDto,
  TicketActionsState,
  TicketDetailModel,
  TicketFilter,
  TicketRow,
} from "@/phase3-proposal/contracts";
import {
  PREVIEW_ASSIGNABLE_TECHNICIANS,
  PREVIEW_CUSTOMERS,
  PREVIEW_TICKET_ROUTES,
  PREVIEW_TICKETS,
} from "@/phase3-proposal/fixtures";
import {
  getProposedCustomerCapabilities,
  getProposedTicketCapabilities,
  getProposedTrackingCapabilities,
} from "@/phase3-proposal/permissions-proposal";
import {
  TicketAssignDialog,
  TicketCancelDialog,
  TicketPhotoUploadDialog,
  TicketRatingDialog,
} from "./ticket-action-dialogs";
import { TicketDetail } from "./ticket-detail";
import { TicketFilters, isTicketDateRangeInvalid } from "./ticket-filters";
import { TicketForm } from "./ticket-form";
import { TicketTable } from "./ticket-table";

const CAIRO_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Cairo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function toCairoDateKey(isoTimestamp: string): string | null {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return null;
  return CAIRO_DATE_FORMATTER.format(parsed);
}

type PreviewMode = "ready" | "loading" | "empty" | "error";

export function TicketsPreviewWorkspace() {
  const [customers, setCustomers] = useState<CustomerStubRow[]>([...PREVIEW_CUSTOMERS]);
  const [tickets, setTickets] = useState<TicketDetailModel[]>([...PREVIEW_TICKETS]);
  const [filter, setFilter] = useState<TicketFilter>({});
  const [page, setPage] = useState(1);
  const [previewRole, setPreviewRole] = useState<Role>(Role.ADMIN);
  const [previewMode, setPreviewMode] = useState<PreviewMode>("ready");
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [isQuickCreateCustomerOpen, setIsQuickCreateCustomerOpen] = useState(false);
  const [assignTarget, setAssignTarget] = useState<TicketRow | null>(null);
  const [cancelTarget, setCancelTarget] = useState<TicketRow | null>(null);
  const [rateTarget, setRateTarget] = useState<TicketRow | null>(null);
  const [photoTarget, setPhotoTarget] = useState<TicketRow | null>(null);

  const [actions, setActions] = useState<TicketActionsState>({});
  const [createAction, setCreateAction] = useState<{ pending: boolean; error: string | null }>({
    pending: false,
    error: null,
  });

  const capabilities = useMemo(() => getProposedTicketCapabilities(previewRole), [previewRole]);
  const customerCapabilities = useMemo(
    () => getProposedCustomerCapabilities(previewRole),
    [previewRole]
  );
  const trackingCapabilities = useMemo(
    () => getProposedTrackingCapabilities(previewRole),
    [previewRole]
  );

  const setActionState = (
    key: keyof TicketActionsState,
    pending: boolean,
    error: string | null
  ) => {
    setActions((prev) => ({ ...prev, [key]: { pending, error } }));
  };

  const invalidDateRange = isTicketDateRangeInvalid(filter.from, filter.to);

  const filteredTickets = useMemo(() => {
    if (invalidDateRange) return [];
    const query = filter.search?.trim().toLowerCase();
    return tickets.filter((ticket) => {
      if (filter.status && ticket.status !== filter.status) return false;
      if (filter.type && ticket.type !== filter.type) return false;
      if (filter.priority && ticket.priority !== filter.priority) return false;
      if (filter.customerId && ticket.customerId !== filter.customerId) {
        return false;
      }
      if (
        filter.assignedTechnicianId &&
        ticket.assignedTechnician?.id !== filter.assignedTechnicianId
      ) {
        return false;
      }
      if (filter.from || filter.to) {
        const createdDateKey = toCairoDateKey(ticket.createdAt);
        if (!createdDateKey) return false;
        if (filter.from && createdDateKey < filter.from) return false;
        if (filter.to && createdDateKey > filter.to) return false;
      }
      if (query) {
        const customerName = ticket.customer?.name?.toLowerCase() ?? "";
        const customerPhone = ticket.customer?.phone?.toLowerCase() ?? "";
        const matches =
          ticket.ticketNumber.toLowerCase().includes(query) ||
          customerName.includes(query) ||
          customerPhone.includes(query) ||
          ticket.description.toLowerCase().includes(query);
        if (!matches) return false;
      }
      return true;
    });
  }, [tickets, filter, invalidDateRange]);

  const pageSize = 10;
  const pagedItems = filteredTickets.slice((page - 1) * pageSize, page * pageSize);

  const tableRemote: Remote<{
    items: readonly TicketRow[];
    total: number;
    page: number;
    pageSize: number;
  }> =
    previewMode === "loading"
      ? { kind: "loading" }
      : previewMode === "error"
        ? {
            kind: "error",
            message: "تعذر الاتصال بواجهة التذاكر (معاينة حالة الخطأ).",
            retry: () => setPreviewMode("ready"),
          }
        : invalidDateRange
          ? {
              kind: "error",
              message:
                "نطاق التاريخ غير صالح: تاريخ البداية يجب أن يكون قبل أو مساوياً لتاريخ النهاية.",
              retry: () => {
                setFilter((prev) => {
                  const next = { ...prev };
                  delete next.from;
                  delete next.to;
                  return next;
                });
                setPage(1);
              },
            }
          : previewMode === "empty" || filteredTickets.length === 0
            ? { kind: "empty" }
            : {
                kind: "ready",
                value: {
                  items: pagedItems,
                  total: filteredTickets.length,
                  page,
                  pageSize,
                },
              };

  const selectedTicket = useMemo(
    () => tickets.find((t) => t.id === selectedTicketId) ?? null,
    [tickets, selectedTicketId]
  );

  const handleQuickCreateCustomer = async (values: CreateCustomerDto) => {
    const now = new Date().toISOString();
    const created: CustomerStubRow = {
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
    };
    setCustomers((prev) => [created, ...prev]);
    setSelectedCustomerId(created.id);
    setIsQuickCreateCustomerOpen(false);
  };

  const handleCreateTicket = async (values: CreateTicketFormValues) => {
    const customer = customers.find((c) => c.id === values.customerId);
    if (!customer) {
      setCreateAction({ pending: false, error: "العميل المختار غير موجود." });
      return;
    }

    setCreateAction({ pending: true, error: null });
    const now = new Date().toISOString();
    const nextNum = `TCK-20261208-${String(tickets.length + 1).padStart(4, "0")}`;
    const created: TicketDetailModel = {
      id: `tck-${Date.now()}`,
      ticketNumber: nextNum,
      customerId: customer.id,
      customer: {
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        address: customer.address,
        gpsLat: customer.gpsLat,
        gpsLng: customer.gpsLng,
      },
      type: values.type,
      priority: values.priority,
      status: TicketStatus.PENDING,
      description: values.description,
      assignedTechnician: null,
      assignedRouter: null,
      assignedIp: null,
      assignedAt: null,
      startedAt: null,
      completedAt: null,
      cancelledAt: null,
      cancellationReason: null,
      cancelledBy: null,
      customerRating: null,
      ratingFeedback: null,
      ratedBy: null,
      ratedAt: null,
      createdBy: { id: "preview-user", name: "مستخدم المعاينة" },
      createdAt: now,
      updatedAt: now,
      photosCount: 0,
      photos: [],
      history: [],
    };
    setTickets((prev) => [created, ...prev]);
    setCreateAction({ pending: false, error: null });
    setSelectedCustomerId("");
    setIsCreateOpen(false);
    setPreviewMode("ready");
  };

  const handleAssign = async (input: AssignTicketDto) => {
    if (!assignTarget) return;
    const tech = PREVIEW_ASSIGNABLE_TECHNICIANS.find((t) => t.id === input.technicianId);
    if (!tech) return;
    setActionState("assign", true, null);
    const now = new Date().toISOString();

    setTickets((prev) =>
      prev.map((t) =>
        t.id === assignTarget.id
          ? {
              ...t,
              status: TicketStatus.ASSIGNED,
              assignedTechnician: { id: tech.id, name: tech.name },
              assignedAt: now,
              startedAt: t.status === TicketStatus.IN_PROGRESS ? null : t.startedAt,
              updatedAt: now,
              history: [
                ...t.history,
                {
                  id: `hist-${Date.now()}`,
                  ticketId: t.id,
                  fromStatus: t.status,
                  toStatus: TicketStatus.ASSIGNED,
                  changedBy: { id: "preview-user", name: "مستخدم المعاينة" },
                  reason: input.reason ?? null,
                  createdAt: now,
                },
              ],
            }
          : t
      )
    );
    setActionState("assign", false, null);
    setAssignTarget(null);
  };

  const handleCancel = async (input: CancelTicketDto) => {
    if (!cancelTarget) return;
    setActionState("cancel", true, null);
    const now = new Date().toISOString();

    setTickets((prev) =>
      prev.map((t) =>
        t.id === cancelTarget.id
          ? {
              ...t,
              status: TicketStatus.CANCELLED,
              // M3a §5.3: cancelling releases only the allocated IP; router stays in technician custody.
              assignedIp: null,
              cancelledAt: now,
              cancellationReason: input.reason,
              cancelledBy: { id: "preview-user", name: "مستخدم المعاينة" },
              updatedAt: now,
              history: [
                ...t.history,
                {
                  id: `hist-${Date.now()}`,
                  ticketId: t.id,
                  fromStatus: t.status,
                  toStatus: TicketStatus.CANCELLED,
                  changedBy: { id: "preview-user", name: "مستخدم المعاينة" },
                  reason: input.reason,
                  createdAt: now,
                },
              ],
            }
          : t
      )
    );
    setActionState("cancel", false, null);
    setCancelTarget(null);
  };

  const handleRate = async (input: SubmitTicketRatingDto) => {
    if (!rateTarget) return;
    setActionState("rate", true, null);
    const now = new Date().toISOString();

    setTickets((prev) =>
      prev.map((t) =>
        t.id === rateTarget.id
          ? {
              ...t,
              customerRating: input.rating,
              ratingFeedback: input.feedback ?? null,
              ratedBy: { id: "preview-user", name: "مستخدم المعاينة" },
              ratedAt: now,
              updatedAt: now,
            }
          : t
      )
    );
    setActionState("rate", false, null);
    setRateTarget(null);
  };

  const handleUploadPhoto = async (file: File) => {
    if (!photoTarget) return;
    setActionState("uploadPhoto", true, null);
    const now = new Date().toISOString();

    setTickets((prev) =>
      prev.map((t) =>
        t.id === photoTarget.id
          ? {
              ...t,
              photosCount: t.photos.length + 1,
              photos: [
                ...t.photos,
                {
                  id: `photo-${Date.now()}`,
                  ticketId: t.id,
                  photoUrl:
                    "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='320' height='200'><rect width='100%25' height='100%25' fill='%230d9488'/><text x='50%25' y='50%25' fill='white' font-size='14' dominant-baseline='middle' text-anchor='middle'>Preview Upload</text></svg>",
                  mimeType: file.type,
                  sizeBytes: file.size,
                  uploadedBy: { id: "preview-user", name: "فني المعاينة" },
                  createdAt: now,
                },
              ],
            }
          : t
      )
    );
    setActionState("uploadPhoto", false, null);
    setPhotoTarget(null);
  };

  const handleStartTicket = (ticket: TicketDetailModel) => {
    setActionState("start", true, null);
    const now = new Date().toISOString();
    setTickets((prev) =>
      prev.map((t) =>
        t.id === ticket.id
          ? {
              ...t,
              status: TicketStatus.IN_PROGRESS,
              startedAt: now,
              updatedAt: now,
              history: [
                ...t.history,
                {
                  id: `hist-${Date.now()}`,
                  ticketId: t.id,
                  fromStatus: t.status,
                  toStatus: TicketStatus.IN_PROGRESS,
                  changedBy: { id: "preview-tech", name: "فني المعاينة" },
                  reason: "وصول الفني لموقع العميل",
                  createdAt: now,
                },
              ],
            }
          : t
      )
    );
    setActionState("start", false, null);
  };

  const handleCompleteTicket = (ticket: TicketDetailModel) => {
    if (ticket.type === TicketType.INSTALLATION && ticket.photos.length === 0) return;
    setActionState("complete", true, null);
    const now = new Date().toISOString();
    setTickets((prev) =>
      prev.map((t) =>
        t.id === ticket.id
          ? {
              ...t,
              status: TicketStatus.COMPLETED,
              completedAt: now,
              updatedAt: now,
              history: [
                ...t.history,
                {
                  id: `hist-${Date.now()}`,
                  ticketId: t.id,
                  fromStatus: t.status,
                  toStatus: TicketStatus.COMPLETED,
                  changedBy: { id: "preview-tech", name: "فني المعاينة" },
                  reason: "إغلاق التذكرة",
                  createdAt: now,
                },
              ],
            }
          : t
      )
    );
    setActionState("complete", false, null);
  };

  return (
    <div className="space-y-6" dir="rtl" data-testid="tickets-preview-workspace">
      <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span>
            <strong>معاينة المرحلة الثالثة (M3a Tickets — بيانات تجريبية معزولة):</strong> هذه
            الواجهة غير متصلة بالخادم وتستخدم عقود <code>@alfahd/types</code> المجمّدة.
          </span>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="preview-role-select" className="font-semibold">
              محاكاة الدور:
            </label>
            <select
              id="preview-role-select"
              value={previewRole}
              onChange={(e) => setPreviewRole(e.target.value as Role)}
              className="h-8 rounded-lg border border-amber-300 bg-background px-2 text-xs"
            >
              <option value={Role.ADMIN}>مدير النظام (ADMIN)</option>
              <option value={Role.CS}>خدمة العملاء (CS)</option>
              <option value={Role.TECHNICIAN}>فني (TECHNICIAN)</option>
            </select>

            <label htmlFor="preview-state-select" className="font-semibold">
              الحالة:
            </label>
            <select
              id="preview-state-select"
              value={previewMode}
              onChange={(e) => setPreviewMode(e.target.value as PreviewMode)}
              className="h-8 rounded-lg border border-amber-300 bg-background px-2 text-xs"
            >
              <option value="ready">بيانات جاهزة</option>
              <option value="loading">جارٍ التحميل</option>
              <option value="empty">فارغة</option>
              <option value="error">خطأ</option>
            </select>
          </div>
        </div>
      </div>

      {selectedTicket ? (
        <TicketDetail
          key={selectedTicket.id}
          data={{ kind: "ready", value: selectedTicket }}
          capabilities={capabilities}
          actions={actions}
          canViewRoute={trackingCapabilities.viewTicketRoute}
          routeState={
            PREVIEW_TICKET_ROUTES[selectedTicket.id] &&
            PREVIEW_TICKET_ROUTES[selectedTicket.id].length > 0
              ? { kind: "ready", value: PREVIEW_TICKET_ROUTES[selectedTicket.id] }
              : { kind: "empty" }
          }
          onBack={() => setSelectedTicketId(null)}
          onAssign={(t) => setAssignTarget(t)}
          onStart={handleStartTicket}
          onComplete={handleCompleteTicket}
          onCancel={(t) => setCancelTarget(t)}
          onUploadPhoto={(t) => setPhotoTarget(t)}
          onRate={(t) => setRateTarget(t)}
        />
      ) : (
        <>
          <PageHeader
            title="إدارة التذاكر الميدانية (معاينة M3a)"
            description="عرض التذاكر، البحث والفلترة، التعيين اليدوي، سجل الحالات، وإثباتات الإغلاق."
            action={
              capabilities.create && (
                <Button
                  type="button"
                  onClick={() => {
                    setSelectedCustomerId("");
                    setCreateAction({ pending: false, error: null });
                    setIsCreateOpen(true);
                  }}
                  className="bg-teal-600 text-white hover:bg-teal-700"
                  data-testid="ticket-create-open-btn"
                >
                  <Plus className="me-1.5 size-4" aria-hidden="true" />
                  تذكرة جديدة
                </Button>
              )
            }
          />

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>إجمالي التذاكر</span>
                <Ticket className="size-4" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-bold">{tickets.length}</p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
              <p className="text-xs text-amber-700 dark:text-amber-400">قيد الانتظار</p>
              <p className="mt-2 text-2xl font-bold">
                {tickets.filter((t) => t.status === TicketStatus.PENDING).length}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
              <p className="text-xs text-indigo-700 dark:text-indigo-400">قيد التنفيذ</p>
              <p className="mt-2 text-2xl font-bold">
                {tickets.filter((t) => t.status === TicketStatus.IN_PROGRESS).length}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
              <p className="text-xs text-emerald-700 dark:text-emerald-400">مكتملة</p>
              <p className="mt-2 text-2xl font-bold">
                {tickets.filter((t) => t.status === TicketStatus.COMPLETED).length}
              </p>
            </div>
          </div>

          <TicketFilters
            filter={filter}
            technicians={PREVIEW_ASSIGNABLE_TECHNICIANS.map((t) => ({ id: t.id, name: t.name }))}
            customers={customers.map((c) => ({ id: c.id, name: c.name }))}
            onFilterChange={(next) => {
              setFilter(next);
              setPage(1);
            }}
            onReset={() => {
              setFilter({});
              setPage(1);
            }}
          />

          <TicketTable
            data={tableRemote}
            capabilities={capabilities}
            onPageChange={setPage}
            onViewDetail={(row) => setSelectedTicketId(row.id)}
            onAssign={(row) => setAssignTarget(row)}
            onCancel={(row) => setCancelTarget(row)}
            onRate={(row) => setRateTarget(row)}
          />
        </>
      )}

      <TicketForm
        key={`create-${isCreateOpen}`}
        isOpen={isCreateOpen}
        customers={customers}
        selectedCustomerId={selectedCustomerId}
        onCustomerChange={setSelectedCustomerId}
        canQuickCreateCustomer={customerCapabilities.create}
        onQuickCreateCustomer={() => setIsQuickCreateCustomerOpen(true)}
        action={createAction}
        onClose={() => {
          setIsQuickCreateCustomerOpen(false);
          setIsCreateOpen(false);
        }}
        onSubmit={handleCreateTicket}
      />

      <CustomerForm
        key={`quick-customer-${isQuickCreateCustomerOpen}`}
        isOpen={isQuickCreateCustomerOpen}
        mode="create"
        onClose={() => setIsQuickCreateCustomerOpen(false)}
        onSubmit={handleQuickCreateCustomer}
      />

      <TicketAssignDialog
        key={`assign-${assignTarget?.id ?? "none"}-${Boolean(assignTarget)}`}
        isOpen={Boolean(assignTarget)}
        ticket={assignTarget}
        technicians={PREVIEW_ASSIGNABLE_TECHNICIANS}
        action={actions.assign}
        onClose={() => setAssignTarget(null)}
        onConfirm={handleAssign}
      />

      <TicketCancelDialog
        key={`cancel-${cancelTarget?.id ?? "none"}-${Boolean(cancelTarget)}`}
        isOpen={Boolean(cancelTarget)}
        ticket={cancelTarget}
        action={actions.cancel}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancel}
      />

      <TicketRatingDialog
        key={`rate-${rateTarget?.id ?? "none"}-${Boolean(rateTarget)}`}
        isOpen={Boolean(rateTarget)}
        ticket={rateTarget}
        action={actions.rate}
        onClose={() => setRateTarget(null)}
        onConfirm={handleRate}
      />

      <TicketPhotoUploadDialog
        key={`photo-${photoTarget?.id ?? "none"}-${Boolean(photoTarget)}`}
        isOpen={Boolean(photoTarget)}
        ticket={photoTarget}
        action={actions.uploadPhoto}
        onClose={() => setPhotoTarget(null)}
        onUpload={handleUploadPhoto}
      />
    </div>
  );
}
