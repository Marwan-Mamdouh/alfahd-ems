"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Plus, Ticket } from "lucide-react";
import { AssignmentBatchType, TicketStatus } from "@alfahd/types";
import { RoleGuard } from "@/core/auth/guards";
import { useAuthStore } from "@/core/auth/auth.store";
import {
  getCustomerCapabilities,
  getMorningAssignmentCapabilities,
  getTicketCapabilities,
  getTrackingCapabilities,
} from "@/core/permissions/permissions";
import { useCreateCustomer, useCustomers } from "@/core/query/use-customers";
import {
  useAssignmentBatches,
  useDecideAssignmentSuggestion,
} from "@/core/query/use-dispatch";
import { useTechniciansLookup } from "@/core/query/use-employee-lookup";
import {
  extractErrorMessage,
  useAssignTicket,
  useCancelTicket,
  useCompleteTicket,
  useCreateTicket,
  useRateTicket,
  useStartTicket,
  useTicket,
  useTickets,
  useUploadTicketPhoto,
} from "@/core/query/use-tickets";
import { useTicketRoute } from "@/core/query/use-tracking";
import { CustomerForm } from "@/components/customers/customer-form";
import { PageHeader } from "@/components/shared/page-header/page-header";
import {
  TicketAssignDialog,
  TicketCancelDialog,
  TicketDetail,
  TicketFilters,
  TicketForm,
  TicketPhotoUploadDialog,
  TicketRatingDialog,
  TicketTable,
  isTicketDateRangeInvalid,
} from "@/components/tickets";
import {
  lookupToTechnicianRow,
  toTicketDetailModel,
  toTicketRow,
} from "@/components/tickets/ticket-mappers";
import { Button } from "@/components/ui/button";
import type {
  AssignTicketDto,
  CancelTicketDto,
  CreateCustomerDto,
  CreateTicketFormValues,
  OverrideSuggestionInput,
  Remote,
  SubmitTicketRatingDto,
  TicketActionsState,
  TicketDetailModel,
  TicketFilter,
  TicketRow,
} from "@/phase3-proposal/contracts";

const PAGE_SIZE = 20;

