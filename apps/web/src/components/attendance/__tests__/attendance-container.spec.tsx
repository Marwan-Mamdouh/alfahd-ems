// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Role } from "@alfahd/types";
import * as attendanceApi from "@/core/api/attendance";
import * as employeesApi from "@/core/api/employees";
import * as jobsApi from "@/core/api/jobs";
import type {
  AttendanceListItemDto,
  AttendanceListResponseDto,
  UserDto,
} from "@/core/api/types";
import type { AttendanceProps } from "@/phase2-handoff/interfaces";
import { AttendanceContainer } from "../attendance-container";
import { AttendancePresenter } from "../attendance-presenter";
import {
  buildAttendanceListQueryParams,
  buildEmployeeHistoryQueryParams,
  cairoDatetimeLocalToIso,
  deriveAttendanceCardTotals,
  isoToCairoDatetimeLocal,
  toAttendanceLoadState,
  validateAndSanitizeOverrideDto,
  validateReportDateRange,
} from "../attendance-adapters";

vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ children, open }: { children: React.ReactNode; open: boolean }) =>
    open ? <div data-slot="dialog">{children}</div> : null,
  DialogContent: ({ children }: { children: React.ReactNode }) => (
    <div data-slot="dialog-content">{children}</div>
  ),
  DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
  DialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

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

const makeItem = (overrides: Partial<AttendanceListItemDto> = {}): AttendanceListItemDto => ({
  id: "att-1",
  userId: "emp-1",
  employeeName: "Omar Ali",
  department: "TECHNICAL",
  workDate: "2026-11-10",
  checkInAt: "2026-11-10T07:30:00.000Z",
  checkOutAt: "2026-11-10T15:30:00.000Z",
  checkInDistanceM: 15,
  hoursWorked: 8,
  status: "LATE",
  overrideReason: null,
  overriddenBy: null,
  overriddenAt: null,
  ...overrides,
});

