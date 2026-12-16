"use client";

import { Clock, MapPin, MapPinOff, Navigation } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { formatTicketDate } from "@/components/tickets/ticket-badges";
import type { LiveTechnicianMarker, Remote } from "@/phase3-proposal/contracts";
import { TrackingStatusBadge } from "./tracking-status-badge";

export interface TrackingMapPanelProps {
  markers: Remote<readonly LiveTechnicianMarker[]>;
  selectedTechnicianId: string | null;
  onSelectTechnician: (technicianId: string) => void;
}

/**
 * Leaflet.js + OpenStreetMap architecture-ready tracking container.
 * Uses isolated fixture markers and deterministic coordinate projection without
 * introducing unauthorized WebSocket, polling, or third-party tile dependencies
 * prior to M3c `ping-schema` contract freeze.
 */
export function TrackingMapPanel({
  markers,
  selectedTechnicianId,
  onSelectTechnician,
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

  if (markers.kind === "empty" || markers.value.length === 0) {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 shadow-xs">
        <EmptyState
          title="لا توجد مواقع فنيين للعرض"
          description="ستظهر العلامات على خريطة OpenStreetMap عند توفر فنيين مسجلي حضور."
        />
      </div>
    );
  }

  const allMarkers = markers.value;
  const locatedMarkers = allMarkers.filter(
    (m) => m.lat !== null && m.lng !== null && m.availability !== "LOCATION_UNAVAILABLE"
  );
  const selectedMarker = allMarkers.find((m) => m.technicianId === selectedTechnicianId) ?? null;

  // Deterministic bounding box normalization for isolated preview markers
  const lats = locatedMarkers.map((m) => m.lat as number);
  const lngs = locatedMarkers.map((m) => m.lng as number);
  const minLat = lats.length ? Math.min(...lats) - 0.02 : 29.9;
  const maxLat = lats.length ? Math.max(...lats) + 0.02 : 30.1;
  const minLng = lngs.length ? Math.min(...lngs) - 0.02 : 31.1;
  const maxLng = lngs.length ? Math.max(...lngs) + 0.02 : 31.4;

  const projectMarker = (lat: number, lng: number) => {
    const xPct = ((lng - minLng) / Math.max(0.001, maxLng - minLng)) * 76 + 12;
    const yPct = (1 - (lat - minLat) / Math.max(0.001, maxLat - minLat)) * 70 + 15;
    return { xPct, yPct };
  };

  return (
    <div
      className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs"
      data-testid="tracking-map-panel"
    >
      {/* Map Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-4 py-3 text-xs">
        <div className="flex items-center gap-2 font-semibold text-foreground">
          <Navigation className="size-4 text-teal-600" aria-hidden="true" />
          <span>نطاق خريطة التتبع الميداني (Leaflet.js + OpenStreetMap)</span>
        </div>
        <span className="text-[11px] text-muted-foreground">
          العلامات النشطة بالإحداثيات: {locatedMarkers.length} / {allMarkers.length}
        </span>
      </div>

      {/* Map Viewport (Leaflet Container Slot) */}
      <div
        role="region"
        aria-label="خريطة مواقع الفنيين"
        data-map-engine="leaflet-osm-slot"
        className="relative h-[380px] w-full overflow-hidden bg-gradient-to-br from-teal-50 via-slate-50 to-sky-50 dark:from-slate-900 dark:via-slate-950 dark:to-teal-950/30"
      >
        {/* Subtle OSM-style coordinate grid */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(15, 118, 110, 0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(15, 118, 110, 0.14) 1px, transparent 1px)",
            backgroundSize: "44px 44px",
          }}
        />

        {/* Location Markers */}
        {locatedMarkers.map((marker) => {
          const { xPct, yPct } = projectMarker(marker.lat as number, marker.lng as number);
          const isSelected = marker.technicianId === selectedTechnicianId;
          const isOnline = marker.availability === "ONLINE";

          return (
            <button
              key={marker.technicianId}
              type="button"
              onClick={() => onSelectTechnician(marker.technicianId)}
              style={{ left: `${xPct}%`, top: `${yPct}%` }}
              aria-label={`موقع الفني ${marker.name}`}
              aria-pressed={isSelected}
              className={`absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold shadow-md transition-transform ${
                isSelected
                  ? "z-20 scale-110 border-teal-700 bg-teal-600 text-white ring-4 ring-teal-500/25"
                  : isOnline
                    ? "z-10 border-emerald-500 bg-white text-slate-900 hover:scale-105"
                    : "z-10 border-slate-400 bg-white/90 text-slate-600 hover:scale-105"
              }`}
              data-testid={`tracking-marker-${marker.technicianId}`}
            >
              <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="max-w-[110px] truncate">{marker.name}</span>
            </button>
          );
        })}

        {/* Selected Technician Detail Overlay */}
        {selectedMarker && (
          <div
            className="absolute bottom-3 right-3 left-3 z-30 rounded-xl border border-border bg-background/95 p-3.5 shadow-lg backdrop-blur-xs sm:left-auto sm:w-80"
            data-testid="tracking-selected-overlay"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-foreground">{selectedMarker.name}</p>
                <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                  <Clock className="size-3" aria-hidden="true" />
                  <span>آخر تحديث: {formatTicketDate(selectedMarker.lastUpdatedAt)}</span>
                </p>
              </div>
              <TrackingStatusBadge availability={selectedMarker.availability} />
            </div>

            {selectedMarker.availability === "LOCATION_UNAVAILABLE" ||
            selectedMarker.lat === null ||
            selectedMarker.lng === null ? (
              <div
                className="mt-2.5 flex items-center gap-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
                data-testid="tracking-unavailable-notice"
              >
                <MapPinOff className="size-4 shrink-0" aria-hidden="true" />
                <span>إحداثيات الموقع غير متاحة لهذا الفني حالياً.</span>
              </div>
            ) : (
              <p className="mt-2 font-mono text-[11px] text-teal-700 dark:text-teal-400" dir="ltr">
                {selectedMarker.lat.toFixed(4)}, {selectedMarker.lng.toFixed(4)}
              </p>
            )}

            {selectedMarker.activeTicket && (
              <div className="mt-2 border-t pt-2 text-xs">
                <p className="font-semibold text-foreground">
                  تذكرة قيد التنفيذ:{" "}
                  <span dir="ltr" className="font-mono text-teal-700 dark:text-teal-400">
                    {selectedMarker.activeTicket.ticketNumber}
                  </span>
                </p>
                <p className="text-muted-foreground">{selectedMarker.activeTicket.customerName}</p>
              </div>
            )}
          </div>
        )}

        {/* OpenStreetMap Attribution Placeholder */}
        <div
          dir="ltr"
          className="absolute bottom-1.5 left-2 z-10 rounded bg-background/80 px-2 py-0.5 text-[10px] text-muted-foreground"
        >
          Map Target: Leaflet.js + © OpenStreetMap contributors
        </div>
      </div>
    </div>
  );
}
