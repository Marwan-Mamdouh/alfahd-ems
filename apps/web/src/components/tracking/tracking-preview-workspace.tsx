"use client";

import { useMemo, useState } from "react";
import { Info } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header/page-header";
import type { LiveTechnicianMarker, Remote, TrackingFilter } from "@/phase3-proposal/contracts";
import { PREVIEW_TRACKING_MARKERS } from "@/phase3-proposal/fixtures";
import { TrackingMapPanel } from "./tracking-map-panel";
import { TrackingTechnicianList } from "./tracking-technician-list";

export function TrackingPreviewWorkspace() {
  const [filter, setFilter] = useState<TrackingFilter>({ availability: "ALL" });
  const [selectedTechnicianId, setSelectedTechnicianId] = useState<string | null>(
    PREVIEW_TRACKING_MARKERS[0]?.technicianId ?? null
  );
  const [mode, setMode] = useState<"ready" | "loading" | "empty" | "error">("ready");

  const filteredMarkers = useMemo(() => {
    const q = filter.search?.trim().toLowerCase();
    return PREVIEW_TRACKING_MARKERS.filter((m) => {
      if (filter.availability && filter.availability !== "ALL") {
        if (m.availability !== filter.availability) return false;
      }
      if (q && !m.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [filter]);

  const remoteData: Remote<readonly LiveTechnicianMarker[]> =
    mode === "loading"
      ? { kind: "loading" }
      : mode === "empty"
        ? { kind: "empty" }
        : mode === "error"
          ? {
              kind: "error",
              message: "تعذر تحميل مواقع الفنيين (معاينة حالة الخطأ).",
              retry: () => setMode("ready"),
            }
          : { kind: "ready", value: filteredMarkers };

  return (
    <div className="space-y-6" dir="rtl" data-testid="tracking-preview-workspace">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
        <div className="flex items-start gap-2">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            <strong>معاينة المرحلة الثالثة (M3c Live Tracking — هيكل معزول):</strong> تعمل ببيانات
            تجريبية ثابتة فقط؛ لم يتم تفعيل WebSocket أو Socket.io أو جلب بيانات خريطة حية بانتظار
            تجميد عقد <code>ping-schema</code>.
          </span>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="tracking-preview-mode" className="font-semibold">
            الحالة:
          </label>
          <select
            id="tracking-preview-mode"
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
        title="التتبع المباشر للفنيين (معاينة M3c)"
        description="عرض مواقع الفنيين المسجلين حضورهم عبر Leaflet.js و OpenStreetMap وحالات التوفر."
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <TrackingTechnicianList
            data={remoteData}
            filter={filter}
            selectedTechnicianId={selectedTechnicianId}
            onFilterChange={setFilter}
            onSelectTechnician={setSelectedTechnicianId}
          />
        </div>
        <div className="lg:col-span-8">
          <TrackingMapPanel
            markers={remoteData}
            selectedTechnicianId={selectedTechnicianId}
            onSelectTechnician={setSelectedTechnicianId}
          />
        </div>
      </div>
    </div>
  );
}
