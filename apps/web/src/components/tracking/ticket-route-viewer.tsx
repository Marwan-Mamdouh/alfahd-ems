"use client";

import dynamic from "next/dynamic";
import { Clock, MapPin, Route, ShieldAlert } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { formatTicketDate } from "@/components/tickets/ticket-badges";
import type { Remote, TicketRoutePointDto } from "@/phase3-proposal/contracts";
import { filterValidRoutePoints } from "./leaflet-constants";

const DynamicLeafletRouteMapCanvas = dynamic(
  () => import("./leaflet-route-map-canvas").then((mod) => mod.LeafletRouteMapCanvas),
  {
    ssr: false,
    loading: () => <LoadingState label="جارٍ تحميل خريطة مسار التذكرة..." />,
  }
);

export interface TicketRouteViewerProps {
  ticketNumber: string;
  routeState: Remote<readonly TicketRoutePointDto[]>;
  canViewRoute?: boolean;
}

export function TicketRouteViewer({
  ticketNumber,
  routeState,
  canViewRoute = false,
}: TicketRouteViewerProps) {
  if (!canViewRoute) {
    return (
      <div
        role="alert"
        dir="rtl"
        className="flex items-start gap-2.5 rounded-2xl border border-destructive/25 bg-destructive/10 p-4 text-xs text-destructive"
        data-testid="ticket-route-forbidden"
      >
        <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-bold">غير مصرح بعرض مسار التتبع لهذه التذكرة</p>
          <p className="mt-0.5">سجل مسار GPS متاح حصرياً لمدير النظام وخدمة العملاء.</p>
        </div>
      </div>
    );
  }

  if (routeState.kind === "loading") {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 shadow-xs">
        <LoadingState label="جارٍ تحميل مسار GPS المسجل للتذكرة..." />
      </div>
    );
  }

  if (routeState.kind === "error") {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 shadow-xs">
        <ErrorState message={routeState.message} onRetry={routeState.retry} />
      </div>
    );
  }

  if (routeState.kind === "empty") {
    return (
      <div
        className="rounded-2xl border border-border bg-card p-6 shadow-xs"
        data-testid="ticket-route-empty"
      >
        <EmptyState
          title="لا يوجد مسار GPS مسجل"
          description="لم يتم تسجيل أي نقاط تتبع لهذه التذكرة حتى الآن."
        />
      </div>
    );
  }

  const validPoints = filterValidRoutePoints(routeState.value);
  if (validPoints.length === 0) {
    return (
      <div
        className="rounded-2xl border border-border bg-card p-6 shadow-xs"
        data-testid="ticket-route-empty"
      >
        <EmptyState
          title="لا توجد إحداثيات مسار صالحة"
          description="لا توجد نقاط GPS صالحة للعرض على الخريطة لهذه التذكرة."
        />
      </div>
    );
  }

  const firstPoint = validPoints[0];
  const lastPoint = validPoints[validPoints.length - 1];

  return (
    <div
      dir="rtl"
      className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs"
      data-testid="ticket-route-viewer"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-4 py-3 text-xs">
        <div className="flex items-center gap-2 font-bold text-foreground">
          <Route className="size-4 text-teal-600" aria-hidden="true" />
          <span>سجل المسار المسجل للتذكرة</span>
          <span dir="ltr" className="font-mono text-teal-700 dark:text-teal-400">
            {ticketNumber}
          </span>
        </div>
        <span className="text-[11px] text-muted-foreground" data-testid="ticket-route-points-count">
          عدد النقاط الصالحة: {validPoints.length}
        </span>
      </div>

      <div className="relative min-h-[340px] w-full">
        <DynamicLeafletRouteMapCanvas points={validPoints} ticketNumber={ticketNumber} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/20 px-4 py-2.5 text-[11px] text-muted-foreground">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1">
            <MapPin className="size-3.5 text-sky-600" aria-hidden="true" />
            أول نقطة: {formatTicketDate(firstPoint.recordedAt)}
          </span>
          {validPoints.length >= 2 && (
            <span className="inline-flex items-center gap-1">
              <Clock className="size-3.5 text-emerald-600" aria-hidden="true" />
              آخر نقطة: {formatTicketDate(lastPoint.recordedAt)}
            </span>
          )}
        </div>
        <span dir="ltr">© OpenStreetMap contributors</span>
      </div>
    </div>
  );
}
