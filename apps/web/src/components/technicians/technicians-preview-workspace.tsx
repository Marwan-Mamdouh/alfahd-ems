"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Role, TicketStatus, UserStatus } from "@alfahd/types";
import { PageHeader } from "@/components/shared/page-header/page-header";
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
import {
  PREVIEW_REDISTRIBUTION_PREVIEW,
  PREVIEW_TECHNICIANS,
  PREVIEW_TICKETS,
} from "@/phase3-proposal/fixtures";
import { getProposedTechnicianCapabilities } from "@/phase3-proposal/permissions-proposal";
import { TechnicianDetail } from "./technician-detail";
import { TechnicianRedistributionDialog } from "./technician-redistribution-dialog";
import { TechnicianTable } from "./technician-table";

export function TechniciansPreviewWorkspace() {
  const [technicians, setTechnicians] = useState<TechnicianDetailModel[]>([...PREVIEW_TECHNICIANS]);
  const [filter, setFilter] = useState<TechnicianFilter>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [assignModalTech, setAssignModalTech] = useState<TechnicianOperationRow | null>(null);
  const [chosenTicketId, setChosenTicketId] = useState<string>("");
  const [redistributeTech, setRedistributeTech] = useState<TechnicianOperationRow | null>(null);
  const [redistributionPreview, setRedistributionPreview] = useState<RedistributionPreviewModel>(
    PREVIEW_REDISTRIBUTION_PREVIEW
  );

  const capabilities = useMemo(() => getProposedTechnicianCapabilities(Role.CS), []);

  const pendingTickets = useMemo(
    () => PREVIEW_TICKETS.filter((t) => t.status === TicketStatus.PENDING),
    []
  );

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
  }> =
    filtered.length === 0
      ? { kind: "empty" }
      : {
          kind: "ready",
          value: { items: filtered, total: filtered.length, page: 1, pageSize: 20 },
        };

  const selectedTech = useMemo(
    () => technicians.find((t) => t.id === selectedId) ?? null,
    [technicians, selectedId]
  );

  const handleAssignPreview = () => {
    if (!assignModalTech || !chosenTicketId) return;
    const ticket = pendingTickets.find((t) => t.id === chosenTicketId);
    if (!ticket) return;

    setTechnicians((prev) =>
      prev.map((tech) =>
        tech.id === assignModalTech.id
          ? {
              ...tech,
              assignedTicketsCount: tech.assignedTicketsCount + 1,
              assignedTickets: [
                ...tech.assignedTickets,
                {
                  ...ticket,
                  status: TicketStatus.ASSIGNED,
                  assignedTechnician: { id: tech.id, name: tech.name },
                  assignedAt: new Date().toISOString(),
                },
              ],
            }
          : tech
      )
    );
    setAssignModalTech(null);
    setChosenTicketId("");
  };

  const openRedistributionPreview = (tech: TechnicianOperationRow) => {
    setRedistributeTech(tech);
    setRedistributionPreview({
      ...PREVIEW_REDISTRIBUTION_PREVIEW,
      sourceTechnicianId: tech.id,
      sourceTechnicianName: tech.name,
    });
  };

  const handleOverrideRedistribution = async (input: OverrideSuggestionInput) => {
    const replacement = technicians.find((t) => t.id === input.overrideTechnicianId);
    setRedistributionPreview((prev) => ({
      ...prev,
      batch: {
        ...prev.batch,
        suggestions: prev.batch.suggestions.map((s) =>
          s.id === input.suggestionId
            ? {
                ...s,
                status: "CONFIRMED",
                confirmedTechnicianId: input.overrideTechnicianId,
                confirmedTechnicianName: replacement?.name ?? null,
                overrideReason: input.overrideReason,
                decidedAt: new Date().toISOString(),
              }
            : s
        ),
      },
    }));
  };

  const handleConfirmRedistribution = async (technicianId: string) => {
    setTechnicians((prev) =>
      prev.map((t) =>
        t.id === technicianId
          ? {
              ...t,
              status: UserStatus.ON_LEAVE,
              assignedTicketsCount: 0,
              inProgressTicketNumber: null,
              assignedTickets: [],
            }
          : t
      )
    );
    setRedistributeTech(null);
  };

  return (
    <div className="space-y-6" dir="rtl" data-testid="technicians-preview-workspace">
      <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
        <strong>معاينة المرحلة الثالثة (Technicians — بيانات تجريبية معزولة):</strong> تعرض هذه
        الواجهة حالات التوفر الموثّقة فقط (<code>ACTIVE | ON_LEAVE | INACTIVE</code> وحالة تسجيل
        الحضور) دون أي حسابات عبء عمل غير معتمدة.
        <TechnicianRedistributionDialog
          isOpen={Boolean(redistributeTech)}
          technician={redistributeTech}
          previewState={
            redistributeTech ? { kind: "ready", value: redistributionPreview } : { kind: "empty" }
          }
          availableTechnicians={technicians}
          capabilities={{ redistribute: capabilities.redistribute }}
          onClose={() => setRedistributeTech(null)}
          onConfirmRedistribution={handleConfirmRedistribution}
          onOverrideSuggestion={handleOverrideRedistribution}
        />
      </div>

      {selectedTech ? (
        <TechnicianDetail
          data={{ kind: "ready", value: selectedTech }}
          capabilities={capabilities}
          onBack={() => setSelectedId(null)}
          onAssignTicket={(tech) => setAssignModalTech(tech)}
          onRedistribute={openRedistributionPreview}
        />
      ) : (
        <>
          <PageHeader
            title="الفنيون والتوزيع الميداني (معاينة)"
            description="متابعة حالة الفنيين الميدانيين، حضورهم اليومي، والتذاكر المسندة إليهم."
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
              <TechnicianRedistributionDialog
                isOpen={Boolean(redistributeTech)}
                technician={redistributeTech}
                previewState={
                  redistributeTech
                    ? { kind: "ready", value: redistributionPreview }
                    : { kind: "empty" }
                }
                availableTechnicians={technicians}
                capabilities={{ redistribute: capabilities.redistribute }}
                onClose={() => setRedistributeTech(null)}
                onConfirmRedistribution={handleConfirmRedistribution}
                onOverrideSuggestion={handleOverrideRedistribution}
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
            <TechnicianRedistributionDialog
              isOpen={Boolean(redistributeTech)}
              technician={redistributeTech}
              previewState={
                redistributeTech
                  ? { kind: "ready", value: redistributionPreview }
                  : { kind: "empty" }
              }
              availableTechnicians={technicians}
              capabilities={{ redistribute: capabilities.redistribute }}
              onClose={() => setRedistributeTech(null)}
              onConfirmRedistribution={handleConfirmRedistribution}
              onOverrideSuggestion={handleOverrideRedistribution}
            />
          </div>

          <TechnicianTable
            data={tableRemote}
            capabilities={capabilities}
            onViewDetail={(t) => setSelectedId(t.id)}
            onAssignTicket={(t) => setAssignModalTech(t)}
            onRedistribute={openRedistributionPreview}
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
                {t.ticketNumber} — {t.customer.name}
              </option>
            ))}
          </select>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setAssignModalTech(null)}>
              إلغاء
            </Button>
            <Button
              type="button"
              disabled={!chosenTicketId}
              onClick={handleAssignPreview}
              className="bg-teal-600 text-white hover:bg-teal-700"
            >
              تعيين (معاينة)
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <TechnicianRedistributionDialog
        isOpen={Boolean(redistributeTech)}
        technician={redistributeTech}
        previewState={
          redistributeTech ? { kind: "ready", value: redistributionPreview } : { kind: "empty" }
        }
        availableTechnicians={technicians}
        capabilities={{ redistribute: capabilities.redistribute }}
        onClose={() => setRedistributeTech(null)}
        onConfirmRedistribution={handleConfirmRedistribution}
        onOverrideSuggestion={handleOverrideRedistribution}
      />
    </div>
  );
}
