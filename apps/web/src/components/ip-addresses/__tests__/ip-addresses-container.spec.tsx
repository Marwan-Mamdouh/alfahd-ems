// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import axios, { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from "axios";
import { IpStatus, Role } from "@alfahd/types";
import * as ipApi from "@/core/api/ip-addresses";
import * as jobsApi from "@/core/api/jobs";
import { queryKeys } from "@/core/query/query-keys";
import { useIpImport } from "@/core/query/use-report-jobs";
import { RoleGuard } from "@/core/auth/guards";
import type { IpAddressDto, IpHistoryDto, UserDto } from "@/core/api/types";
import { IpAddressesContainer } from "../ip-addresses-container";
import {
  IpAddressesPresenter,
  type IpAddressesPresenterProps,
} from "../ip-addresses-presenter";
import {
  applyIpFilterChange,
  buildIpQueryParams,
  deriveIpCapabilities,
  toIpHistoryRemote,
  toIpImportJobState,
  toIpListRemote,
  validateAndSanitizeCreateIpDto,
  validateIpLifecycleTransition,
} from "../ip-adapters";

const mockAuthState: { user: UserDto | null } = {
  user: {
    id: "admin-1",
    email: "admin@alfahd.local",
    role: Role.ADMIN,
    isActive: true,
    createdAt: "2026-01-01T00:00:00Z",
  },
};

vi.mock("@/core/auth/auth.store", () => ({
  useAuthStore: Object.assign(
    (selector: (s: { user: UserDto | null }) => unknown) => selector(mockAuthState),
    { getState: () => mockAuthState }
  ),
}));

const makeIp = (overrides: Partial<IpAddressDto> = {}): IpAddressDto => ({
  id: "11111111-1111-4111-8111-111111111111",
  address: "192.168.10.10",
  status: IpStatus.FREE,
  isArchived: false,
  customerId: null,
  notes: "Core pool address",
  createdAt: "2026-11-01T10:00:00.000Z",
  updatedAt: "2026-11-01T10:00:00.000Z",
  ...overrides,
});

const makeHistory = (overrides: Partial<IpHistoryDto> = {}): IpHistoryDto => ({
  id: "hist-1",
  ipId: "11111111-1111-4111-8111-111111111111",
  fromStatus: IpStatus.FREE,
  toStatus: IpStatus.RESERVED,
  action: "RESERVE",
  reason: "Manual admin reservation",
  metadataBefore: null,
  metadataAfter: null,
  actorId: "admin-1",
  createdAt: "2026-11-02T10:00:00.000Z",
  ...overrides,
});

function makeAxiosError(status: number, message: string): AxiosError {
  const err = new axios.AxiosError(message);
  err.response = {
    status,
    statusText: String(status),
    headers: {},
    config: {} as InternalAxiosRequestConfig,
    data: { statusCode: status, message },
  } as AxiosResponse;
  return err;
}

