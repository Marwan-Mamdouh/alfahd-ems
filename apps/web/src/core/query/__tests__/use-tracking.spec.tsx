// @vitest-environment jsdom
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveTechnicianLocationDto } from "@alfahd/types";

const { ioMock, socketHandlers, managerHandlers, socketDisconnectMock } = vi.hoisted(() => {
  const socketHandlers = new Map<string, (...args: unknown[]) => void>();
  const managerHandlers = new Map<string, (...args: unknown[]) => void>();
  const socketDisconnectMock = vi.fn();
  const fakeSocket = {
    on: vi.fn((event: string, fn: (...args: unknown[]) => void) => {
      socketHandlers.set(event, fn);
    }),
    off: vi.fn((event: string) => {
      socketHandlers.delete(event);
    }),
    disconnect: socketDisconnectMock,
    io: {
      on: vi.fn((event: string, fn: (...args: unknown[]) => void) => {
        managerHandlers.set(event, fn);
      }),
      off: vi.fn((event: string) => {
        managerHandlers.delete(event);
      }),
    },
  };
  return {
    ioMock: vi.fn(() => fakeSocket),
    socketHandlers,
    managerHandlers,
    socketDisconnectMock,
  };
});

vi.mock("socket.io-client", () => ({
  io: ioMock,
}));

vi.mock("@/core/auth/auth.store", () => ({
  useAuthStore: <T,>(selector: (s: { accessToken: string | null }) => T) =>
    selector({ accessToken: "test-jwt" }),
}));

import { queryKeys } from "../query-keys";
import { mergeLiveTechnicianUpdate, useLiveTrackingSocket } from "../use-tracking";

const TECH_1: LiveTechnicianLocationDto = {
  technicianId: "tech-1",
  name: "Ahmed",
  lat: 30.05,
  lng: 31.23,
  activeTicketId: null,
  activeTicketNumber: null,
  isOnline: true,
  isCheckedIn: true,
  lastUpdatedAt: "2026-12-31T08:00:00Z",
};

describe("useLiveTrackingSocket & mergeLiveTechnicianUpdate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    socketHandlers.clear();
    managerHandlers.clear();
  });

  it("merges updates by technicianId without duplicating entries", () => {
    const appended = mergeLiveTechnicianUpdate(undefined, TECH_1);
    expect(appended).toEqual([TECH_1]);

    const updated = { ...TECH_1, lat: 30.06, isOnline: false };
    expect(mergeLiveTechnicianUpdate(appended, updated)).toEqual([updated]);
  });

  it("connects via /api/socket.io, merges live-map:update, invalidates on reconnect, and disconnects cleanly", () => {
    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    queryClient.setQueryData(queryKeys.tracking.live(), [TECH_1]);

    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(QueryClientProvider, { client: queryClient }, children);

    const { result, unmount } = renderHook(() => useLiveTrackingSocket({ enabled: true }), {
      wrapper,
    });

    expect(ioMock).toHaveBeenCalledWith("/tracking", {
      path: "/api/socket.io",
      auth: { token: "test-jwt" },
      transports: ["polling", "websocket"],
      withCredentials: true,
    });
    expect(result.current).toBe("connecting");

    act(() => {
      socketHandlers.get("connect")?.();
    });
    expect(result.current).toBe("connected");
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.tracking.live() });

    const moved = { ...TECH_1, lat: 30.12 };
    act(() => {
      socketHandlers.get("live-map:update")?.(moved);
    });
    expect(queryClient.getQueryData(queryKeys.tracking.live())).toEqual([moved]);

    unmount();
    expect(socketDisconnectMock).toHaveBeenCalledTimes(1);
  });
});