describe("AttendanceContainer, Controller, Adapters & Presenter (#71)", () => {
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

  const getOpenDialog = (): HTMLElement => {
    const dialog = document.querySelector('[data-slot="dialog"]');
    if (!(dialog instanceof HTMLElement)) throw new Error("expected open dialog");
    return dialog;
  };

  describe("Card Totals & Adapter Semantics", () => {
    it("derives card totals from filteredTotal and contextual totals without counting visible rows", () => {
      const response: Pick<AttendanceListResponseDto, "filteredTotal" | "totals"> = {
        filteredTotal: 42,
        totals: { total: 100, onTime: 58, late: 42 },
      };

      expect(deriveAttendanceCardTotals(response, undefined)).toEqual({
        total: 42,
        onTime: 58,
        late: 42,
      });

      expect(
        deriveAttendanceCardTotals({ filteredTotal: 58, totals: response.totals }, "ON_TIME")
      ).toEqual({
        total: 58,
        onTime: 58,
        late: 0,
      });

      expect(
        deriveAttendanceCardTotals({ filteredTotal: 42, totals: response.totals }, "LATE")
      ).toEqual({
        total: 42,
        onTime: 0,
        late: 42,
      });
    });

    it("keeps card totals invariant when changing pages with identical filters", async () => {
      vi.spyOn(employeesApi, "fetchEmployeeLookup").mockResolvedValue([]);
      const page1Item = makeItem({ id: "att-p1", status: "LATE" });
      const page2Item = makeItem({ id: "att-p2", status: "ON_TIME" });

      const listSpy = vi
        .spyOn(attendanceApi, "fetchAttendanceList")
        .mockImplementation(async (params) => {
          if (params?.page === 2) {
            return {
              items: [page2Item],
              page: 2,
              pageSize: 20,
              filteredTotal: 25,
              totals: { total: 25, onTime: 18, late: 7 },
            };
          }
          return {
            items: [page1Item],
            page: 1,
            pageSize: 20,
            filteredTotal: 25,
            totals: { total: 25, onTime: 18, late: 7 },
          };
        });

      render(
        <QueryClientProvider client={queryClient}>
          <AttendanceContainer Presenter={AttendancePresenter} />
        </QueryClientProvider>
      );

      await waitFor(() => expect(listSpy).toHaveBeenCalledTimes(1));
      await screen.findByText(/صفحة 1 من 2/);

      // Card values for 25 total, 18 on-time, 7 late (ar-EG numerals)
      const total25 = (25).toLocaleString("ar-EG");
      const onTime18 = (18).toLocaleString("ar-EG");
      const late7 = (7).toLocaleString("ar-EG");
      expect(screen.getAllByText(total25).length).toBeGreaterThan(0);
      expect(screen.getByText(onTime18)).toBeDefined();
      expect(screen.getByText(late7)).toBeDefined();

      // Navigate to page 2 -> card counts must stay identical
      fireEvent.click(screen.getByRole("button", { name: /التالي/ }));
      await waitFor(() => expect(listSpy).toHaveBeenCalledTimes(2));
      await screen.findByText(/صفحة 2 من 2/);

      expect(screen.getAllByText(total25).length).toBeGreaterThan(0);
      expect(screen.getByText(onTime18)).toBeDefined();
      expect(screen.getByText(late7)).toBeDefined();
    });

    it("omits department from employee history query params", () => {
      expect(
        buildAttendanceListQueryParams(
          {
            from: "2026-11-01",
            to: "2026-11-30",
            department: "TECHNICAL",
            status: "LATE",
            employeeId: "emp-1",
          },
          2,
          20
        )
      ).toEqual({
        from: "2026-11-01",
        to: "2026-11-30",
        department: "TECHNICAL",
        status: "LATE",
        employee_id: "emp-1",
        page: 2,
        pageSize: 20,
      });

      const historyParams = buildEmployeeHistoryQueryParams(
        "emp-1",
        { from: "2026-11-01", to: "2026-11-30", status: "ON_TIME" },
        1,
        20
      );
      expect(historyParams).toEqual({
        employee_id: "emp-1",
        from: "2026-11-01",
        to: "2026-11-30",
        status: "ON_TIME",
        page: 1,
        pageSize: 20,
      });
      expect("department" in historyParams).toBe(false);
    });

    it("converts Africa/Cairo datetime-local strings consistently regardless of browser timezone", () => {
      // 2026-11-10 in Cairo is EET (UTC+2, DST ended end of Oct)
      const local = isoToCairoDatetimeLocal("2026-11-10T07:30:00.000Z");
      expect(local).toBe("2026-11-10T09:30");
      expect(cairoDatetimeLocalToIso("2026-11-10T09:30")).toBe("2026-11-10T07:30:00.000Z");

      // 2026-07-15 in Cairo is EEST (UTC+3, DST active)
      const summerLocal = isoToCairoDatetimeLocal("2026-07-15T06:00:00.000Z");
      expect(summerLocal).toBe("2026-07-15T09:00");
      expect(cairoDatetimeLocalToIso("2026-07-15T09:00")).toBe("2026-07-15T06:00:00.000Z");
    });

    it("rejects non-ADMIN users via toAttendanceLoadState", () => {
      const state = toAttendanceLoadState({
        isAdmin: false,
        isLoading: false,
        isError: false,
        error: null,
        fallbackMessage: "Error",
        response: undefined,
        retry: () => {},
      });
      expect(state.kind).toBe("error");
    });
  });

  describe("Pagination, Combined Filters & Employee History Drill-Down", () => {
    it("resets page to 1 when filters change and blocks reversed date ranges without fetching", async () => {
      vi.spyOn(employeesApi, "fetchEmployeeLookup").mockResolvedValue([
        {
          id: "emp-1",
          name: "Omar Ali",
          role: Role.TECHNICIAN,
          status: "ACTIVE",
          isEligible: true,
          assignedWarehouseId: "wh-1",
        },
      ]);

      const listSpy = vi
        .spyOn(attendanceApi, "fetchAttendanceList")
        .mockResolvedValue({
          items: [makeItem()],
          page: 1,
          pageSize: 20,
          filteredTotal: 30,
          totals: { total: 30, onTime: 20, late: 10 },
        });

      render(
        <QueryClientProvider client={queryClient}>
          <AttendanceContainer Presenter={AttendancePresenter} />
        </QueryClientProvider>
      );

      await waitFor(() => expect(listSpy).toHaveBeenCalledTimes(1));

      // Go to page 2
      const nextPageBtn = await screen.findByRole("button", { name: /التالي/ });
      fireEvent.click(nextPageBtn);
      await waitFor(() => expect(listSpy).toHaveBeenLastCalledWith({ page: 2, pageSize: 20 }));

      // Change department filter -> resets page back to 1
      fireEvent.change(screen.getByLabelText("القسم"), {
        target: { value: "TECHNICAL" },
      });
      await waitFor(() =>
        expect(listSpy).toHaveBeenLastCalledWith({
          department: "TECHNICAL",
          page: 1,
          pageSize: 20,
        })
      );

      // Change status filter -> card totals reflect selected status using filteredTotal
      listSpy.mockResolvedValueOnce({
        items: [makeItem({ status: "LATE" })],
        page: 1,
        pageSize: 20,
        filteredTotal: 10,
        totals: { total: 30, onTime: 20, late: 10 },
      });
      fireEvent.change(screen.getByLabelText("حالة الحضور"), {
        target: { value: "LATE" },
      });
      await waitFor(() =>
        expect(listSpy).toHaveBeenLastCalledWith({
          department: "TECHNICAL",
          status: "LATE",
          page: 1,
          pageSize: 20,
        })
      );

      // Setting `from` alone triggers a valid query; then setting an earlier `to` makes the range invalid and must NOT fire a query
      fireEvent.change(screen.getByLabelText("من تاريخ"), {
        target: { value: "2026-11-20" },
      });
      await waitFor(() =>
        expect(listSpy).toHaveBeenLastCalledWith({
          department: "TECHNICAL",
          status: "LATE",
          from: "2026-11-20",
          page: 1,
          pageSize: 20,
        })
      );
      const callsBeforeInvalidRange = listSpy.mock.calls.length;
      fireEvent.change(screen.getByLabelText("إلى تاريخ"), {
        target: { value: "2026-11-10" },
      });
      expect(screen.getAllByRole("alert").length).toBeGreaterThan(0);
      expect(listSpy.mock.calls.length).toBe(callsBeforeInvalidRange);

      // Resetting filters clears all active filters, clears the alert, and returns to page 1
      fireEvent.click(screen.getByRole("button", { name: /مسح الفلاتر/ }));
      await waitFor(() => {
        expect((screen.getByLabelText("القسم") as HTMLSelectElement).value).toBe("");
        expect((screen.getByLabelText("حالة الحضور") as HTMLSelectElement).value).toBe("");
        expect((screen.getByLabelText("من تاريخ") as HTMLInputElement).value).toBe("");
        expect((screen.getByLabelText("إلى تاريخ") as HTMLInputElement).value).toBe("");
        expect(screen.queryByRole("alert")).toBeNull();
      });
    });

    it("drills down into employee history using employee_id without department filter and paginates server totals", async () => {
      vi.spyOn(employeesApi, "fetchEmployeeLookup").mockResolvedValue([]);
      const listSpy = vi
        .spyOn(attendanceApi, "fetchAttendanceList")
        .mockImplementation(async (params) => {
          if (params?.employee_id === "emp-1") {
            return {
              items: [makeItem({ id: "att-hist-1", userId: "emp-1", status: "ON_TIME" })],
              page: params.page ?? 1,
              pageSize: 20,
              filteredTotal: 22,
              totals: { total: 22, onTime: 19, late: 3 },
            };
          }
          return {
            items: [makeItem({ id: "att-list-1", userId: "emp-1", department: "TECHNICAL" })],
            page: 1,
            pageSize: 20,
            filteredTotal: 1,
            totals: { total: 1, onTime: 0, late: 1 },
          };
        });

      render(
        <QueryClientProvider client={queryClient}>
          <AttendanceContainer Presenter={AttendancePresenter} />
        </QueryClientProvider>
      );

      // Apply department filter on main list first
      await waitFor(() => expect(listSpy).toHaveBeenCalledTimes(1));
      fireEvent.change(screen.getByLabelText("القسم"), { target: { value: "TECHNICAL" } });
      await waitFor(() =>
        expect(listSpy).toHaveBeenLastCalledWith({
          department: "TECHNICAL",
          page: 1,
          pageSize: 20,
        })
      );

      // Click history button on row
      fireEvent.click(screen.getByRole("button", { name: "سجل Omar Ali" }));

      await waitFor(() => {
        const historyCall = listSpy.mock.calls.find(
          (call) => call[0]?.employee_id === "emp-1"
        );
        expect(historyCall).toBeDefined();
        expect(historyCall![0]?.department).toBeUndefined();
      });

      await screen.findByText("سجل حضور Omar Ali");
      // Server history totals (22, 19, 3) are displayed across pages, not visible row count (1)
      expect(screen.getAllByText((22).toLocaleString("ar-EG")).length).toBeGreaterThan(0);
      expect(screen.getByText((19).toLocaleString("ar-EG"))).toBeDefined();
      expect(screen.getByText((3).toLocaleString("ar-EG"))).toBeDefined();
      // History view has no department select
      expect(screen.queryByLabelText("القسم")).toBeNull();
    });
  });

  describe("Admin Override Mutations & Cross-View Invalidation", () => {
    it("requires nonblank overrideReason and chronological timestamps before calling API", () => {
      expect(
        validateAndSanitizeOverrideDto({
          status: "ON_TIME",
          overrideReason: "   ",
        }).error
      ).toContain("مطلوب");

      expect(
        validateAndSanitizeOverrideDto({
          checkInAt: "2026-11-10T16:00:00.000Z",
          checkOutAt: "2026-11-10T09:00:00.000Z",
          overrideReason: "Valid reason",
        }).error
      ).toContain("الانصراف");
    });

    it("retains user input on override API rejection and invalidates list + history on success", async () => {
      vi.spyOn(employeesApi, "fetchEmployeeLookup").mockResolvedValue([]);
      let overridden = false;
      vi.spyOn(attendanceApi, "fetchAttendanceList").mockImplementation(async (params) => {
        const item = makeItem({
          status: overridden ? "ON_TIME" : "LATE",
          overrideReason: overridden ? "Scanner outage" : null,
        });
        return {
          items: [item],
          page: params?.page ?? 1,
          pageSize: 20,
          filteredTotal: 1,
          totals: overridden
            ? { total: 1, onTime: 1, late: 0 }
            : { total: 1, onTime: 0, late: 1 },
        };
      });

      const overrideSpy = vi
        .spyOn(attendanceApi, "overrideAttendance")
        .mockRejectedValueOnce({
          isAxiosError: true,
          response: {
            status: 409,
            data: { statusCode: 409, message: "Attendance record already exists for that day" },
          },
        })
        .mockResolvedValueOnce({
          id: "att-1",
          workDate: "2026-11-10",
          checkInAt: "2026-11-10T07:30:00.000Z",
          checkInDistanceM: 15,
          checkOutAt: "2026-11-10T15:30:00.000Z",
          status: "ON_TIME",
          hoursWorked: 8,
          overrideReason: "Scanner outage",
          overriddenBy: "admin-1",
          overriddenAt: "2026-11-10T16:00:00.000Z",
        });

      render(
        <QueryClientProvider client={queryClient}>
          <AttendanceContainer Presenter={AttendancePresenter} />
        </QueryClientProvider>
      );

      await screen.findByText("Omar Ali");

      // Open override dialog
      fireEvent.click(screen.getByRole("button", { name: "تعديل سجل Omar Ali" }));
      const dialog = within(getOpenDialog());

      // Edit status and reason
      fireEvent.change(dialog.getByLabelText("حالة الحضور"), {
        target: { value: "ON_TIME" },
      });
      fireEvent.change(dialog.getByLabelText(/سبب التعديل الإداري/), {
        target: { value: "Scanner outage" },
      });

      // Attempt submit -> 409 failure keeps dialog open and preserves input
      fireEvent.click(dialog.getByRole("button", { name: "حفظ التعديل" }));
      await waitFor(() => expect(overrideSpy).toHaveBeenCalledTimes(1));

      const openAfterError = within(getOpenDialog());
      expect(openAfterError.getByRole("alert").textContent).toContain(
        "Attendance record already exists for that day"
      );
      expect(
        (openAfterError.getByLabelText(/سبب التعديل الإداري/) as HTMLTextAreaElement).value
      ).toBe("Scanner outage");
      expect((openAfterError.getByLabelText("حالة الحضور") as HTMLSelectElement).value).toBe(
        "ON_TIME"
      );

      // Retry submit -> succeeds, closes dialog, invalidates list & refreshes totals
      overridden = true;
      fireEvent.click(openAfterError.getByRole("button", { name: "حفظ التعديل" }));
      await waitFor(() => expect(overrideSpy).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(document.querySelector('[data-slot="dialog"]')).toBeNull());

      // Status-only override must NOT resend minute-truncated checkInAt/checkOutAt
      expect(overrideSpy).toHaveBeenLastCalledWith("att-1", {
        status: "ON_TIME",
        overrideReason: "Scanner outage",
      });

      await screen.findByText(/تعديل إداري: Scanner outage/);
    });

    it("sends edited Africa/Cairo timestamps when checkInAt or checkOutAt are changed in override dialog", async () => {
      vi.spyOn(employeesApi, "fetchEmployeeLookup").mockResolvedValue([]);
      vi.spyOn(attendanceApi, "fetchAttendanceList").mockResolvedValue({
        items: [makeItem()],
        page: 1,
        pageSize: 20,
        filteredTotal: 1,
        totals: { total: 1, onTime: 0, late: 1 },
      });

      const overrideSpy = vi.spyOn(attendanceApi, "overrideAttendance").mockResolvedValue({
        id: "att-1",
        workDate: "2026-11-10",
        checkInAt: "2026-11-10T06:45:00.000Z",
        checkInDistanceM: 15,
        checkOutAt: "2026-11-10T15:30:00.000Z",
        status: "ON_TIME",
        hoursWorked: 8.75,
        overrideReason: "Manual clock correction",
        overriddenBy: "admin-1",
        overriddenAt: "2026-11-10T16:00:00.000Z",
      });

      render(
        <QueryClientProvider client={queryClient}>
          <AttendanceContainer Presenter={AttendancePresenter} />
        </QueryClientProvider>
      );

      await screen.findByText("Omar Ali");
      fireEvent.click(screen.getByRole("button", { name: "تعديل سجل Omar Ali" }));
      const dialog = within(getOpenDialog());

      fireEvent.change(dialog.getByLabelText("حالة الحضور"), {
        target: { value: "ON_TIME" },
      });
      fireEvent.change(dialog.getByLabelText(/وقت الحضور/), {
        target: { value: "2026-11-10T08:45" },
      });
      fireEvent.change(dialog.getByLabelText(/سبب التعديل الإداري/), {
        target: { value: "Manual clock correction" },
      });

      fireEvent.click(dialog.getByRole("button", { name: "حفظ التعديل" }));
      await waitFor(() => expect(overrideSpy).toHaveBeenCalledTimes(1));

      expect(overrideSpy).toHaveBeenCalledWith("att-1", {
        status: "ON_TIME",
        checkInAt: "2026-11-10T06:45:00.000Z",
        overrideReason: "Manual clock correction",
      });
    });
  });

  describe("Report Export Lifecycle & Agreement with Corrected Record", () => {
    it("validates 1..366 day range for attendance report export", () => {
      expect(validateReportDateRange("", "2026-11-10")).toContain("يرجى تحديد");
      expect(validateReportDateRange("2026-11-20", "2026-11-10")).toContain("قبل أو مساوياً");
      expect(validateReportDateRange("2025-01-01", "2026-12-31")).toContain("366");
      expect(validateReportDateRange("2026-11-01", "2026-11-30")).toBeNull();
    });

    it("enqueues report after override, polls completion, and triggers authenticated download", async () => {
      vi.spyOn(employeesApi, "fetchEmployeeLookup").mockResolvedValue([]);
      let recordStatus: "LATE" | "ON_TIME" = "LATE";

      vi.spyOn(attendanceApi, "fetchAttendanceList").mockImplementation(async () => ({
        items: [
          makeItem({
            status: recordStatus,
            overrideReason: recordStatus === "ON_TIME" ? "Confirmed on time" : null,
          }),
        ],
        page: 1,
        pageSize: 20,
        filteredTotal: 1,
        totals:
          recordStatus === "ON_TIME"
            ? { total: 1, onTime: 1, late: 0 }
            : { total: 1, onTime: 0, late: 1 },
      }));

      vi.spyOn(attendanceApi, "overrideAttendance").mockImplementation(async () => {
        recordStatus = "ON_TIME";
        return {
          id: "att-1",
          workDate: "2026-11-10",
          checkInAt: "2026-11-10T07:30:00.000Z",
          checkInDistanceM: 15,
          checkOutAt: "2026-11-10T15:30:00.000Z",
          status: "ON_TIME",
          hoursWorked: 8,
          overrideReason: "Confirmed on time",
          overriddenBy: "admin-1",
          overriddenAt: "2026-11-10T16:00:00.000Z",
        };
      });

      const enqueueSpy = vi
        .spyOn(jobsApi, "enqueueAttendanceReport")
        .mockResolvedValue({ jobId: "job-att-123" });
      vi.spyOn(jobsApi, "fetchJobStatus").mockResolvedValue({
        id: "job-att-123",
        status: "COMPLETED",
        downloadUrl: "/jobs/job-att-123/download",
        error: null,
      });
      const downloadSpy = vi.spyOn(jobsApi, "downloadReportFile").mockResolvedValue(undefined);
      const windowOpenSpy = vi.spyOn(window, "open").mockImplementation(() => null);

      render(
        <QueryClientProvider client={queryClient}>
          <AttendanceContainer Presenter={AttendancePresenter} />
        </QueryClientProvider>
      );

      await screen.findByText("Omar Ali");

      // Override record first
      fireEvent.click(screen.getByRole("button", { name: "تعديل سجل Omar Ali" }));
      const overrideDialog = within(getOpenDialog());
      fireEvent.change(overrideDialog.getByLabelText("حالة الحضور"), {
        target: { value: "ON_TIME" },
      });
      fireEvent.change(overrideDialog.getByLabelText(/سبب التعديل الإداري/), {
        target: { value: "Confirmed on time" },
      });
      fireEvent.click(overrideDialog.getByRole("button", { name: "حفظ التعديل" }));
      await waitFor(() => expect(document.querySelector('[data-slot="dialog"]')).toBeNull());
      await screen.findByText(/تعديل إداري: Confirmed on time/);

      // Apply filter and export report
      fireEvent.change(screen.getByLabelText("من تاريخ"), { target: { value: "2026-11-01" } });
      fireEvent.change(screen.getByLabelText("إلى تاريخ"), { target: { value: "2026-11-30" } });

      fireEvent.click(screen.getByRole("button", { name: "تصدير تقرير الحضور" }));
      const exportDialog = within(getOpenDialog());
      fireEvent.click(exportDialog.getByRole("button", { name: "تجهيز التقرير" }));

      await waitFor(() =>
        expect(enqueueSpy).toHaveBeenCalledWith({
          from: "2026-11-01",
          to: "2026-11-30",
        })
      );

      // Completed state renders authenticated download button
      const downloadBtn = await exportDialog.findByRole("button", {
        name: /تحميل التقرير/,
      });
      fireEvent.click(downloadBtn);

      await waitFor(() =>
        expect(downloadSpy).toHaveBeenCalledWith(
          "/jobs/job-att-123/download",
          "attendance-2026-11-01-to-2026-11-30.xlsx"
        )
      );
      expect(windowOpenSpy).not.toHaveBeenCalled();
    });
  });

  it("renders non-blank SSR markup when AttendanceContainer is rendered directly", () => {
    let captured: AttendanceProps | null = null;
    function MockPresenter(props: AttendanceProps) {
      captured = props;
      return <div>attendance-shell</div>;
    }

    const html = renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <AttendanceContainer Presenter={MockPresenter} />
      </QueryClientProvider>
    );

    expect(html).toContain("attendance-shell");
    expect(captured).not.toBeNull();
    expect(captured!.capabilities).toEqual({ view: true, override: true, export: true });
    expect(captured!.data.kind).toBe("loading");
  });
});
