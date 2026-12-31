"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Radio } from "lucide-react";
import { RoleGuard } from "@/core/auth/guards";
import { useAuthStore } from "@/core/auth/auth.store";
import { getTrackingCapabilities } from "@/core/permissions/permissions";
import {
  extractErrorMessage,
  useLiveTechnicians,
  useLiveTrackingSocket,
} from "@/core/query/use-tracking";
import { PageHeader } from "@/components/shared/page-header/page-header";
import { TrackingMapPanel, TrackingTechnicianList } from "@/components/tracking";
import type {
  LiveTechnicianLocationViewModel,
  Remote,
  TrackingFilter,
} from "@/phase3-proposal/contracts";

const SOCKET_STATUS_LABEL = {
  connected: "مباشر (متصل)",
  connecting: "جارٍ الاتصال...",
  disconnected: "غير متصل",
} as const;

function LiveMapContent() {
  const router = useRouter();
  const role = useAuthStore((s) => s.user?.role ?? null);
  const capabilities = useMemo(() => getTrackingCapabilities(role), [role]);

  const [filter, setFilter] = useState<TrackingFilter>({
    connection: "ALL",
    checkedIn: "ALL",
  });
  const [selectedTechnicianId, setSelectedTechnicianId] = useState<string | null>(null);

  const liveQuery = useLiveTechnicians({ enabled: capabilities.view });
  const socketStatus = useLiveTrackingSocket({ enabled: capabilities.view });

  const filteredMarkers = useMemo<LiveTechnicianLocationViewModel[]>(() => {
    const q = filter.search?.trim().toLowerCase();
    return (liveQuery.data ?? []).filter((m) => {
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
  }, [filter, liveQuery.data]);

  const remoteData: Remote<readonly LiveTechnicianLocationViewModel[]> = liveQuery.isLoading
    ? { kind: "loading" }
    : liveQuery.isError
      ? {
          kind: "error",
          message: extractErrorMessage(liveQuery.error, "تعذر تحميل مواقع الفنيين."),
          retry: () => void liveQuery.refetch(),
        }
      : filteredMarkers.length === 0
        ? { kind: "empty" }
        : { kind: "ready", value: filteredMarkers };

  const activeSelectedId = selectedTechnicianId ?? filteredMarkers[0]?.technicianId ?? null;

  const handleSelectTicket = (ticketId: string) => {
    router.push(`/tickets?ticketId=${encodeURIComponent(ticketId)}`);
  };

  return (
    <div className="space-y-6" dir="rtl" data-testid="live-map-page">
      <PageHeader
        title="التتبع المباشر للفنيين"
        description="عرض مواقع الفنيين لحظياً عبر Leaflet.js و OpenStreetMap مع تحديثات Socket.io."
        action={
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
              socketStatus === "connected"
                ? "bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-200"
                : "bg-muted text-muted-foreground"
            }`}
            data-testid="tracking-socket-status"
          >
            <Radio className="size-3.5" aria-hidden="true" />
            {SOCKET_STATUS_LABEL[socketStatus]}
          </span>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <TrackingTechnicianList
            data={remoteData}
            filter={filter}
            selectedTechnicianId={activeSelectedId}
            canViewTicket={capabilities.viewActiveTicket}
            onFilterChange={setFilter}
            onSelectTechnician={setSelectedTechnicianId}
            onSelectTicket={handleSelectTicket}
          />
        </div>
        <div className="lg:col-span-8">
          <TrackingMapPanel
            markers={remoteData}
            selectedTechnicianId={activeSelectedId}
            canViewTicket={capabilities.viewActiveTicket}
            onSelectTechnician={setSelectedTechnicianId}
            onSelectTicket={handleSelectTicket}
          />
        </div>
      </div>
    </div>
  );
}

export default function LiveMapPage() {
  return (
    <RoleGuard permission="tracking.view">
      <LiveMapContent />
    </RoleGuard>
  );
}
