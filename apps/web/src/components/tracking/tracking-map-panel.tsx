"use client";

import dynamic from "next/dynamic";
import { Clock, ExternalLink, MapPin, MapPinOff, Navigation } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { formatTicketDate } from "@/components/tickets/ticket-badges";
import type { LiveTechnicianLocationViewModel, Remote } from "@/phase3-proposal/contracts";
import { hasValidCoordinates } from "./leaflet-constants";
import {
  TrackingAttendanceBadge,
  TrackingConnectionBadge,
  TrackingLocationUnavailableBadge,
} from "./tracking-status-badge";

const DynamicLeafletLiveMapCanvas = dynamic(
  () => import("./leaflet-live-map-canvas").then((mod) => mod.LeafletLiveMapCanvas),
  {
    ssr: false,
    loading: () => <LoadingState label="جارٍ تحميل خريطة OpenStreetMap..." />,
  }
);

export interface TrackingMapPanelProps {
  markers: Remote<readonly LiveTechnicianLocationViewModel[]>;
  selectedTechnicianId: string | null;
  canViewTicket?: boolean;
  onSelectTechnician: (technicianId: string) => void;
  onSelectTicket?: (ticketId: string, ticketNumber: string) => void;
}

export function TrackingMapPanel({
  markers,
  selectedTechnicianId,
  canViewTicket = false,
  onSelectTechnician,
  onSelectTicket,
}: TrackingMapPanelProps) {
  if (markers.kind === "loading") {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 shadow-xs">
        <LoadingState label="جارٍ تهيئة خريطة التتبع المباشر (Leaflet / OpenStreetMap)..." />
      </div>
    );
  }

  if (markers.kind === "error") {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 shadow-xs">
        <ErrorState message={markers.message} onRetry={markers.retry} />
      </div>
    );
  }

  if (markers.kind === "empty") {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 shadow-xs">
        <EmptyState
          title="لا توجد مواقع فنيين للعرض"
          description="ستظهر العلامات على خريطة OpenStreetMap عند توفر بيانات مواقع للفنيين."
        />
      </div>
    );
  }

  const allMarkers = markers.value;
  const locatedMarkers = allMarkers.filter((m) => hasValidCoordinates(m.lat, m.lng));
  const selectedMarker = allMarkers.find((m) => m.technicianId === selectedTechnicianId) ?? null;
  const selectedHasCoords = selectedMarker
    ? hasValidCoordinates(selectedMarker.lat, selectedMarker.lng)
    : false;

  return (
    <div
      dir="rtl"
      className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs"
      data-testid="tracking-map-panel"
    >
      {/* Map Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-4 py-3 text-xs">
        <div className="flex items-center gap-2 font-semibold text-foreground">
          <Navigation className="size-4 text-teal-600" aria-hidden="true" />
          <span>خريطة التتبع الميداني (Leaflet.js + OpenStreetMap)</span>
        </div>
        <span className="text-[11px] text-muted-foreground" data-testid="tracking-located-count">
          فنيون بإحداثيات متاحة: {locatedMarkers.length} / {allMarkers.length}
        </span>
      </div>

      {/* Empty-filter notice (keeps map mounted to preserve zoom, pan, and tiles) */}
      {allMarkers.length === 0 && (
        <div
          role="status"
          className="border-b border-amber-200 bg-amber-50/80 px-4 py-2 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200"
          data-testid="tracking-empty-filter-notice"
        >
          لا توجد نتائج مطابقة لمعايير البحث أو التصفية الحالية. تم الإبقاء على نطاق عرض الخريطة
          الحالي — عدّل أو امسح التصفية لاستعادة العلامات.
        </div>
      )}

      {/* Real Client-Only Leaflet Map Canvas */}
      <div className="relative min-h-[400px] w-full">
        <DynamicLeafletLiveMapCanvas
          markers={allMarkers}
          selectedTechnicianId={selectedTechnicianId}
          onSelectTechnician={onSelectTechnician}
        />
      </div>

      {/* Legend & Attribution Note */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/20 px-4 py-2 text-[11px] text-muted-foreground">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-emerald-600" aria-hidden="true" />
            متصل الآن
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-slate-500" aria-hidden="true" />
            غير متصل
          </span>
        </div>
        <span dir="ltr">© OpenStreetMap contributors</span>
      </div>

      {/* Selected Technician Details Card */}
      {selectedMarker && (
        <div className="border-t bg-card p-4 space-y-2.5" data-testid="tracking-selected-overlay">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-foreground">{selectedMarker.name}</span>
              <TrackingConnectionBadge isOnline={selectedMarker.isOnline} />
              <TrackingAttendanceBadge isCheckedIn={selectedMarker.isCheckedIn} />
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
              <Clock className="size-3" aria-hidden="true" />
              {selectedMarker.lastUpdatedAt
                ? formatTicketDate(selectedMarker.lastUpdatedAt)
                : "لم يُسجّل تحديث"}
            </span>
          </div>

          {selectedHasCoords ? (
            <p
              className="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground"
              dir="ltr"
            >
              <MapPin className="size-3.5 text-teal-600" aria-hidden="true" />
              <span>
                {(selectedMarker.lat as number).toFixed(5)},{" "}
                {(selectedMarker.lng as number).toFixed(5)}
              </span>
            </p>
          ) : (
            <div
              className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200"
              data-testid="tracking-unavailable-notice"
            >
              <MapPinOff className="size-4 shrink-0 text-amber-600" aria-hidden="true" />
              <div className="flex flex-wrap items-center gap-2">
                <TrackingLocationUnavailableBadge />
                <span>الموقع غير متاح حالياً — لم يرسل الفني إحداثيات GPS صالحة.</span>
              </div>
            </div>
          )}

          <div className="text-xs">
            {selectedMarker.activeTicketId && selectedMarker.activeTicketNumber ? (
              canViewTicket && onSelectTicket ? (
                <button
                  type="button"
                  onClick={() =>
                    onSelectTicket(
                      selectedMarker.activeTicketId!,
                      selectedMarker.activeTicketNumber!
                    )
                  }
                  className="inline-flex items-center gap-1.5 font-semibold text-teal-700 hover:underline dark:text-teal-400"
                  data-testid="tracking-selected-ticket-link"
                >
                  <span>التذكرة النشطة:</span>
                  <span dir="ltr" className="font-mono">
                    {selectedMarker.activeTicketNumber}
                  </span>
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                </button>
              ) : (
                <span className="font-medium text-indigo-700 dark:text-indigo-300">
                  التذكرة النشطة:{" "}
                  <span dir="ltr" className="font-mono">
                    {selectedMarker.activeTicketNumber}
                  </span>
                </span>
              )
            ) : (
              <span className="text-muted-foreground" data-testid="tracking-selected-no-ticket">
                لا توجد تذكرة نشطة مسندة حالياً.
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
