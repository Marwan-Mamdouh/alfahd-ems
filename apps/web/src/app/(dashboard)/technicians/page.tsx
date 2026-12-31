"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Role, TicketStatus, UserStatus } from "@alfahd/types";
import { RoleGuard } from "@/core/auth/guards";
import { useAuthStore } from "@/core/auth/auth.store";
import { getTechnicianCapabilities } from "@/core/permissions/permissions";
import {
  extractErrorMessage,
  useConfirmAssignmentBatch,
  useDecideAssignmentSuggestion,
  usePreviewTechnicianRedistribution,
} from "@/core/query/use-dispatch";
import { useTechniciansLookup } from "@/core/query/use-employee-lookup";
import { useAssignTicket, useTickets } from "@/core/query/use-tickets";
import { PageHeader } from "@/components/shared/page-header/page-header";
import {
  TechnicianDetail,
  TechnicianRedistributionDialog,
  TechnicianTable,
} from "@/components/technicians";
import { lookupToTechnicianRow, toTicketRow } from "@/components/tickets/ticket-mappers";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type {
  OverrideSuggestionInput,
  RedistributionPreviewModel,
  Remote,
  TechnicianDetailModel,
  TechnicianFilter,
  TechnicianOperationRow,
} from "@/phase3-proposal/contracts";

