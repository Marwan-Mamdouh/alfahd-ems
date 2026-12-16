"use client";

import { useMemo, useState } from "react";
import { Role } from "@alfahd/types";
import { PageHeader } from "@/components/shared/page-header/page-header";
import type { MorningAssignmentBatch, Remote } from "@/phase3-proposal/contracts";
import { PREVIEW_MORNING_BATCH, PREVIEW_TECHNICIANS } from "@/phase3-proposal/fixtures";
import { getProposedMorningAssignmentCapabilities } from "@/phase3-proposal/permissions-proposal";
import { MorningAssignmentBoard } from "./morning-assignment-board";

export function MorningAssignmentPreviewWorkspace() {
  const [batch, setBatch] = useState<MorningAssignmentBatch>(PREVIEW_MORNING_BATCH);
  const [mode, setMode] = useState<"ready" | "loading" | "empty" | "error">("ready");

  const capabilities = useMemo(() => getProposedMorningAssignmentCapabilities(Role.CS), []);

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

  const handleConfirmBatch = async () => {
    setBatch((prev) => ({
      ...prev,
      isConfirmed: true,
      confirmedAt: new Date().toISOString(),
      confirmedBy: { id: "cs-1", name: "سارة خالد (معاينة)" },
      suggestions: prev.suggestions.map((s) =>
        s.suggestionStatus === "UNPLACEABLE" ? s : { ...s, suggestionStatus: "CONFIRMED" }
      ),
    }));
  };

  const handleReassign = async (suggestionId: string, technicianId: string) => {
    const tech = PREVIEW_TECHNICIANS.find((t) => t.id === technicianId);
    if (!tech) return;

    setBatch((prev) => ({
      ...prev,
      suggestions: prev.suggestions.map((s) =>
        s.id === suggestionId
          ? {
              ...s,
              suggestedTechnician: { id: tech.id, name: tech.name },
              suggestionStatus: "MODIFIED",
            }
          : s
      ),
    }));
  };

  return (
    <div className="space-y-6" dir="rtl" data-testid="morning-assignment-preview-workspace">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
        <span>
          <strong>معاينة المرحلة الثالثة (M3b Morning Assignment — بيانات تجريبية معزولة):</strong>{" "}
          مكونات عرض ومراجعة فقط دون خوارزميات توزيع محلية.
        </span>

        <div className="flex items-center gap-2">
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
        description="استعراض مقترحات الخادم لتوزيع التذاكر على الفنيين وتأكيد إرسالها يدوياً."
      />

      <MorningAssignmentBoard
        data={remoteData}
        technicians={PREVIEW_TECHNICIANS}
        capabilities={capabilities}
        onConfirmBatch={handleConfirmBatch}
        onReassignSuggestion={handleReassign}
      />
    </div>
  );
}
