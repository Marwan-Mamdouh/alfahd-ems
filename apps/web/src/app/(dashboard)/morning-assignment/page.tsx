"use client";

import { useMemo, useState } from "react";
import { AssignmentBatchType } from "@alfahd/types";
import { RoleGuard } from "@/core/auth/guards";
import { useAuthStore } from "@/core/auth/auth.store";
import {
  getDispatchSettingsCapabilities,
  getMorningAssignmentCapabilities,
} from "@/core/permissions/permissions";
import {
  extractErrorMessage,
  useAssignmentBatch,
  useAssignmentBatches,
  useConfirmAssignmentBatch,
  useDecideAssignmentSuggestion,
  useMorningBatchSettings,
  useRunMorningBatch,
  useUpdateMorningBatchSettings,
} from "@/core/query/use-dispatch";
import { useTechniciansLookup } from "@/core/query/use-employee-lookup";
import { useAssignTicket } from "@/core/query/use-tickets";
import {
  MorningAssignmentBoard,
  MorningBatchSettingsPanel,
} from "@/components/morning-assignment";
import { PageHeader } from "@/components/shared/page-header/page-header";
import { TicketAssignDialog } from "@/components/tickets";
import { lookupToTechnicianRow } from "@/components/tickets/ticket-mappers";
import type {
  AssignTicketDto,
  MorningAssignmentBatch,
  MorningBatchSettingsDto,
  OverrideSuggestionInput,
  Remote,
  TicketRow,
  UpdateMorningBatchSettingsDto,
} from "@/phase3-proposal/contracts";