function TechniciansContent() {
  const role = useAuthStore((s) => s.user?.role ?? null);
  const capabilities = useMemo(() => getTechnicianCapabilities(role), [role]);

  const [filter, setFilter] = useState<TechnicianFilter>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [assignModalTech, setAssignModalTech] = useState<TechnicianOperationRow | null>(null);
  const [chosenTicketId, setChosenTicketId] = useState<string>("");
  const [redistributeTech, setRedistributeTech] = useState<TechnicianOperationRow | null>(null);
  const [redistributionPreview, setRedistributionPreview] =
    useState<RedistributionPreviewModel | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const techLookup = useTechniciansLookup(undefined, { enabled: capabilities.read });
  const ticketsQuery = useTickets({ limit: 100 }, { enabled: capabilities.read });

  const assignTicketMutation = useAssignTicket();
  const previewRedistributionMutation = usePreviewTechnicianRedistribution();
  const confirmBatchMutation = useConfirmAssignmentBatch();
  const decideSuggestionMutation = useDecideAssignmentSuggestion();

  const allTickets = useMemo(
    () => (ticketsQuery.data?.items ?? []).map(toTicketRow),
    [ticketsQuery.data]
  );

  const pendingTickets = useMemo(
    () => allTickets.filter((t) => t.status === TicketStatus.PENDING),
    [allTickets]
  );

  const technicians = useMemo<TechnicianDetailModel[]>(() => {
    return techLookup.technicians
      .filter((t) => t.role === Role.TECHNICIAN)
      .map((tech) => {
        const assignedTickets = allTickets.filter(
          (t) =>
            t.assignedTechnician?.id === tech.id &&
            (t.status === TicketStatus.ASSIGNED || t.status === TicketStatus.IN_PROGRESS)
        );
        const inProgress = assignedTickets.find((t) => t.status === TicketStatus.IN_PROGRESS);
        return {
          ...lookupToTechnicianRow(tech),
          assignedTicketsCount: assignedTickets.length,
          inProgressTicketNumber: inProgress?.ticketNumber ?? null,
          assignedTickets,
        };
      });
  }, [allTickets, techLookup.technicians]);

  const filtered = useMemo(() => {
    const q = filter.search?.trim().toLowerCase();
    return technicians.filter((tech) => {
      if (filter.status && tech.status !== filter.status) return false;
      if (q && !tech.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [technicians, filter]);

  const tableRemote: Remote<{
    items: readonly TechnicianOperationRow[];
    total: number;
    page: number;
    pageSize: number;
  }> = techLookup.isLoading
    ? { kind: "loading" }
    : techLookup.isError
      ? {
          kind: "error",
          message: techLookup.error ?? "تعذر تحميل بيانات الفنيين.",
          retry: () => void techLookup.refetch(),
        }
      : filtered.length === 0
        ? { kind: "empty" }
        : {
            kind: "ready",
            value: { items: filtered, total: filtered.length, page: 1, pageSize: 100 },
          };

  const selectedTech = useMemo(
    () => technicians.find((t) => t.id === selectedId) ?? null,
    [technicians, selectedId]
  );

  const handleAssignSubmit = async () => {
    if (!assignModalTech || !chosenTicketId) return;
    await assignTicketMutation.mutateAsync({
      id: chosenTicketId,
      dto: { technicianId: assignModalTech.id },
    });
    setAssignModalTech(null);
    setChosenTicketId("");
  };

  const openRedistribution = async (tech: TechnicianOperationRow) => {
    setRedistributeTech(tech);
    setRedistributionPreview(null);
    setPreviewError(null);
    try {
      const response = await previewRedistributionMutation.mutateAsync(tech.id);
      setRedistributionPreview({
        sourceTechnicianId: response.sourceTechnicianId,
        sourceTechnicianName: tech.name,
        batch: response.batch,
      });
    } catch (err) {
      setPreviewError(extractErrorMessage(err, "تعذر إنشاء معاينة إعادة التوزيع."));
    }
  };

  const handleOverrideRedistribution = async (input: OverrideSuggestionInput) => {
    const updated = await decideSuggestionMutation.mutateAsync({
      id: input.suggestionId,
      dto: {
        decision: "CONFIRMED",
        overrideTechnicianId: input.overrideTechnicianId,
        overrideReason: input.overrideReason,
      },
    });
    setRedistributionPreview((prev) =>
      prev
        ? {
            ...prev,
            batch: {
              ...prev.batch,
              suggestions: (prev.batch.suggestions ?? []).map((s) =>
                s.id === updated.id ? { ...s, ...updated } : s
              ),
            },
          }
        : prev
    );
  };

  const handleRejectRedistribution = async (suggestionId: string) => {
    const updated = await decideSuggestionMutation.mutateAsync({
      id: suggestionId,
      dto: { decision: "REJECTED" },
    });
    setRedistributionPreview((prev) =>
      prev
        ? {
            ...prev,
            batch: {
              ...prev.batch,
              suggestions: (prev.batch.suggestions ?? []).map((s) =>
                s.id === updated.id ? { ...s, ...updated } : s
              ),
            },
          }
        : prev
    );
  };

  const handleConfirmRedistribution = async (_technicianId: string, batchId: string) => {
    const proposed = (redistributionPreview?.batch.suggestions ?? []).filter(
      (s) => s.status === "PROPOSED"
    );
    await confirmBatchMutation.mutateAsync({
      id: batchId,
      dto: {
        decisions: proposed.map((s) => ({
          suggestionId: s.id,
          decision: "CONFIRMED",
        })),
      },
    });
    setRedistributeTech(null);
    setRedistributionPreview(null);
  };

  const previewState: Remote<RedistributionPreviewModel> = previewRedistributionMutation.isPending
    ? { kind: "loading" }
    : previewError
      ? {
          kind: "error",
          message: previewError,
          retry: () => {
            if (redistributeTech) void openRedistribution(redistributeTech);
          },
        }
      : redistributionPreview
        ? { kind: "ready", value: redistributionPreview }
        : { kind: "empty" };

  return (
    <div className="space-y-6" dir="rtl" data-testid="technicians-page">
      {selectedTech ? (
        <TechnicianDetail
          data={{ kind: "ready", value: selectedTech }}
          capabilities={capabilities}
          onBack={() => setSelectedId(null)}
          onAssignTicket={(tech) => setAssignModalTech(tech)}
          onRedistribute={(tech) => void openRedistribution(tech)}
        />
      ) : (
        <>
          <PageHeader
            title="الفنيون والتوزيع الميداني"
            description="متابعة حالة الفنيين الميدانيين، التذاكر المسندة إليهم، وإعادة التوزيع عند الإجازة."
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
                onChange={(e) => setFilter((p) => ({ ...p, search: e.target.value || undefined }))}
                placeholder="بحث باسم الفني..."
                className="h-10 rounded-xl pe-4 ps-10 text-xs"
                data-testid="technician-search-input"
              />
            </div>

            <select
              aria-label="تصفية حسب حالة الفني"
              value={filter.status ?? ""}
              onChange={(e) =>
                setFilter((p) => ({
                  ...p,
                  status: (e.target.value || undefined) as UserStatus | undefined,
                }))
              }
              className="h-10 rounded-xl border border-input bg-background px-3 text-xs font-medium"
              data-testid="technician-filter-status"
            >
              <option value="">كل الحالات</option>
              <option value={UserStatus.ACTIVE}>نشط</option>
              <option value={UserStatus.ON_LEAVE}>في إجازة</option>
              <option value={UserStatus.INACTIVE}>غير نشط</option>
            </select>
          </div>

          <TechnicianTable
            data={tableRemote}
            capabilities={capabilities}
            onViewDetail={(t) => setSelectedId(t.id)}
            onAssignTicket={(t) => setAssignModalTech(t)}
            onRedistribute={(t) => void openRedistribution(t)}
          />
        </>
      )}

      <Dialog
        open={Boolean(assignModalTech)}
        onOpenChange={(open) => !open && setAssignModalTech(null)}
      >
        <DialogContent dir="rtl" className="max-w-md rounded-2xl">
          <DialogHeader className="text-start sm:text-start">
            <DialogTitle>تعيين تذكرة معلّقة للفني</DialogTitle>
            <DialogDescription>
              اختيار تذكرة قيد الانتظار لإسنادها إلى {assignModalTech?.name}.
            </DialogDescription>
          </DialogHeader>

          <select
            aria-label="اختيار التذكرة"
            value={chosenTicketId}
            onChange={(e) => setChosenTicketId(e.target.value)}
            className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
          >
            <option value="">اختر تذكرة...</option>
            {pendingTickets.map((t) => (
              <option key={t.id} value={t.id}>
                {t.ticketNumber} — {t.customer?.name ?? "—"}
              </option>
            ))}
          </select>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setAssignModalTech(null)}>
              إلغاء
            </Button>
            <Button
              type="button"
              disabled={!chosenTicketId || assignTicketMutation.isPending}
              onClick={() => void handleAssignSubmit()}
              className="bg-teal-600 text-white hover:bg-teal-700"
            >
              تعيين
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <TechnicianRedistributionDialog
        isOpen={Boolean(redistributeTech)}
        technician={redistributeTech}
        previewState={previewState}
        availableTechnicians={technicians}
        capabilities={{ redistribute: capabilities.redistribute }}
        confirmAction={{
          pending: confirmBatchMutation.isPending,
          error: confirmBatchMutation.isError
            ? extractErrorMessage(confirmBatchMutation.error, "تعذر تأكيد إعادة التوزيع.")
            : null,
        }}
        onClose={() => {
          setRedistributeTech(null);
          setRedistributionPreview(null);
          setPreviewError(null);
        }}
        onConfirmRedistribution={handleConfirmRedistribution}
        onOverrideSuggestion={handleOverrideRedistribution}
        onRejectSuggestion={handleRejectRedistribution}
      />
    </div>
  );
}

export default function TechniciansPage() {
  return (
    <RoleGuard permission="technicians.read">
      <TechniciansContent />
    </RoleGuard>
  );
}
