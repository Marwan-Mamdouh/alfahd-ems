"use client";

import { useMemo, useState } from "react";
import { Role } from "@alfahd/types";
import { CustomerForm } from "@/components/customers";
import { PageHeader } from "@/components/shared/page-header/page-header";
import { TicketAssignDialog } from "@/components/tickets";
import type {
  AssignTicketDto,
  CustomerStubFormValues,
  CustomerStubRow,
  MorningAssignmentBatch,
  MorningBatchSettings,
  OverrideSuggestionInput,
  Remote,
  TicketRow,
  UpdateMorningBatchSettingsInput,
} from "@/phase3-proposal/contracts";
import {
  PREVIEW_CUSTOMERS,
  PREVIEW_MORNING_BATCH,
  PREVIEW_MORNING_SETTINGS,
  PREVIEW_TECHNICIANS,
} from "@/phase3-proposal/fixtures";
import {
  getProposedDispatchSettingsCapabilities,
  getProposedMorningAssignmentCapabilities,
} from "@/phase3-proposal/permissions-proposal";
import { MorningAssignmentBoard } from "./morning-assignment-board";
import { MorningBatchSettingsPanel } from "./morning-batch-settings-panel";

export function MorningAssignmentPreviewWorkspace() {
  const [batch, setBatch] = useState<MorningAssignmentBatch>(PREVIEW_MORNING_BATCH);
  const [settings, setSettings] = useState<MorningBatchSettings>(PREVIEW_MORNING_SETTINGS);
  const [previewRole, setPreviewRole] = useState<Role>(Role.ADMIN);
  const [mode, setMode] = useState<"ready" | "loading" | "empty" | "error">("ready");
  const [activeTab, setActiveTab] = useState<"board" | "settings">("board");
  const [runSuccessMessage, setRunSuccessMessage] = useState<string | null>(null);
  const [settingsSuccessMessage, setSettingsSuccessMessage] = useState<string | null>(null);
  const [assignTarget, setAssignTarget] = useState<TicketRow | null>(null);
  const [editCustomerTarget, setEditCustomerTarget] = useState<CustomerStubRow | null>(null);

  const capabilities = useMemo(
    () => getProposedMorningAssignmentCapabilities(previewRole),
    [previewRole]
  );
  const settingsCapabilities = useMemo(
    () => getProposedDispatchSettingsCapabilities(previewRole),
    [previewRole]
  );

  const remoteData: Remote<MorningAssignmentBatch> =
    mode === "loading"
      ? { kind: "loading" }
      : mode === "empty"
        ? { kind: "empty" }
        : mode === "error"
          ? {
              kind: "error",
              message: "تعذر تحميل دفعة التوزيع الصباحي (معاينة خطأ).",
              retry: () => setMode("ready"),
            }
          : { kind: "ready", value: batch };

  const handleRunMorningBatch = async () => {
    const now = new Date().toISOString();
    setBatch({
      ...PREVIEW_MORNING_BATCH,
      id: `batch-${Date.now()}`,
      status: "DRAFT",
      createdAt: now,
      updatedAt: now,
    });
    setMode("ready");
    setRunSuccessMessage("تم تشغيل دفعة المعاينة بنجاح (بانتظار المراجعة والتأكيد اليدوي).");
  };

  const handleConfirmBatch = async () => {
    const now = new Date().toISOString();
    setBatch((prev) => ({
      ...prev,
      status: "COMPLETED",
      updatedAt: now,
      suggestions: (prev.suggestions ?? []).map((s) =>
        s.status === "PROPOSED"
          ? {
              ...s,
              status: "CONFIRMED",
              confirmedTechnicianId: s.suggestedTechnicianId,
              confirmedTechnicianName: s.suggestedTechnicianName ?? null,
              decidedAt: now,
            }
          : s
      ),
    }));
  };

  const handleConfirmSuggestion = async (suggestionId: string) => {
    const now = new Date().toISOString();
    setBatch((prev) => {
      const nextSuggestions = (prev.suggestions ?? []).map((s) =>
        s.id === suggestionId
          ? {
              ...s,
              status: "CONFIRMED" as const,
              confirmedTechnicianId: s.suggestedTechnicianId,
              confirmedTechnicianName: s.suggestedTechnicianName ?? null,
              decidedAt: now,
            }
          : s
      );
      const allResolved = nextSuggestions.every((s) => s.status !== "PROPOSED");
      return {
        ...prev,
        status: allResolved ? "COMPLETED" : "PARTIAL",
        updatedAt: now,
        suggestions: nextSuggestions,
      };
    });
  };

  const handleOverride = async (input: OverrideSuggestionInput) => {
    const tech = PREVIEW_TECHNICIANS.find((t) => t.id === input.overrideTechnicianId);
    if (!tech) return;
    const now = new Date().toISOString();

    setBatch((prev) => {
      const nextSuggestions = (prev.suggestions ?? []).map((s) =>
        s.id === input.suggestionId
          ? {
              ...s,
              status: "CONFIRMED" as const,
              confirmedTechnicianId: tech.id,
              confirmedTechnicianName: tech.name,
              overrideReason: input.overrideReason,
              decidedAt: now,
            }
          : s
      );
      const allResolved = nextSuggestions.every((s) => s.status !== "PROPOSED");
      return {
        ...prev,
        status: allResolved ? "COMPLETED" : "PARTIAL",
        updatedAt: now,
        suggestions: nextSuggestions,
      };
    });
  };

  const handleReject = async (suggestionId: string) => {
    const now = new Date().toISOString();
    setBatch((prev) => {
      const nextSuggestions = (prev.suggestions ?? []).map((s) =>
        s.id === suggestionId
          ? {
              ...s,
              status: "REJECTED" as const,
              decidedAt: now,
            }
          : s
      );
      const allResolved = nextSuggestions.every((s) => s.status !== "PROPOSED");
      return {
        ...prev,
        status: allResolved ? "COMPLETED" : "PARTIAL",
        updatedAt: now,
        suggestions: nextSuggestions,
      };
    });
  };

  const handleSaveSettings = async (input: UpdateMorningBatchSettingsInput) => {
    setSettings({
      enabled: input.enabled,
      cronTime: input.cronTime,
      weekdays: input.weekdays,
      dailyCap: input.dailyCap,
      loadPenaltyKm: input.loadPenaltyKm,
    });
    setSettingsSuccessMessage("تم حفظ إعدادات الجدولة في المعاينة المحلية بنجاح.");
  };

  const handleManualAssignSubmit = async (_input: AssignTicketDto) => {
    if (!assignTarget) return;
    setBatch((prev) => ({
      ...prev,
      unplacedTicketIds: prev.unplacedTicketIds.filter((id) => id !== assignTarget.id),
      unplacedTickets: (prev.unplacedTickets ?? []).filter((t) => t.id !== assignTarget.id),
    }));
    setAssignTarget(null);
  };

  const handleCustomerGpsSubmit = async (values: CustomerStubFormValues) => {
    if (!editCustomerTarget) return;
    setBatch((prev) => ({
      ...prev,
      unplacedTickets: (prev.unplacedTickets ?? []).map((t) =>
        t.customerId === editCustomerTarget.id && t.customer
          ? {
              ...t,
              customer: {
                ...t.customer,
                gpsLat: values.gpsLat ?? null,
                gpsLng: values.gpsLng ?? null,
              },
            }
          : t
      ),
    }));
    setEditCustomerTarget(null);
  };

  return (
    <div className="space-y-6" dir="rtl" data-testid="morning-assignment-preview-workspace">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
        <span>
          <strong>معاينة المرحلة الثالثة (M3b Morning Assignment — بيانات تجريبية معزولة):</strong>{" "}
          مكونات عرض ومراجعة فقط دون خوارزميات توزيع محلية.
        </span>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="ma-preview-role" className="font-semibold">
            الدور:
          </label>
          <select
            id="ma-preview-role"
            value={previewRole}
            onChange={(e) => setPreviewRole(e.target.value as Role)}
            className="h-8 rounded-lg border border-amber-300 bg-background px-2 text-xs"
          >
            <option value={Role.ADMIN}>مدير النظام (ADMIN)</option>
            <option value={Role.CS}>خدمة العملاء (CS)</option>
            <option value={Role.TECHNICIAN}>فني (TECHNICIAN)</option>
          </select>

          <label htmlFor="ma-preview-mode" className="font-semibold">
            الحالة:
          </label>
          <select
            id="ma-preview-mode"
            value={mode}
            onChange={(e) => setMode(e.target.value as typeof mode)}
            className="h-8 rounded-lg border border-amber-300 bg-background px-2 text-xs"
          >
            <option value="ready">جاهز</option>
            <option value="loading">جارٍ التحميل</option>
            <option value="empty">فارغ</option>
            <option value="error">خطأ</option>
          </select>
        </div>
      </div>

      <PageHeader
        title="مراجعة التوزيع الصباحي (معاينة M3b)"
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
              إعدادات الجدولة (ADMIN)
            </button>
          </div>
        }
      />

      {activeTab === "board" ? (
        <MorningAssignmentBoard
          data={remoteData}
          technicians={PREVIEW_TECHNICIANS}
          capabilities={capabilities}
          runSuccessMessage={runSuccessMessage}
          canManualAssignUnplaced={capabilities.confirmBatch}
          canEditCustomerGps={capabilities.confirmBatch}
          onRunMorningBatch={handleRunMorningBatch}
          onConfirmBatch={handleConfirmBatch}
          onConfirmSuggestion={handleConfirmSuggestion}
          onOverrideSuggestion={handleOverride}
          onRejectSuggestion={handleReject}
          onManualAssignUnplaced={(_ticketId, ticket) => {
            if (ticket) setAssignTarget(ticket);
          }}
          onEditCustomerGps={(customerId) => {
            const cust = PREVIEW_CUSTOMERS.find((c) => c.id === customerId) ?? null;
            setEditCustomerTarget(cust);
          }}
        />
      ) : (
        <MorningBatchSettingsPanel
          data={{ kind: "ready", value: settings }}
          capabilities={settingsCapabilities}
          saveSuccessMessage={settingsSuccessMessage}
          onSave={handleSaveSettings}
        />
      )}

      <TicketAssignDialog
        key={`unplaced-assign-${assignTarget?.id ?? "none"}`}
        isOpen={Boolean(assignTarget)}
        ticket={assignTarget}
        technicians={PREVIEW_TECHNICIANS}
        onClose={() => setAssignTarget(null)}
        onConfirm={handleManualAssignSubmit}
      />

      <CustomerForm
        key={`unplaced-cust-${editCustomerTarget?.id ?? "none"}`}
        isOpen={Boolean(editCustomerTarget)}
        mode="edit"
        initialValues={
          editCustomerTarget
            ? {
                name: editCustomerTarget.name,
                phone: editCustomerTarget.phone,
                address: editCustomerTarget.address,
                gpsLat: editCustomerTarget.gpsLat,
                gpsLng: editCustomerTarget.gpsLng,
                status: editCustomerTarget.status,
              }
            : undefined
        }
        onClose={() => setEditCustomerTarget(null)}
        onSubmit={handleCustomerGpsSubmit}
      />
    </div>
  );
}