function TicketsContent() {
  const searchParams = useSearchParams();
  const initialTicketId = searchParams?.get("ticketId") ?? null;

  const role = useAuthStore((s) => s.user?.role ?? null);
  const capabilities = useMemo(() => getTicketCapabilities(role), [role]);
  const customerCapabilities = useMemo(() => getCustomerCapabilities(role), [role]);
  const trackingCapabilities = useMemo(() => getTrackingCapabilities(role), [role]);
  const dispatchCapabilities = useMemo(() => getMorningAssignmentCapabilities(role), [role]);

  const [filter, setFilter] = useState<TicketFilter>({});
  const [page, setPage] = useState(1);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(initialTicketId);
  const [routeRequested, setRouteRequested] = useState(false);

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [isQuickCreateCustomerOpen, setIsQuickCreateCustomerOpen] = useState(false);
  const [assignTarget, setAssignTarget] = useState<TicketRow | null>(null);
  const [cancelTarget, setCancelTarget] = useState<TicketRow | null>(null);
  const [rateTarget, setRateTarget] = useState<TicketRow | null>(null);
  const [photoTarget, setPhotoTarget] = useState<TicketRow | null>(null);
  const [actions, setActions] = useState<TicketActionsState>({});
  const [createError, setCreateError] = useState<string | null>(null);
  const [intradayActionError, setIntradayActionError] = useState<string | null>(null);

  const invalidDateRange = isTicketDateRangeInvalid(filter.from, filter.to);

  const ticketsQuery = useTickets(
    invalidDateRange
      ? undefined
      : {
          ...filter,
          page,
          limit: PAGE_SIZE,
        },
    { enabled: !invalidDateRange }
  );

  const ticketDetailQuery = useTicket(selectedTicketId ?? undefined, {
    enabled: Boolean(selectedTicketId),
  });

  const customersQuery = useCustomers(
    { limit: 100 },
    { enabled: customerCapabilities.read || capabilities.create }
  );

  const techLookup = useTechniciansLookup(undefined, {
    enabled: capabilities.assign,
  });

  const routeQuery = useTicketRoute(selectedTicketId ?? undefined, {
    enabled: Boolean(selectedTicketId) && trackingCapabilities.viewTicketRoute && routeRequested,
  });

  const intradayBatchesQuery = useAssignmentBatches(
    { type: AssignmentBatchType.INTRADAY, limit: 20 },
    { enabled: Boolean(selectedTicketId) && dispatchCapabilities.view }
  );

  const createTicketMutation = useCreateTicket();
  const createCustomerMutation = useCreateCustomer();
  const assignTicketMutation = useAssignTicket();
  const startTicketMutation = useStartTicket();
  const completeTicketMutation = useCompleteTicket();
  const cancelTicketMutation = useCancelTicket();
  const uploadPhotoMutation = useUploadTicketPhoto();
  const rateTicketMutation = useRateTicket();
  const decideSuggestionMutation = useDecideAssignmentSuggestion();

  const customers = useMemo(() => customersQuery.data?.items ?? [], [customersQuery.data]);
  const assignableTechnicians = useMemo(
    () =>
      techLookup.technicians.map((t) => ({
        id: t.id,
        name: t.name,
        status: t.status,
      })),
    [techLookup.technicians]
  );
  const intradayTechnicians = useMemo(
    () => techLookup.technicians.map(lookupToTechnicianRow),
    [techLookup.technicians]
  );

  const ticketRows = useMemo(
    () => (ticketsQuery.data?.items ?? []).map(toTicketRow),
    [ticketsQuery.data]
  );

  const tableRemote: Remote<{
    items: readonly TicketRow[];
    total: number;
    page: number;
    pageSize: number;
  }> = ticketsQuery.isLoading
    ? { kind: "loading" }
    : ticketsQuery.isError
      ? {
          kind: "error",
          message: extractErrorMessage(ticketsQuery.error, "تعذر تحميل قائمة التذاكر."),
          retry: () => void ticketsQuery.refetch(),
        }
      : !ticketsQuery.data || ticketRows.length === 0
        ? { kind: "empty" }
        : {
            kind: "ready",
            value: {
              items: ticketRows,
              total: ticketsQuery.data.total,
              page,
              pageSize: PAGE_SIZE,
            },
          };

  const detailRemote: Remote<TicketDetailModel> = ticketDetailQuery.isLoading
    ? { kind: "loading" }
    : ticketDetailQuery.isError
      ? {
          kind: "error",
          message: extractErrorMessage(ticketDetailQuery.error, "تعذر تحميل تفاصيل التذكرة."),
          retry: () => void ticketDetailQuery.refetch(),
        }
      : ticketDetailQuery.data
        ? { kind: "ready", value: toTicketDetailModel(ticketDetailQuery.data) }
        : { kind: "empty" };

  const routeRemote: Remote<readonly { lat: number; lng: number; recordedAt: string }[]> =
    routeQuery.isLoading
      ? { kind: "loading" }
      : routeQuery.isError
        ? {
            kind: "error",
            message: extractErrorMessage(routeQuery.error, "تعذر تحميل مسار التذكرة."),
            retry: () => void routeQuery.refetch(),
          }
        : !routeQuery.data || routeQuery.data.length === 0
          ? { kind: "empty" }
          : { kind: "ready", value: routeQuery.data };

  const activeIntradaySuggestion = useMemo(() => {
    if (!selectedTicketId) return null;
    for (const batch of intradayBatchesQuery.data?.items ?? []) {
      const hit = (batch.suggestions ?? []).find(
        (s) => s.ticketId === selectedTicketId && s.status === "PROPOSED"
      );
      if (hit) return hit;
    }
    return null;
  }, [intradayBatchesQuery.data, selectedTicketId]);

  const setActionState = (
    key: keyof TicketActionsState,
    pending: boolean,
    error: string | null
  ) => {
    setActions((prev) => ({ ...prev, [key]: { pending, error } }));
  };

  const handleCreateTicket = async (values: CreateTicketFormValues) => {
    setCreateError(null);
    try {
      await createTicketMutation.mutateAsync(values);
      setIsCreateOpen(false);
    } catch (err) {
      setCreateError(extractErrorMessage(err, "تعذر إنشاء التذكرة."));
      throw err;
    }
  };

  const handleQuickCreateCustomer = async (values: CreateCustomerDto) => {
    const created = await createCustomerMutation.mutateAsync(values);
    setSelectedCustomerId(created.id);
    setIsQuickCreateCustomerOpen(false);
  };

  const handleAssignConfirm = async (dto: AssignTicketDto) => {
    if (!assignTarget) return;
    setActionState("assign", true, null);
    try {
      await assignTicketMutation.mutateAsync({ id: assignTarget.id, dto });
      setActionState("assign", false, null);
      setAssignTarget(null);
    } catch (err) {
      setActionState("assign", false, extractErrorMessage(err, "تعذر تعيين التذكرة."));
      throw err;
    }
  };

  const handleStartTicket = async (ticket: TicketDetailModel) => {
    setActionState("start", true, null);
    try {
      await startTicketMutation.mutateAsync(ticket.id);
      setActionState("start", false, null);
    } catch (err) {
      setActionState("start", false, extractErrorMessage(err, "تعذر بدء التذكرة."));
    }
  };

  const handleCompleteTicket = async (ticket: TicketDetailModel) => {
    setActionState("complete", true, null);
    try {
      await completeTicketMutation.mutateAsync({
        id: ticket.id,
        dto: ticket.assignedRouter ? { routerId: ticket.assignedRouter.id } : {},
      });
      setActionState("complete", false, null);
    } catch (err) {
      setActionState("complete", false, extractErrorMessage(err, "تعذر إكمال التذكرة."));
    }
  };

  const handleCancelConfirm = async (dto: CancelTicketDto) => {
    if (!cancelTarget) return;
    setActionState("cancel", true, null);
    try {
      await cancelTicketMutation.mutateAsync({ id: cancelTarget.id, dto });
      setActionState("cancel", false, null);
      setCancelTarget(null);
    } catch (err) {
      setActionState("cancel", false, extractErrorMessage(err, "تعذر إلغاء التذكرة."));
      throw err;
    }
  };

  const handleUploadPhoto = async (file: File) => {
    if (!photoTarget) return;
    setActionState("uploadPhoto", true, null);
    try {
      await uploadPhotoMutation.mutateAsync({ id: photoTarget.id, file });
      setActionState("uploadPhoto", false, null);
      setPhotoTarget(null);
    } catch (err) {
      setActionState("uploadPhoto", false, extractErrorMessage(err, "تعذر رفع الصورة."));
      throw err;
    }
  };

  const handleRateConfirm = async (dto: SubmitTicketRatingDto) => {
    if (!rateTarget) return;
    setActionState("rate", true, null);
    try {
      await rateTicketMutation.mutateAsync({ id: rateTarget.id, dto });
      setActionState("rate", false, null);
      setRateTarget(null);
    } catch (err) {
      setActionState("rate", false, extractErrorMessage(err, "تعذر إرسال التقييم."));
      throw err;
    }
  };

  const handleConfirmIntraday = async (suggestionId: string) => {
    setIntradayActionError(null);
    try {
      await decideSuggestionMutation.mutateAsync({
        id: suggestionId,
        dto: { decision: "CONFIRMED" },
      });
    } catch (err) {
      setIntradayActionError(extractErrorMessage(err, "تعذر تأكيد المقترح."));
      throw err;
    }
  };

  const handleOverrideIntraday = async (input: OverrideSuggestionInput) => {
    setIntradayActionError(null);
    try {
      await decideSuggestionMutation.mutateAsync({
        id: input.suggestionId,
        dto: {
          decision: "CONFIRMED",
          overrideTechnicianId: input.overrideTechnicianId,
          overrideReason: input.overrideReason,
        },
      });
    } catch (err) {
      setIntradayActionError(extractErrorMessage(err, "تعذر تعديل المقترح."));
      throw err;
    }
  };

  const handleRejectIntraday = async (suggestionId: string) => {
    setIntradayActionError(null);
    try {
      await decideSuggestionMutation.mutateAsync({
        id: suggestionId,
        dto: { decision: "REJECTED" },
      });
    } catch (err) {
      setIntradayActionError(extractErrorMessage(err, "تعذر رفض المقترح."));
      throw err;
    }
  };

  return (
    <div className="space-y-6" dir="rtl" data-testid="tickets-page">
      {selectedTicketId ? (
        <TicketDetail
          key={selectedTicketId}
          data={detailRemote}
          capabilities={capabilities}
          actions={actions}
          canViewRoute={trackingCapabilities.viewTicketRoute}
          routeState={routeRemote}
          onOpenRouteTab={() => setRouteRequested(true)}
          intradaySuggestion={activeIntradaySuggestion}
          intradayTechnicians={intradayTechnicians}
          intradayCapabilities={{
            confirmBatch: dispatchCapabilities.confirmBatch,
            overrideSuggestion: dispatchCapabilities.overrideSuggestion,
            rejectSuggestion: dispatchCapabilities.rejectSuggestion,
          }}
          intradayActionPending={decideSuggestionMutation.isPending}
          intradayActionError={intradayActionError}
          onConfirmIntradaySuggestion={handleConfirmIntraday}
          onOverrideIntradaySuggestion={handleOverrideIntraday}
          onRejectIntradaySuggestion={handleRejectIntraday}
          onBack={() => {
            setSelectedTicketId(null);
            setRouteRequested(false);
          }}
          onAssign={(t) => setAssignTarget(t)}
          onStart={(t) => void handleStartTicket(t)}
          onComplete={(t) => void handleCompleteTicket(t)}
          onCancel={(t) => setCancelTarget(t)}
          onUploadPhoto={(t) => setPhotoTarget(t)}
          onRate={(t) => setRateTarget(t)}
        />
      ) : (
        <>
          <PageHeader
            title="إدارة التذاكر الميدانية"
            description="عرض التذاكر، البحث والفلترة، التعيين اليدوي، سجل الحالات، وإثباتات الإغلاق."
            action={
              capabilities.create && (
                <Button
                  type="button"
                  onClick={() => {
                    setSelectedCustomerId("");
                    setCreateError(null);
                    setIsCreateOpen(true);
                  }}
                  className="bg-teal-600 text-white hover:bg-teal-700"
                  data-testid="ticket-create-open-btn"
                >
                  <Plus data-icon="inline-start" aria-hidden="true" />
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
              <p className="mt-2 text-2xl font-bold">{ticketsQuery.data?.total ?? 0}</p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
              <p className="text-xs text-amber-700 dark:text-amber-400">قيد الانتظار (الصفحة)</p>
              <p className="mt-2 text-2xl font-bold">
                {ticketRows.filter((t) => t.status === TicketStatus.PENDING).length}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
              <p className="text-xs text-indigo-700 dark:text-indigo-400">قيد التنفيذ (الصفحة)</p>
              <p className="mt-2 text-2xl font-bold">
                {ticketRows.filter((t) => t.status === TicketStatus.IN_PROGRESS).length}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
              <p className="text-xs text-emerald-700 dark:text-emerald-400">مكتملة (الصفحة)</p>
              <p className="mt-2 text-2xl font-bold">
                {ticketRows.filter((t) => t.status === TicketStatus.COMPLETED).length}
              </p>
            </div>
          </div>

          <TicketFilters
            filter={filter}
            technicians={assignableTechnicians.map((t) => ({ id: t.id, name: t.name }))}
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
            onViewDetail={(row) => {
              setSelectedTicketId(row.id);
              setRouteRequested(false);
            }}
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
        action={{ pending: createTicketMutation.isPending, error: createError }}
        onClose={() => setIsCreateOpen(false)}
        onSubmit={handleCreateTicket}
      />

      <CustomerForm
        key={`quick-cust-${isQuickCreateCustomerOpen}`}
        isOpen={isQuickCreateCustomerOpen}
        mode="create"
        action={{
          pending: createCustomerMutation.isPending,
          error: createCustomerMutation.isError
            ? extractErrorMessage(createCustomerMutation.error, "تعذر إضافة العميل.")
            : null,
        }}
        onClose={() => setIsQuickCreateCustomerOpen(false)}
        onSubmit={handleQuickCreateCustomer}
      />

      <TicketAssignDialog
        key={`assign-${assignTarget?.id ?? "none"}`}
        isOpen={Boolean(assignTarget)}
        ticket={assignTarget}
        technicians={assignableTechnicians}
        action={actions.assign}
        onClose={() => setAssignTarget(null)}
        onConfirm={handleAssignConfirm}
      />

      <TicketCancelDialog
        key={`cancel-${cancelTarget?.id ?? "none"}`}
        isOpen={Boolean(cancelTarget)}
        ticket={cancelTarget}
        action={actions.cancel}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancelConfirm}
      />

      <TicketPhotoUploadDialog
        key={`photo-${photoTarget?.id ?? "none"}`}
        isOpen={Boolean(photoTarget)}
        ticket={photoTarget}
        action={actions.uploadPhoto}
        onClose={() => setPhotoTarget(null)}
        onUpload={handleUploadPhoto}
      />

      <TicketRatingDialog
        key={`rate-${rateTarget?.id ?? "none"}`}
        isOpen={Boolean(rateTarget)}
        ticket={rateTarget}
        action={actions.rate}
        onClose={() => setRateTarget(null)}
        onConfirm={handleRateConfirm}
      />
    </div>
  );
}

export default function TicketsPage() {
  return (
    <RoleGuard permission="tickets.read">
      <Suspense fallback={null}>
        <TicketsContent />
      </Suspense>
    </RoleGuard>
  );
}