function MorningAssignmentContent() {
  const role = useAuthStore((s) => s.user?.role ?? null);
  const capabilities = useMemo(() => getMorningAssignmentCapabilities(role), [role]);
  const settingsCapabilities = useMemo(() => getDispatchSettingsCapabilities(role), [role]);

  const [activeTab, setActiveTab] = useState<"board" | "settings">("board");
  const [runSuccessMessage, setRunSuccessMessage] = useState<string | null>(null);
  const [settingsSuccessMessage, setSettingsSuccessMessage] = useState<string | null>(null);
  const [assignTarget, setAssignTarget] = useState<TicketRow | null>(null);
  const [rowActionPendingId, setRowActionPendingId] = useState<string | null>(null);
  const [rowActionError, setRowActionError] = useState<string | null>(null);

  const batchesQuery = useAssignmentBatches({
    type: AssignmentBatchType.MORNING,
    limit: 1,
  });
  const latestBatchId = batchesQuery.data?.items?.[0]?.id;

  const batchDetailQuery = useAssignmentBatch(latestBatchId, {
    enabled: Boolean(latestBatchId),
  });

  const settingsQuery = useMorningBatchSettings({
    enabled: settingsCapabilities.view && activeTab === "settings",
  });

  const { technicians: rawTechnicians } = useTechniciansLookup(undefined, {
    enabled: capabilities.view,
  });
  const technicians = useMemo(
    () => rawTechnicians.map(lookupToTechnicianRow),
    [rawTechnicians]
  );

  const runBatchMutation = useRunMorningBatch();
  const confirmBatchMutation = useConfirmAssignmentBatch();
  const decideSuggestionMutation = useDecideAssignmentSuggestion();
  const updateSettingsMutation = useUpdateMorningBatchSettings();
  const assignTicketMutation = useAssignTicket();

  const activeBatch = batchDetailQuery.data ?? batchesQuery.data?.items?.[0] ?? null;

  const boardRemote: Remote<MorningAssignmentBatch> = batchesQuery.isLoading
    ? { kind: "loading" }
    : batchesQuery.isError
      ? {
          kind: "error",
          message: extractErrorMessage(batchesQuery.error, "تعذر تحميل دفعة التوزيع الصباحي."),
          retry: () => void batchesQuery.refetch(),
        }
      : batchDetailQuery.isLoading
        ? { kind: "loading" }
        : batchDetailQuery.isError
          ? {
              kind: "error",
              message: extractErrorMessage(batchDetailQuery.error, "تعذر تحميل تفاصيل الدفعة."),
              retry: () => void batchDetailQuery.refetch(),
            }
          : activeBatch
            ? { kind: "ready", value: activeBatch }
            : { kind: "empty" };

  const settingsRemote: Remote<MorningBatchSettingsDto> = settingsQuery.isLoading
    ? { kind: "loading" }
    : settingsQuery.isError
      ? {
          kind: "error",
          message: extractErrorMessage(settingsQuery.error, "تعذر تحميل إعدادات الجدولة."),
          retry: () => void settingsQuery.refetch(),
        }
      : settingsQuery.data
        ? { kind: "ready", value: settingsQuery.data }
        : { kind: "empty" };

  const handleRunMorningBatch = async () => {
    setRunSuccessMessage(null);
    await runBatchMutation.mutateAsync();
    setRunSuccessMessage("تم تشغيل دفعة التوزيع الصباحي بنجاح (بانتظار المراجعة والتأكيد اليدوي).");
  };

  const handleConfirmBatch = async (batchId: string) => {
    const proposed = (activeBatch?.suggestions ?? []).filter((s) => s.status === "PROPOSED");
    if (proposed.length === 0) return;
    await confirmBatchMutation.mutateAsync({
      id: batchId,
      dto: {
        decisions: proposed.map((s) => ({
          suggestionId: s.id,
          decision: "CONFIRMED",
        })),
      },
    });
  };

  const handleConfirmSuggestion = async (suggestionId: string) => {
    setRowActionPendingId(suggestionId);
    setRowActionError(null);
    try {
      await decideSuggestionMutation.mutateAsync({
        id: suggestionId,
        dto: { decision: "CONFIRMED" },
      });
    } catch (err) {
      setRowActionError(extractErrorMessage(err, "تعذر تأكيد المقترح."));
      throw err;
    } finally {
      setRowActionPendingId(null);
    }
  };

  const handleOverrideSuggestion = async (input: OverrideSuggestionInput) => {
    setRowActionPendingId(input.suggestionId);
    setRowActionError(null);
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
      setRowActionError(extractErrorMessage(err, "تعذر تعديل المقترح."));
      throw err;
    } finally {
      setRowActionPendingId(null);
    }
  };

  const handleRejectSuggestion = async (suggestionId: string) => {
    setRowActionPendingId(suggestionId);
    setRowActionError(null);
    try {
      await decideSuggestionMutation.mutateAsync({
        id: suggestionId,
        dto: { decision: "REJECTED" },
      });
    } catch (err) {
      setRowActionError(extractErrorMessage(err, "تعذر رفض المقترح."));
      throw err;
    } finally {
      setRowActionPendingId(null);
    }
  };

  const handleSaveSettings = async (input: UpdateMorningBatchSettingsDto) => {
    setSettingsSuccessMessage(null);
    await updateSettingsMutation.mutateAsync(input);
    setSettingsSuccessMessage("تم حفظ إعدادات الجدولة بنجاح.");
  };

  const handleManualAssignSubmit = async (dto: AssignTicketDto) => {
    if (!assignTarget) return;
    await assignTicketMutation.mutateAsync({ id: assignTarget.id, dto });
    setAssignTarget(null);
  };

  return (
    <div className="space-y-6" dir="rtl" data-testid="morning-assignment-page">
      <PageHeader
        title="مراجعة التوزيع الصباحي"
        description="تشغيل ومراجعة مقترحات التوزيع الصباحي، لقطة العدالة، التذاكر غير الموزعة، وإعدادات الجدولة."
        action={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("board")}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === "board"
                  ? "bg-teal-600 text-white"
                  : "border border-border bg-card text-foreground"
              }`}
              data-testid="ma-tab-board"
            >
              لوحة المراجعة
            </button>
            {settingsCapabilities.view && (
              <button
                type="button"
                onClick={() => setActiveTab("settings")}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === "settings"
                    ? "bg-teal-600 text-white"
                    : "border border-border bg-card text-foreground"
                }`}
                data-testid="ma-tab-settings"
              >
                إعدادات الجدولة
              </button>
            )}
          </div>
        }
      />

      {activeTab === "board" ? (
        <MorningAssignmentBoard
          data={boardRemote}
          technicians={technicians}
          capabilities={capabilities}
          runPending={runBatchMutation.isPending}
          runError={
            runBatchMutation.isError
              ? extractErrorMessage(runBatchMutation.error, "تعذر تشغيل الدفعة.")
              : null
          }
          runSuccessMessage={runSuccessMessage}
          confirmPending={confirmBatchMutation.isPending}
          confirmError={
            confirmBatchMutation.isError
              ? extractErrorMessage(confirmBatchMutation.error, "تعذر تأكيد الدفعة.")
              : null
          }
          rowActionPendingId={rowActionPendingId}
          rowActionError={rowActionError}
          canManualAssignUnplaced={capabilities.confirmBatch}
          onRunMorningBatch={handleRunMorningBatch}
          onConfirmBatch={handleConfirmBatch}
          onConfirmSuggestion={handleConfirmSuggestion}
          onOverrideSuggestion={handleOverrideSuggestion}
          onRejectSuggestion={handleRejectSuggestion}
          onManualAssignUnplaced={(_ticketId, ticket) => {
            if (ticket) setAssignTarget(ticket);
          }}
        />
      ) : (
        <MorningBatchSettingsPanel
          data={settingsRemote}
          capabilities={settingsCapabilities}
          saveAction={{
            pending: updateSettingsMutation.isPending,
            error: updateSettingsMutation.isError
              ? extractErrorMessage(updateSettingsMutation.error, "تعذر حفظ الإعدادات.")
              : null,
          }}
          saveSuccessMessage={settingsSuccessMessage}
          onSave={handleSaveSettings}
        />
      )}

      <TicketAssignDialog
        key={`unplaced-assign-${assignTarget?.id ?? "none"}`}
        isOpen={Boolean(assignTarget)}
        ticket={assignTarget}
        technicians={technicians}
        onClose={() => setAssignTarget(null)}
        onConfirm={handleManualAssignSubmit}
      />
    </div>
  );
}

export default function MorningAssignmentPage() {
  return (
    <RoleGuard permission="assignments.review">
      <MorningAssignmentContent />
    </RoleGuard>
  );
}
