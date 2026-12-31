"use client";

import { useEffect, useState } from "react";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { io } from "socket.io-client";
import type { LiveTechnicianLocationDto } from "@alfahd/types";
import { getLiveTechnicians, getTicketRoute } from "@/core/api/tracking";
import { useAuthStore } from "@/core/auth/auth.store";
import { queryKeys } from "@/core/query/query-keys";

export { extractErrorMessage } from "@/core/api/errors";

export type TrackingSocketStatus = "connected" | "connecting" | "disconnected";

export interface UseTrackingQueryOptions {
  enabled?: boolean;
}

export function useLiveTechnicians(options?: UseTrackingQueryOptions) {
  return useQuery({
    queryKey: queryKeys.tracking.live(),
    queryFn: getLiveTechnicians,
    enabled: options?.enabled ?? true,
    staleTime: 10_000,
    refetchInterval: 60_000,
  });
}

export function useTicketRoute(ticketId?: string, options?: UseTrackingQueryOptions) {
  return useQuery({
    queryKey: queryKeys.tracking.ticketRoute(ticketId ?? ""),
    queryFn: ticketId ? () => getTicketRoute(ticketId) : skipToken,
    enabled: (options?.enabled ?? true) && Boolean(ticketId),
    staleTime: 15_000,
  });
}

export function mergeLiveTechnicianUpdate(
  current: LiveTechnicianLocationDto[] | undefined,
  update: LiveTechnicianLocationDto
): LiveTechnicianLocationDto[] {
  const list = current ?? [];
  const index = list.findIndex((item) => item.technicianId === update.technicianId);
  if (index === -1) {
    return [...list, update];
  }
  const next = list.slice();
  next[index] = update;
  return next;
}

export function useLiveTrackingSocket(options?: UseTrackingQueryOptions): TrackingSocketStatus {
  const enabled = options?.enabled ?? true;
  const accessToken = useAuthStore((s) => s.accessToken);
  const queryClient = useQueryClient();
  const [socketState, setSocketState] = useState<{
    token: string;
    status: TrackingSocketStatus;
  } | null>(null);

  useEffect(() => {
    if (!enabled || !accessToken) {
      return;
    }

    const socket = io("/tracking", {
      path: "/api/socket.io",
      auth: { token: accessToken },
      transports: ["polling", "websocket"],
      withCredentials: true,
    });

    const handleConnect = () => {
      setSocketState({ token: accessToken, status: "connected" });
      void queryClient.invalidateQueries({ queryKey: queryKeys.tracking.live() });
    };

    const handleDisconnect = () => {
      setSocketState({ token: accessToken, status: "disconnected" });
    };

    const handleConnectError = () => {
      setSocketState({ token: accessToken, status: "disconnected" });
    };

    const handleLiveUpdate = (payload: LiveTechnicianLocationDto) => {
      if (!payload?.technicianId) return;
      queryClient.setQueryData<LiveTechnicianLocationDto[]>(
        queryKeys.tracking.live(),
        (prev) => mergeLiveTechnicianUpdate(prev, payload)
      );
    };

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("connect_error", handleConnectError);
    socket.on("live-map:update", handleLiveUpdate);
    socket.io.on("reconnect", handleConnect);

    return () => {
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off("connect_error", handleConnectError);
      socket.off("live-map:update", handleLiveUpdate);
      socket.io.off("reconnect", handleConnect);
      socket.disconnect();
    };
  }, [accessToken, enabled, queryClient]);

  if (!enabled || !accessToken) {
    return "disconnected";
  }
  return socketState?.token === accessToken ? socketState.status : "connecting";
}
