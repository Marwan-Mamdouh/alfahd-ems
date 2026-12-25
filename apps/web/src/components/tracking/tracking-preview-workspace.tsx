"use client";

import { useMemo, useState } from "react";
import { Info } from "lucide-react";
import { Role } from "@alfahd/types";
import { PageHeader } from "@/components/shared/page-header/page-header";
import { ForbiddenState } from "@/components/shared/states";
import type {
  LiveTechnicianLocationViewModel,
  Remote,
  TrackingFilter,
} from "@/phase3-proposal/contracts";
import { PREVIEW_TRACKING_MARKERS } from "@/phase3-proposal/fixtures";
import { getProposedTrackingCapabilities } from "@/phase3-proposal/permissions-proposal";
import { TrackingMapPanel } from "./tracking-map-panel";
import { TrackingTechnicianList } from "./tracking-technician-list";

export function TrackingPreviewWorkspace() {
  const [filter, setFilter] = useState<TrackingFilter>({
    connection: "ALL",
    checkedIn: "ALL",
  });
  const [previewRole, setPreviewRole] = useState<Role>(Role.CS);
  const [selectedTechnicianId, setSelectedTechnicianId] = useState<string | null>(
    PREVIEW_TRACKING_MARKERS[0]?.technicianId ?? null
  );
  const [selectedTicketNotice, setSelectedTicketNotice] = useState<string | null>(null);
  const [mode, setMode] = useState<"ready" | "loading" | "empty" | "error">("ready");

  const capabilities = useMemo(() => getProposedTrackingCapabilities(previewRole), [previewRole]);

  const filteredMarkers = useMemo(() => {
    const q = filter.search?.trim().toLowerCase();
    return PREVIEW_TRACKING_MARKERS.filter((m) => {
      if (filter.connection === "ONLINE" && !m.isOnline) return false;
      if (filter.connection === "OFFLINE" && m.isOnline) return false;
      if (filter.checkedIn === "CHECKED_IN" && !m.isCheckedIn) return false;
      if (filter.checkedIn === "NOT_CHECKED_IN" && m.isCheckedIn) return false;
      if (q) {
        const hitName = m.name.toLowerCase().includes(q);
        const hitTicket = m.activeTicketNumber?.toLowerCase().includes(q) ?? false;
        if (!hitName && !hitTicket) return false;
      }
      return true;
    });
  }, [filter]);

  const remoteData: Remote<readonly LiveTechnicianLocationViewModel[]> =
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
            <strong>معاينة المرحلة الثالثة (M3c Live Tracking — Leaflet + OSM):</strong> تعمل
            ببيانات
            <code>LiveTechnicianLocationDto</code> تجريبية ثابتة فقط دون ربط Socket.io{" "}
            <code>/tracking</code> أو <code>GET /tracking/live</code> حتى الآن.
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="tracking-preview-role" className="font-semibold">
            الدور:
          </label>
          <select
            id="tracking-preview-role"
            value={previewRole}
            onChange={(e) => setPreviewRole(e.target.value as Role)}
            className="h-8 rounded-lg border border-amber-300 bg-background px-2 text-xs"
          >
            <option value={Role.ADMIN}>مدير النظام (ADMIN)</option>
            <option value={Role.CS}>خدمة العملاء (CS)</option>
            <option value={Role.TECHNICIAN}>فني (TECHNICIAN)</option>
          </select>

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
        description="عرض مواقع الفنيين عبر Leaflet.js و OpenStreetMap وحالات الاتصال والحضور وفق عقد ping-schema."
      />

      {!capabilities.view ? (
        <ForbiddenState
          title="غير مصرح بالوصول إلى خريطة التتبع المباشر"
          description="عرض خريطة مواقع الفنيين متاح فقط لأدوار ADMIN و CS."
        />
      ) : (
        <>
          {selectedTicketNotice && (
            <div
              role="status"
              className="rounded-xl border border-teal-200 bg-teal-50/70 p-3 text-xs text-teal-900 dark:border-teal-900 dark:bg-teal-950/30 dark:text-teal-200"
            >
              {selectedTicketNotice}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <TrackingTechnicianList
                data={remoteData}
                filter={filter}
                selectedTechnicianId={selectedTechnicianId}
                canViewTicket={capabilities.viewActiveTicket}
                onFilterChange={setFilter}
                onSelectTechnician={setSelectedTechnicianId}
                onSelectTicket={(_id, ticketNumber) =>
                  setSelectedTicketNotice(`انتقال معاينة إلى التذكرة ${ticketNumber}`)
                }
              />
            </div>
            <div className="lg:col-span-8">
              <TrackingMapPanel
                markers={remoteData}
                selectedTechnicianId={selectedTechnicianId}
                canViewTicket={capabilities.viewActiveTicket}
                onSelectTechnician={setSelectedTechnicianId}
                onSelectTicket={(_id, ticketNumber) =>
                  setSelectedTicketNotice(`انتقال معاينة إلى التذكرة ${ticketNumber}`)
                }
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