describe("IpAddressesContainer, Controller, Adapters & Presenter (#80)", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.restoreAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    mockAuthState.user = {
      id: "admin-1",
      email: "admin@alfahd.local",
      role: Role.ADMIN,
      isActive: true,
      createdAt: "2026-01-01T00:00:00Z",
    };
  });

  afterEach(() => {
    cleanup();
    queryClient.clear();
  });

  describe("Pure Adapters & Validation Helpers", () => {
    it("derives action-specific capabilities per role", () => {
      expect(deriveIpCapabilities(Role.ADMIN)).toEqual({
        read: true,
        create: true,
        edit: true,
        reserve: true,
        archive: true,
        history: true,
        import: true,
      });

      expect(deriveIpCapabilities(Role.TECHNICIAN)).toEqual({
        read: true,
        create: false,
        edit: false,
        reserve: false,
        archive: false,
        history: false,
        import: false,
      });

      expect(deriveIpCapabilities(Role.CS)).toEqual({
        read: false,
        create: false,
        edit: false,
        reserve: false,
        archive: false,
        history: false,
        import: false,
      });

      expect(deriveIpCapabilities(Role.WAREHOUSE_STAFF)).toEqual({
        read: false,
        create: false,
        edit: false,
        reserve: false,
        archive: false,
        history: false,
        import: false,
      });
    });

    it("builds query params and resets page on filter change", () => {
      const next = applyIpFilterChange(
        { page: 3, limit: 20, isArchived: false },
        { search: "192.168", status: IpStatus.RESERVED, isArchived: true }
      );
      expect(next).toEqual({
        search: "192.168",
        status: IpStatus.RESERVED,
        isArchived: true,
        page: 1,
        limit: 20,
      });

      expect(buildIpQueryParams(next)).toEqual({
        page: 1,
        limit: 20,
        search: "192.168",
        status: IpStatus.RESERVED,
        isArchived: true,
      });
    });

    it("validates individual IPv4 hosts only and rejects CIDR, IPv6, and malformed values", () => {
      expect(
        validateAndSanitizeCreateIpDto({ address: " 192.168.1.50 ", notes: "  Core  " })
      ).toEqual({
        dto: { address: "192.168.1.50", notes: "Core" },
      });

      expect(validateAndSanitizeCreateIpDto({ address: "192.168.1.0/24" }).error).toContain(
        "CIDR"
      );
      expect(validateAndSanitizeCreateIpDto({ address: "2001:db8::1" }).error).toContain(
        "IPv6"
      );
      expect(validateAndSanitizeCreateIpDto({ address: "999.168.1.1" }).error).toContain(
        "IPv4"
      );
      expect(validateAndSanitizeCreateIpDto({ address: "not-an-ip" }).error).toBeTruthy();
    });

    it("enforces reserve/release/archive lifecycle invariants", () => {
      expect(
        validateIpLifecycleTransition(
          { status: IpStatus.RESERVED, isArchived: false },
          "archive"
        )
      ).toContain("محجوز");
      expect(
        validateIpLifecycleTransition(
          { status: IpStatus.FREE, isArchived: true },
          "reserve"
        )
      ).toContain("مؤرشف");
      expect(
        validateIpLifecycleTransition(
          { status: IpStatus.FREE, isArchived: false },
          "release"
        )
      ).toBeTruthy();
      expect(
        validateIpLifecycleTransition(
          { status: IpStatus.FREE, isArchived: false },
          "archive"
        )
      ).toBeNull();
    });

    it("maps list, history, and job states truthfully", () => {
      expect(
        toIpListRemote({
          canRead: false,
          isLoading: false,
          isError: false,
          error: null,
          fallbackMessage: "err",
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
          retry: () => {},
        }).kind
      ).toBe("error");

      expect(
        toIpHistoryRemote({
          canViewHistory: false,
          isLoading: false,
          isError: false,
          error: null,
          fallbackMessage: "err",
          history: [],
          retry: () => {},
        }).kind
      ).toBe("error");

      expect(
        toIpImportJobState({
          jobId: "job-1",
          job: {
            id: "job-1",
            status: "COMPLETED",
            downloadUrl: "/should-be-stripped",
            inserted: 3,
            skipped: 1,
            errors: [],
          },
          isSubmitting: false,
          isPolling: false,
          isCompleted: true,
          isFailed: false,
          isTimedOut: false,
          error: null,
        })
      ).toEqual({
        kind: "complete",
        job: {
          id: "job-1",
          status: "COMPLETED",
          error: undefined,
          inserted: 3,
          skipped: 1,
          errors: [],
          result: undefined,
        },
      });
    });
  });

  describe("Role Permissions & Least-Privilege Network Gating", () => {
    it("allows TECHNICIAN read-only list and detail without requesting history or mutations", async () => {
      mockAuthState.user = {
        id: "tech-1",
        email: "tech@alfahd.local",
        role: Role.TECHNICIAN,
        isActive: true,
        createdAt: "2026-01-01T00:00:00Z",
      };

      const freeIp = makeIp({ id: "ip-tech-1", address: "10.10.0.5" });
      const listSpy = vi.spyOn(ipApi, "fetchIpAddresses").mockResolvedValue({
        items: [freeIp],
        total: 1,
        page: 1,
        pageSize: 20,
        totalPages: 1,
      });
      const detailSpy = vi.spyOn(ipApi, "fetchIpAddressById").mockResolvedValue(freeIp);
      const historySpy = vi.spyOn(ipApi, "fetchIpHistory");
      const createSpy = vi.spyOn(ipApi, "createIpAddress");

      let controllerResult: IpAddressesPresenterProps | undefined;
      function ControllerProbe(props: IpAddressesPresenterProps) {
        controllerResult = props;
        return <IpAddressesPresenter {...props} />;
      }

      render(
        <QueryClientProvider client={queryClient}>
          <RoleGuard permission="ips.view">
            <IpAddressesContainer Presenter={ControllerProbe} />
          </RoleGuard>
        </QueryClientProvider>
      );

      await waitFor(() => expect(listSpy).toHaveBeenCalledTimes(1));
      await screen.findByTestId("detail-btn-ip-tech-1");
      expect(screen.getByTestId("ip-technician-notice")).toBeDefined();
      expect(screen.queryByTestId("ip-create-open-btn")).toBeNull();
      expect(screen.queryByTestId("ip-import-open-btn")).toBeNull();
      expect(screen.queryByTestId("reserve-btn-ip-tech-1")).toBeNull();
      expect(screen.queryByTestId("history-btn-ip-tech-1")).toBeNull();
      expect(screen.queryByTestId("edit-notes-btn-ip-tech-1")).toBeNull();
      expect(historySpy).not.toHaveBeenCalled();

      // Clicking IP opens read-only detail dialog and queries GET /ip-addresses/:id
      fireEvent.click(screen.getByTestId("detail-btn-ip-tech-1"));
      await waitFor(() => expect(detailSpy).toHaveBeenCalledWith("ip-tech-1"));
      expect(screen.getByTestId("ip-detail-dialog")).toBeDefined();
      expect(historySpy).not.toHaveBeenCalled();

      // Direct invocation of admin-only callbacks by a technician is rejected without API calls
      await act(async () => {
        controllerResult!.onOpenHistory?.("ip-tech-1");
        expect(historySpy).not.toHaveBeenCalled();
        await expect(controllerResult!.onCreate({ address: "10.10.0.6" })).rejects.toThrow();
        await expect(controllerResult!.onEdit("ip-tech-1", "Hacked")).rejects.toThrow();
        await expect(controllerResult!.onAction("ip-tech-1", "reserve")).rejects.toThrow();
      });
      expect(createSpy).not.toHaveBeenCalled();
    });

    it.each([Role.CS, Role.WAREHOUSE_STAFF])(
      "denies %s access in RoleGuard and disables IP API requests in controller",
      async (deniedRole) => {
        mockAuthState.user = {
          id: "denied-user",
          email: "user@alfahd.local",
          role: deniedRole,
          isActive: true,
          createdAt: "2026-01-01T00:00:00Z",
        };

        const listSpy = vi.spyOn(ipApi, "fetchIpAddresses");
        const historySpy = vi.spyOn(ipApi, "fetchIpHistory");

        render(
          <QueryClientProvider client={queryClient}>
            <RoleGuard permission="ips.view">
              <IpAddressesContainer Presenter={IpAddressesPresenter} />
            </RoleGuard>
          </QueryClientProvider>
        );

        expect(screen.getByText("غير مصرح بالوصول")).toBeDefined();
        expect(screen.queryByTestId("ip-management-page")).toBeNull();

        // Even if controller mounts directly without RoleGuard, it never dispatches queries
        render(
          <QueryClientProvider client={queryClient}>
            <IpAddressesContainer Presenter={IpAddressesPresenter} />
          </QueryClientProvider>
        );

        await waitFor(() => expect(screen.getByTestId("ip-error-state")).toBeDefined());
        expect(listSpy).not.toHaveBeenCalled();
        expect(historySpy).not.toHaveBeenCalled();
      }
    );
  });

  describe("Search, Status/Archive Filtering & Pagination", () => {
    it("sends search, status, isArchived filters and page/limit totals to the API", async () => {
      const page1Ips = [
        makeIp({ id: "ip-1", address: "192.168.1.1" }),
        makeIp({ id: "ip-2", address: "192.168.1.2" }),
      ];
      const page2Ips = [
        makeIp({
          id: "ip-3",
          address: "192.168.1.3",
          status: IpStatus.RESERVED,
          isArchived: true,
        }),
      ];

      const listSpy = vi
        .spyOn(ipApi, "fetchIpAddresses")
        .mockImplementation(async (params) => {
          if (params?.page === 2) {
            return {
              items: page2Ips,
              total: 25,
              page: 2,
              pageSize: 20,
              totalPages: 2,
            };
          }
          return {
            items: page1Ips,
            total: 25,
            page: 1,
            pageSize: 20,
            totalPages: 2,
          };
        });

      render(
        <QueryClientProvider client={queryClient}>
          <IpAddressesContainer Presenter={IpAddressesPresenter} />
        </QueryClientProvider>
      );

      await waitFor(() => expect(listSpy).toHaveBeenCalledTimes(1));
      expect(listSpy).toHaveBeenLastCalledWith({
        page: 1,
        limit: 20,
        isArchived: false,
      });
      await screen.findByTestId("ip-table");
      expect(screen.getByTestId("ip-stat-total").textContent).toBe("25");
      expect(screen.getByTestId("ip-pagination")).toBeDefined();

      // Navigate to page 2
      fireEvent.click(screen.getByTestId("ip-next-page-btn"));
      await waitFor(() =>
        expect(listSpy).toHaveBeenLastCalledWith({
          page: 2,
          limit: 20,
          isArchived: false,
        })
      );

      // Filter by status RESERVED -> resets page back to 1
      fireEvent.click(screen.getByTestId("filter-status-reserved"));
      await waitFor(() =>
        expect(listSpy).toHaveBeenLastCalledWith({
          page: 1,
          limit: 20,
          status: IpStatus.RESERVED,
          isArchived: false,
        })
      );

      // Filter by archived only -> isArchived: true
      fireEvent.click(screen.getByTestId("filter-archived-only"));
      await waitFor(() =>
        expect(listSpy).toHaveBeenLastCalledWith({
          page: 1,
          limit: 20,
          status: IpStatus.RESERVED,
          isArchived: true,
        })
      );

      // Filter by all archive states + search -> isArchived omitted
      fireEvent.click(screen.getByTestId("filter-archived-all"));
      fireEvent.change(screen.getByTestId("ip-search-input"), {
        target: { value: "192.168.1" },
      });
      await waitFor(() =>
        expect(listSpy).toHaveBeenLastCalledWith({
          page: 1,
          limit: 20,
          status: IpStatus.RESERVED,
          search: "192.168.1",
        })
      );
    });
  });

  describe("IPv4 Validation, Duplicate Conflicts, Notes Edit & Cache Refresh", () => {
    it("blocks CIDR/IPv6 client-side and preserves form state on 409 duplicate error", async () => {
      vi.spyOn(ipApi, "fetchIpAddresses").mockResolvedValue({
        items: [makeIp()],
        total: 1,
        page: 1,
        pageSize: 20,
        totalPages: 1,
      });

      const createSpy = vi
        .spyOn(ipApi, "createIpAddress")
        .mockRejectedValueOnce(makeAxiosError(409, 'IP address "192.168.10.10" already exists'))
        .mockResolvedValueOnce(makeIp({ id: "ip-new", address: "192.168.10.55" }));

      render(
        <QueryClientProvider client={queryClient}>
          <IpAddressesContainer Presenter={IpAddressesPresenter} />
        </QueryClientProvider>
      );

      await waitFor(() => expect(screen.getByTestId("ip-table")).toBeDefined());
      fireEvent.click(screen.getByTestId("ip-create-open-btn"));

      // Reject CIDR
      fireEvent.change(screen.getByTestId("ip-address-input"), {
        target: { value: "192.168.10.0/24" },
      });
      fireEvent.click(screen.getByTestId("ip-form-submit-btn"));
      expect(await screen.findByTestId("ip-form-error")).toBeDefined();
      expect(screen.getByTestId("ip-form-error").textContent).toContain("CIDR");
      expect(createSpy).not.toHaveBeenCalled();

      // Reject IPv6
      fireEvent.change(screen.getByTestId("ip-address-input"), {
        target: { value: "2001:db8::1" },
      });
      fireEvent.click(screen.getByTestId("ip-form-submit-btn"));
      expect(screen.getByTestId("ip-form-error").textContent).toContain("IPv6");
      expect(createSpy).not.toHaveBeenCalled();

      // Submit valid IPv4 that conflicts on server (409) -> dialog remains open with inputs preserved
      fireEvent.change(screen.getByTestId("ip-address-input"), {
        target: { value: "192.168.10.10" },
      });
      fireEvent.change(screen.getByTestId("ip-notes-input"), {
        target: { value: "Preserved note" },
      });
      fireEvent.click(screen.getByTestId("ip-form-submit-btn"));

      await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));
      await waitFor(() =>
        expect(screen.getByTestId("ip-form-error").textContent).toContain("already exists")
      );
      expect(screen.getByTestId("ip-form-dialog")).toBeDefined();
      expect((screen.getByTestId("ip-address-input") as HTMLInputElement).value).toBe(
        "192.168.10.10"
      );
      expect((screen.getByTestId("ip-notes-input") as HTMLTextAreaElement).value).toBe(
        "Preserved note"
      );

      // Fix address and resubmit -> succeeds, closes dialog, refreshes list
      fireEvent.change(screen.getByTestId("ip-address-input"), {
        target: { value: "192.168.10.55" },
      });
      fireEvent.click(screen.getByTestId("ip-form-submit-btn"));

      await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(2));
      expect(createSpy).toHaveBeenLastCalledWith({
        address: "192.168.10.55",
        notes: "Preserved note",
      });
      await waitFor(() => expect(screen.queryByTestId("ip-form-dialog")).toBeNull());
    });

    it("edits notes and invalidates list, detail, and history caches", async () => {
      const ip = makeIp({ id: "ip-edit-1", address: "10.0.0.10", notes: "Old note" });
      const listSpy = vi.spyOn(ipApi, "fetchIpAddresses").mockResolvedValue({
        items: [ip],
        total: 1,
        page: 1,
        pageSize: 20,
        totalPages: 1,
      });
      const updateSpy = vi
        .spyOn(ipApi, "updateIpAddress")
        .mockResolvedValue({ ...ip, notes: "Updated gateway note" });

      const detailKey = queryKeys.ipAddresses.detail(ip.id);
      const historyKey = queryKeys.ipAddresses.history(ip.id);
      queryClient.setQueryData(detailKey, ip);
      queryClient.setQueryData(historyKey, [makeHistory({ ipId: ip.id })]);

      render(
        <QueryClientProvider client={queryClient}>
          <IpAddressesContainer Presenter={IpAddressesPresenter} />
        </QueryClientProvider>
      );

      await waitFor(() => expect(listSpy).toHaveBeenCalledTimes(1));
      fireEvent.click(await screen.findByTestId(`edit-notes-btn-${ip.id}`));

      fireEvent.change(screen.getByTestId("ip-notes-input"), {
        target: { value: "Updated gateway note" },
      });
      fireEvent.click(screen.getByTestId("ip-form-submit-btn"));

      await waitFor(() =>
        expect(updateSpy).toHaveBeenCalledWith(ip.id, { notes: "Updated gateway note" })
      );
      await waitFor(() => expect(listSpy).toHaveBeenCalledTimes(2));
      expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(historyKey)?.isInvalidated).toBe(true);
    });
  });

  describe("Lifecycle Mutations, Conflicts, Audit History & No Hard Delete", () => {
    it("executes reserve, release, archive, unarchive, enforces reserved-before-archive & archived-reserve conflicts, and fetches admin history", async () => {
      const freeIp = makeIp({ id: "ip-free", address: "10.20.0.1", status: IpStatus.FREE });
      const reservedIp = makeIp({
        id: "ip-res",
        address: "10.20.0.2",
        status: IpStatus.RESERVED,
      });
      const archivedIp = makeIp({
        id: "ip-arch",
        address: "10.20.0.3",
        status: IpStatus.FREE,
        isArchived: true,
      });

      const listSpy = vi.spyOn(ipApi, "fetchIpAddresses").mockResolvedValue({
        items: [freeIp, reservedIp, archivedIp],
        total: 3,
        page: 1,
        pageSize: 20,
        totalPages: 1,
      });
      const reserveSpy = vi
        .spyOn(ipApi, "reserveIpAddress")
        .mockRejectedValueOnce(makeAxiosError(409, "Concurrent reservation conflict"))
        .mockResolvedValueOnce({ ...freeIp, status: IpStatus.RESERVED });
      const releaseSpy = vi
        .spyOn(ipApi, "releaseIpAddress")
        .mockResolvedValue({ ...reservedIp, status: IpStatus.FREE });
      const archiveSpy = vi
        .spyOn(ipApi, "archiveIpAddress")
        .mockResolvedValue({ ...freeIp, isArchived: true });
      const unarchiveSpy = vi
        .spyOn(ipApi, "unarchiveIpAddress")
        .mockResolvedValue({ ...archivedIp, isArchived: false });
      const historySpy = vi
        .spyOn(ipApi, "fetchIpHistory")
        .mockResolvedValue([makeHistory({ ipId: freeIp.id })]);

      let controllerResult: IpAddressesPresenterProps | undefined;
      function ControllerProbe(props: IpAddressesPresenterProps) {
        controllerResult = props;
        return <IpAddressesPresenter {...props} />;
      }

      render(
        <QueryClientProvider client={queryClient}>
          <IpAddressesContainer Presenter={ControllerProbe} />
        </QueryClientProvider>
      );

      await waitFor(() => expect(listSpy).toHaveBeenCalledTimes(1));
      await screen.findByTestId("ip-table");

      // No hard delete button anywhere
      expect(screen.queryByText(/حذف/)).toBeNull();

      // Reserved IP cannot be archived directly (button disabled in table + lifecycle guard blocks it)
      const reservedArchiveBtn = screen.getByTestId("archive-btn-ip-res") as HTMLButtonElement;
      expect(reservedArchiveBtn.disabled).toBe(true);
      await act(async () => {
        await expect(controllerResult!.onAction("ip-res", "archive")).rejects.toThrow(/محجوز/);
      });
      expect(archiveSpy).not.toHaveBeenCalled();

      // Archived IP cannot be reserved before unarchive
      expect(screen.queryByTestId("reserve-btn-ip-arch")).toBeNull();
      await act(async () => {
        await expect(controllerResult!.onAction("ip-arch", "reserve")).rejects.toThrow(/مؤرشف/);
      });

      // Reserve FREE IP: first fails with 409 conflict and preserves reason input, then succeeds
      fireEvent.click(screen.getByTestId("reserve-btn-ip-free"));
      fireEvent.change(screen.getByTestId("action-reason-input"), {
        target: { value: "VIP link" },
      });
      fireEvent.click(screen.getByTestId("action-confirm-btn"));

      await waitFor(() => expect(reserveSpy).toHaveBeenCalledTimes(1));
      await waitFor(() =>
        expect(screen.getByTestId("ip-action-error").textContent).toContain(
          "Concurrent reservation conflict"
        )
      );
      expect((screen.getByTestId("action-reason-input") as HTMLInputElement).value).toBe(
        "VIP link"
      );

      // Resubmit reserve -> succeeds, closes dialog, and invalidates list + detail + history
      const seedCaches = (ip: IpAddressDto) => {
        queryClient.setQueryData(queryKeys.ipAddresses.detail(ip.id), ip);
        queryClient.setQueryData(queryKeys.ipAddresses.history(ip.id), [
          makeHistory({ ipId: ip.id }),
        ]);
      };

      seedCaches(freeIp);
      fireEvent.click(screen.getByTestId("action-confirm-btn"));
      await waitFor(() => expect(reserveSpy).toHaveBeenCalledWith("ip-free", "VIP link"));
      await waitFor(() => expect(screen.queryByTestId("ip-action-dialog")).toBeNull());
      await waitFor(() => expect(listSpy).toHaveBeenCalledTimes(2));
      expect(queryClient.getQueryState(queryKeys.ipAddresses.detail(freeIp.id))?.isInvalidated).toBe(
        true
      );
      expect(
        queryClient.getQueryState(queryKeys.ipAddresses.history(freeIp.id))?.isInvalidated
      ).toBe(true);

      // Release RESERVED IP -> invalidates list + detail + history
      seedCaches(reservedIp);
      fireEvent.click(screen.getByTestId("release-btn-ip-res"));
      fireEvent.click(screen.getByTestId("action-confirm-btn"));
      await waitFor(() => expect(releaseSpy).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(screen.queryByTestId("ip-action-dialog")).toBeNull());
      await waitFor(() => expect(listSpy).toHaveBeenCalledTimes(3));
      expect(
        queryClient.getQueryState(queryKeys.ipAddresses.detail(reservedIp.id))?.isInvalidated
      ).toBe(true);
      expect(
        queryClient.getQueryState(queryKeys.ipAddresses.history(reservedIp.id))?.isInvalidated
      ).toBe(true);

      // Archive FREE IP -> invalidates list + detail + history
      seedCaches(freeIp);
      fireEvent.click(screen.getByTestId("archive-btn-ip-free"));
      fireEvent.click(screen.getByTestId("action-confirm-btn"));
      await waitFor(() => expect(archiveSpy).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(screen.queryByTestId("ip-action-dialog")).toBeNull());
      await waitFor(() => expect(listSpy).toHaveBeenCalledTimes(4));
      expect(queryClient.getQueryState(queryKeys.ipAddresses.detail(freeIp.id))?.isInvalidated).toBe(
        true
      );
      expect(
        queryClient.getQueryState(queryKeys.ipAddresses.history(freeIp.id))?.isInvalidated
      ).toBe(true);

      // Unarchive ARCHIVED IP -> invalidates list + detail + history
      seedCaches(archivedIp);
      fireEvent.click(screen.getByTestId("unarchive-btn-ip-arch"));
      fireEvent.click(screen.getByTestId("action-confirm-btn"));
      await waitFor(() => expect(unarchiveSpy).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(screen.queryByTestId("ip-action-dialog")).toBeNull());
      await waitFor(() => expect(listSpy).toHaveBeenCalledTimes(5));
      expect(
        queryClient.getQueryState(queryKeys.ipAddresses.detail(archivedIp.id))?.isInvalidated
      ).toBe(true);
      expect(
        queryClient.getQueryState(queryKeys.ipAddresses.history(archivedIp.id))?.isInvalidated
      ).toBe(true);

      // Admin opens audit history dialog -> queries /ip-addresses/:id/history
      fireEvent.click(screen.getByTestId("history-btn-ip-free"));
      await waitFor(() => expect(historySpy).toHaveBeenCalledWith("ip-free"));
      expect(await screen.findByTestId("ip-history-item-hist-1")).toBeDefined();
    });
  });

  describe("CSV Bulk Import Integration (A9/F6)", () => {
    it("enqueues CSV via /ip-addresses/import, polls /ip-addresses/import/:id, displays outcomes, and refreshes list", async () => {
      const listSpy = vi.spyOn(ipApi, "fetchIpAddresses").mockResolvedValue({
        items: [makeIp()],
        total: 1,
        page: 1,
        pageSize: 20,
        totalPages: 1,
      });

      const uploadSpy = vi
        .spyOn(jobsApi, "uploadIpCsvFile")
        .mockResolvedValue({ jobId: "import-job-80" });

      const pollSpy = vi.spyOn(jobsApi, "fetchIpImportStatus").mockResolvedValue({
        id: "import-job-80",
        status: "COMPLETED",
        inserted: 2,
        skipped: 1,
        errors: [{ row: 4, address: "192.168.1.0/24", reason: "Invalid IPv4 host" }],
        result: {
          total: 4,
          inserted: 2,
          skipped: 1,
          errors: [{ row: 4, address: "192.168.1.0/24", reason: "Invalid IPv4 host" }],
        },
      });

      render(
        <QueryClientProvider client={queryClient}>
          <IpAddressesContainer Presenter={IpAddressesPresenter} />
        </QueryClientProvider>
      );

      await waitFor(() => expect(listSpy).toHaveBeenCalledTimes(1));

      fireEvent.click(screen.getByTestId("ip-import-open-btn"));
      const dialog = screen.getByTestId("ip-import-dialog");
      const fileInput = dialog.querySelector('input[type="file"]') as HTMLInputElement;
      const csvFile = new File(
        ["address,notes\n192.0.2.10,A\n192.0.2.11,B\n192.168.1.0/24,Bad"],
        "pool.csv",
        { type: "text/csv" }
      );
      Object.defineProperty(csvFile, "text", {
        value: async () => "address,notes\n192.0.2.10,A\n192.0.2.11,B\n192.168.1.0/24,Bad",
      });

      await act(async () => {
        fireEvent.change(fileInput, { target: { files: [csvFile] } });
      });

      const submitBtn = await waitFor(() => {
        const btn = within(dialog).getByTestId("ip-import-submit-btn") as HTMLButtonElement;
        expect(btn.disabled).toBe(false);
        return btn;
      });

      await act(async () => {
        fireEvent.click(submitBtn);
      });

      await waitFor(() => expect(uploadSpy).toHaveBeenCalledWith(csvFile));
      await waitFor(() => expect(pollSpy).toHaveBeenCalledWith("import-job-80"));
      expect(await within(dialog).findByTestId("ip-import-completed")).toBeDefined();
      expect(within(dialog).getByTestId("ip-import-stat-inserted").textContent).toContain("2");
      expect(within(dialog).getByTestId("ip-import-stat-skipped").textContent).toContain("1");
      expect(within(dialog).getByTestId("ip-import-errors-table").textContent).toContain(
        "192.168.1.0/24"
      );

      // List refreshed upon completion
      await waitFor(() => expect(listSpy).toHaveBeenCalledTimes(2));
    });

    it("displays inline upload error (ip-import-error) and preserves dropzone on 400 upload rejection", async () => {
      vi.spyOn(ipApi, "fetchIpAddresses").mockResolvedValue({
        items: [makeIp()],
        total: 1,
        page: 1,
        pageSize: 20,
        totalPages: 1,
      });

      vi.spyOn(jobsApi, "uploadIpCsvFile").mockRejectedValue(
        makeAxiosError(400, "CSV exceeds maximum limit of 5,000 rows")
      );

      render(
        <QueryClientProvider client={queryClient}>
          <IpAddressesContainer Presenter={IpAddressesPresenter} />
        </QueryClientProvider>
      );

      await screen.findByTestId("ip-table");
      fireEvent.click(screen.getByTestId("ip-import-open-btn"));
      const dialog = screen.getByTestId("ip-import-dialog");
      const fileInput = dialog.querySelector('input[type="file"]') as HTMLInputElement;
      const csvFile = new File(["address,notes\n192.0.2.10,A"], "pool.csv", {
        type: "text/csv",
      });
      Object.defineProperty(csvFile, "text", {
        value: async () => "address,notes\n192.0.2.10,A",
      });

      await act(async () => {
        fireEvent.change(fileInput, { target: { files: [csvFile] } });
      });

      const submitBtn = await waitFor(() => {
        const btn = within(dialog).getByTestId("ip-import-submit-btn") as HTMLButtonElement;
        expect(btn.disabled).toBe(false);
        return btn;
      });

      await act(async () => {
        fireEvent.click(submitBtn);
      });

      const errorBanner = await within(dialog).findByTestId("ip-import-error");
      expect(errorBanner.textContent).toContain("CSV exceeds maximum limit of 5,000 rows");
      expect(within(dialog).queryByTestId("ip-import-failed")).toBeNull();
      expect(dialog.querySelector('input[type="file"]')).not.toBeNull();
    });

    it("keeps useIpImport in polling state immediately after upload resolves before first poll completes", async () => {
      vi.spyOn(jobsApi, "uploadIpCsvFile").mockResolvedValue({ jobId: "job-no-idle-flash" });

      let resolvePoll!: (value: {
        id: string;
        status: "COMPLETED";
        inserted: number;
        skipped: number;
        errors: [];
      }) => void;
      vi.spyOn(jobsApi, "fetchIpImportStatus").mockImplementation(
        () =>
          new Promise((resolve) => {
            resolvePoll = resolve;
          })
      );

      let hookResult: ReturnType<typeof useIpImport> | undefined;
      function HookProbe() {
        hookResult = useIpImport();
        return null;
      }

      render(
        <QueryClientProvider client={queryClient}>
          <HookProbe />
        </QueryClientProvider>
      );

      const csvFile = new File(["address,notes\n192.0.2.10,A"], "pool.csv", {
        type: "text/csv",
      });

      await act(async () => {
        await hookResult!.importFile(csvFile);
      });

      expect(hookResult?.jobId).toBe("job-no-idle-flash");
      expect(hookResult?.isImporting).toBe(true);
      expect(
        toIpImportJobState({
          jobId: hookResult!.jobId,
          job: hookResult!.job,
          isSubmitting: false,
          isPolling: hookResult!.isImporting,
          isCompleted: hookResult!.isCompleted,
          isFailed: hookResult!.isFailed,
          isTimedOut: hookResult!.isTimedOut,
          error: hookResult!.error,
        })
      ).toEqual({
        kind: "polling",
        job: { id: "job-no-idle-flash", status: "QUEUED", error: null },
      });

      await act(async () => {
        resolvePoll({
          id: "job-no-idle-flash",
          status: "COMPLETED",
          inserted: 1,
          skipped: 0,
          errors: [],
        });
      });

      await waitFor(() => expect(hookResult?.isCompleted).toBe(true));
    });
  });

  describe("API Error Unwrapping in Query Hooks", () => {
    it("surfaces AxiosError response.data.message in ip-error-state", async () => {
      vi.spyOn(ipApi, "fetchIpAddresses").mockRejectedValue(
        makeAxiosError(500, "Custom API error from global exception filter")
      );

      render(
        <QueryClientProvider client={queryClient}>
          <IpAddressesContainer Presenter={IpAddressesPresenter} />
        </QueryClientProvider>
      );

      const errorState = await screen.findByTestId("ip-error-state");
      expect(errorState.textContent).toContain("Custom API error from global exception filter");
      expect(errorState.textContent).not.toContain("Request failed with status code");
    });
  });
});
