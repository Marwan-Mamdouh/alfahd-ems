// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Role, type UserDto } from "@alfahd/types";

const mockAuthState: { user: UserDto | null } = { user: null };

vi.mock("next/navigation", () => ({
  usePathname: () => "/tickets",
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/dynamic", () => ({
  default: () => {
    const MockDynamic = () => <div data-testid="dynamic-map-stub" />;
    return MockDynamic;
  },
}));

vi.mock("@/core/auth/auth.store", () => ({
  useAuthStore: <T,>(selector: (s: { user: UserDto | null; accessToken: string | null }) => T) =>
    selector({ user: mockAuthState.user, accessToken: mockAuthState.user ? "tok" : null }),
}));

const useTicketsMock = vi.fn(() => ({
  data: { items: [], total: 0 },
  isLoading: false,
  isError: false,
  error: null,
  refetch: vi.fn(),
}));
const useCustomersMock = vi.fn(() => ({
  data: { items: [], total: 0 },
  isLoading: false,
  isError: false,
  error: null,
  refetch: vi.fn(),
}));
const useAssignmentBatchesMock = vi.fn(() => ({
  data: { items: [], total: 0 },
  isLoading: false,
  isError: false,
  error: null,
  refetch: vi.fn(),
}));
const useLiveTechniciansMock = vi.fn(() => ({
  data: [],
  isLoading: false,
  isError: false,
  error: null,
  refetch: vi.fn(),
}));
const useLiveTrackingSocketMock = vi.fn(() => "connected");

vi.mock("@/core/query/use-tickets", () => ({
  extractErrorMessage: (err: unknown, fallback: string) =>
    err instanceof Error ? err.message : fallback,
  useTickets: (...args: unknown[]) => useTicketsMock(...(args as [])),
  useTicket: () => ({
    data: undefined,
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useCreateTicket: () => ({ mutateAsync: vi.fn(), isPending: false, isError: false, error: null }),
  useAssignTicket: () => ({ mutateAsync: vi.fn(), isPending: false, isError: false, error: null }),
  useStartTicket: () => ({ mutateAsync: vi.fn(), isPending: false, isError: false, error: null }),
  useCompleteTicket: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
    isError: false,
    error: null,
  }),
  useCancelTicket: () => ({ mutateAsync: vi.fn(), isPending: false, isError: false, error: null }),
  useUploadTicketPhoto: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
    isError: false,
    error: null,
  }),
  useRateTicket: () => ({ mutateAsync: vi.fn(), isPending: false, isError: false, error: null }),
}));

vi.mock("@/core/query/use-customers", () => ({
  extractErrorMessage: (err: unknown, fallback: string) =>
    err instanceof Error ? err.message : fallback,
  useCustomers: (...args: unknown[]) => useCustomersMock(...(args as [])),
  useCustomer: () => ({
    data: undefined,
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useCreateCustomer: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
    isError: false,
    error: null,
  }),
  useUpdateCustomer: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
    isError: false,
    error: null,
  }),
}));

vi.mock("@/core/query/use-dispatch", () => ({
  extractErrorMessage: (err: unknown, fallback: string) =>
    err instanceof Error ? err.message : fallback,
  useAssignmentBatches: (...args: unknown[]) => useAssignmentBatchesMock(...(args as [])),
  useAssignmentBatch: () => ({
    data: undefined,
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useMorningBatchSettings: () => ({
    data: undefined,
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useRunMorningBatch: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
    isError: false,
    error: null,
  }),
  useConfirmAssignmentBatch: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
    isError: false,
    error: null,
  }),
  useDecideAssignmentSuggestion: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
    isError: false,
    error: null,
  }),
  useUpdateMorningBatchSettings: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
    isError: false,
    error: null,
  }),
  usePreviewTechnicianRedistribution: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
    isError: false,
    error: null,
  }),
}));

vi.mock("@/core/query/use-tracking", () => ({
  extractErrorMessage: (err: unknown, fallback: string) =>
    err instanceof Error ? err.message : fallback,
  useLiveTechnicians: (...args: unknown[]) => useLiveTechniciansMock(...(args as [])),
  useTicketRoute: () => ({
    data: [],
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useLiveTrackingSocket: (...args: unknown[]) => useLiveTrackingSocketMock(...(args as [])),
}));

vi.mock("@/core/query/use-employee-lookup", () => ({
  useTechniciansLookup: () => ({
    technicians: [],
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

import TicketsPage from "../tickets/page";
import CustomersPage from "../customers/page";
import MorningAssignmentPage from "../morning-assignment/page";
import TechniciansPage from "../technicians/page";
import LiveMapPage from "../live-map/page";

function setRole(role: Role) {
  mockAuthState.user = {
    id: `u-${role}`,
    email: `${role.toLowerCase()}@alfahd.local`,
    role,
    isActive: true,
    createdAt: "2026-01-01T00:00:00Z",
  };
}

describe("Promoted Phase 3 Production Pages (#141)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState.user = null;
  });

  afterEach(() => {
    cleanup();
  });

  it("allows CS on all 5 Phase 3 pages and wires live hooks without preview banners", () => {
    setRole(Role.CS);

    render(<TicketsPage />);
    expect(screen.getByTestId("tickets-page")).toBeDefined();
    expect(useTicketsMock).toHaveBeenCalled();
    expect(screen.queryByText(/معاينة المرحلة الثالثة/)).toBeNull();
    cleanup();

    render(<CustomersPage />);
    expect(screen.getByTestId("customers-page")).toBeDefined();
    expect(useCustomersMock).toHaveBeenCalled();
    cleanup();

    render(<MorningAssignmentPage />);
    expect(screen.getByTestId("morning-assignment-page")).toBeDefined();
    expect(useAssignmentBatchesMock).toHaveBeenCalled();
    expect(screen.queryByTestId("ma-tab-settings")).toBeNull();
    cleanup();

    render(<TechniciansPage />);
    expect(screen.getByTestId("technicians-page")).toBeDefined();
    cleanup();

    render(<LiveMapPage />);
    expect(screen.getByTestId("live-map-page")).toBeDefined();
    expect(useLiveTechniciansMock).toHaveBeenCalled();
    expect(useLiveTrackingSocketMock).toHaveBeenCalledWith({ enabled: true });
    expect(screen.getByTestId("tracking-socket-status").textContent).toContain("مباشر");
  });

  it("shows morning batch settings tab for ADMIN only", () => {
    setRole(Role.ADMIN);
    render(<MorningAssignmentPage />);
    expect(screen.getByTestId("ma-tab-settings")).toBeDefined();
  });

  it("allows TECHNICIAN on /tickets only and blocks CS-only Phase 3 pages", () => {
    setRole(Role.TECHNICIAN);

    render(<TicketsPage />);
    expect(screen.getByTestId("tickets-page")).toBeDefined();
    cleanup();

    for (const Page of [CustomersPage, MorningAssignmentPage, TechniciansPage, LiveMapPage]) {
      render(<Page />);
      expect(screen.getByRole("alert").textContent).toContain("غير مصرح بالوصول");
      cleanup();
    }
  });

  it("blocks WAREHOUSE_STAFF from all 5 Phase 3 pages", () => {
    setRole(Role.WAREHOUSE_STAFF);

    for (const Page of [
      TicketsPage,
      CustomersPage,
      MorningAssignmentPage,
      TechniciansPage,
      LiveMapPage,
    ]) {
      render(<Page />);
      expect(screen.getByRole("alert").textContent).toContain("غير مصرح بالوصول");
      cleanup();
    }
  });
});
