// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Role } from "@alfahd/types";
import * as employeesApi from "@/core/api/employees";
import * as warehousesApi from "@/core/api/warehouses";
import * as useEmployeesHooks from "@/core/query/use-employees";
import type { UserDto } from "@/core/api/types";
import { queryKeys } from "@/core/query/query-keys";
import type { EmployeeProps, EmployeeRow, Remote } from "@/phase2-handoff/interfaces";
import { EmployeesContainer } from "../employees-container";
import {
  EmployeesPresenter,
  adaptFiltersToLegacy,
  adaptLegacyFiltersToFilter,
  adaptRowToLegacy,
  type EmployeesPresenterProps,
} from "../employees-presenter";
import { EmployeeForm } from "../employee-form";
import { createMockEmployeeDto } from "@/test/factories/employee.factory";

vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ children, open }: { children: React.ReactNode; open: boolean }) =>
    open ? <div data-slot="dialog">{children}</div> : null,
  DialogContent: ({ children }: { children: React.ReactNode }) => (
    <div data-slot="dialog-content">{children}</div>
  ),
  DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
}));
import {
  MAX_EMPLOYEE_PHOTO_BYTES,
  adaptFormToCreateDto,
  adaptFormToUpdateDto,
  applyFilterChange,
  buildQueryParams,
  mapEmployeeToRow,
  sanitizeUpdateEmployeeDto,
  submitEmployeeFormWithHandlers,
  toMutationState,
  validateEmployeePhotoFile,
} from "../employee-adapters";
import { useEmployeeDetailController } from "../use-employees-controller";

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
  useAuthStore: (selector: (s: { user: UserDto | null }) => unknown) => selector(mockAuthState),
}));

describe("EmployeesContainer & Controller (#70)", () => {
  let queryClient: QueryClient;

  const mockEmployee = createMockEmployeeDto();

  afterEach(() => {
    cleanup();
    queryClient.clear();
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:http://localhost/mock-preview");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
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

  const createPresenterProps = (
    overrides: Partial<EmployeesPresenterProps> = {},
    handlers: {
      onCreate?: EmployeeProps["onCreate"];
      onUpdate?: EmployeeProps["onUpdate"];
      onStatus?: EmployeeProps["onStatus"];
      onPhoto?: EmployeeProps["onPhoto"];
    } = {}
  ): EmployeesPresenterProps => {
    const row = mapEmployeeToRow(mockEmployee, new Map([["wh-1", "Main Depot"]]));
    const warehouses = [{ id: "wh-1", name: "Main Depot" }];
    const onCreate = handlers.onCreate ?? vi.fn().mockResolvedValue(undefined);
    const onUpdate = handlers.onUpdate ?? vi.fn().mockResolvedValue(undefined);
    const onStatus = handlers.onStatus ?? vi.fn().mockResolvedValue(undefined);
    const onPhoto = handlers.onPhoto ?? vi.fn().mockResolvedValue(undefined);
    return {
      data: {
        kind: "ready",
        value: { items: [row], total: 1, page: 1, pageSize: 20 },
      },
      filter: { page: 1, pageSize: 20 },
      capabilities: { create: true, edit: true, changeStatus: true, uploadPhoto: true },
      onFilterChange: vi.fn(),
      onPageChange: vi.fn(),
      actions: {
        create: { pending: false, error: null, fieldErrors: {}, conflict: null },
        update: { pending: false, error: null, fieldErrors: {}, conflict: null },
        status: { pending: false, error: null, fieldErrors: {}, conflict: null },
        photo: { pending: false, error: null, conflict: null },
      },
      createdPhotoRetry: null,
      onCreate,
      onUpdate,
      onStatus,
      onPhoto,
      warehouses,
      warehouseLookup: { kind: "ready", value: warehouses },
      isFetching: false,
      detail: { kind: "ready", value: row },
      onOpenDetail: vi.fn(),
      onCloseDetail: vi.fn(),
      onSubmitForm: (values, employee) =>
        submitEmployeeFormWithHandlers(values, employee, {
          onCreate,
          onUpdate,
          onStatus,
          onPhoto,
        }),
      ...overrides,
    };
  };

  const renderPresenter = (props: EmployeesPresenterProps) =>
    render(
      <QueryClientProvider client={queryClient}>
        <EmployeesPresenter
          {...props}
          warehouses={[{ id: "wh-1", name: "Main Depot" }]}
        />
      </QueryClientProvider>
    );

  const getOpenDialog = (): HTMLElement => {
    const dialog = document.querySelector('[data-slot="dialog"]');
    if (!(dialog instanceof HTMLElement)) throw new Error("expected open dialog");
    return dialog;
  };

  it("maps EmployeeDto to EmployeeRow with resolved warehouseName and API-supplied photoUrl", () => {
    const warehouses = new Map([["wh-1", "Main Depot"]]);
    const rowWithoutUrl = mapEmployeeToRow(mockEmployee, warehouses);

    expect(rowWithoutUrl.warehouseName).toBe("Main Depot");
    expect(rowWithoutUrl.photoUrl).toBeNull();
    expect("profilePhotoKey" in rowWithoutUrl).toBe(false);

    const rowWithUrl = mapEmployeeToRow(
      { ...mockEmployee, photoUrl: "https://cdn.example.com/employees/emp-1.jpg" },
      warehouses
    );
    expect(rowWithUrl.photoUrl).toBe("https://cdn.example.com/employees/emp-1.jpg");
  });

  it("returns null warehouseName when assignedWarehouseId is absent or unresolved", () => {
    const warehouses = new Map<string, string>();
    expect(mapEmployeeToRow(mockEmployee, warehouses).warehouseName).toBeNull();
    expect(
      mapEmployeeToRow({ ...mockEmployee, assignedWarehouseId: null }, warehouses).warehouseName
    ).toBeNull();
  });

  it("strips immutable/unsupported edit fields (including hireDate) and status in sanitizeUpdateEmployeeDto", () => {
    const sanitized = sanitizeUpdateEmployeeDto({
      name: "Updated",
      department: "WAREHOUSE",
      phone: "01000000000",
      hireDate: "2026-05-01",
      assignedWarehouseId: "wh-2",
      email: "should-not-send@alfahd.local",
      role: Role.ADMIN,
      nationalId: "1234567890",
      status: "INACTIVE",
    });

    expect(sanitized).toEqual({
      name: "Updated",
      department: "WAREHOUSE",
      phone: "01000000000",
      assignedWarehouseId: "wh-2",
    });
    expect("hireDate" in sanitized).toBe(false);
    expect("email" in sanitized).toBe(false);
    expect("role" in sanitized).toBe(false);
    expect("nationalId" in sanitized).toBe(false);
    expect("status" in sanitized).toBe(false);
  });

  it("builds query params omitting blank search/filter values", () => {
    expect(
      buildQueryParams({
        q: "  ",
        role: undefined,
        department: "TECHNICAL",
        status: "ON_LEAVE",
        warehouse_id: "wh-1",
        page: 2,
        pageSize: 10,
      })
    ).toEqual({
      department: "TECHNICAL",
      status: "ON_LEAVE",
      warehouse_id: "wh-1",
      page: 2,
      pageSize: 10,
    });
  });

  it("maps Axios 409 conflict and generic errors to Mutation state without faking success", () => {
    const conflictErr = {
      isAxiosError: true,
      response: {
        status: 409,
        data: { statusCode: 409, message: "Duplicate email" },
      },
    };

    expect(toMutationState(false, true, conflictErr, "Fallback")).toEqual({
      pending: false,
      error: "Duplicate email",
      fieldErrors: {},
      conflict: "Duplicate email",
    });

    expect(toMutationState(false, false, null, "Fallback")).toEqual({
      pending: false,
      error: null,
      fieldErrors: {},
      conflict: null,
    });
  });

  it("passes EmployeeProps contract to a supplied F1 Presenter in loading state", () => {
    let capturedProps: EmployeeProps | null = null;
    function MockPresenter(props: EmployeeProps) {
      capturedProps = props;
      return <div data-testid="f1-presenter">employees</div>;
    }

    const html = renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <EmployeesContainer Presenter={MockPresenter} />
      </QueryClientProvider>
    );

    expect(html).toContain("employees");
    expect(capturedProps).not.toBeNull();
    expect(capturedProps!.capabilities).toEqual({
      create: true,
      edit: true,
      changeStatus: true,
      uploadPhoto: true,
    });
    expect(capturedProps!.data.kind).toBe("loading");
    expect(capturedProps!.filter).toEqual({ page: 1, pageSize: 20 });
  });

  it("renders EmployeesContainer with EmployeesPresenter for /employees (not blank)", () => {
    const html = renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <EmployeesContainer Presenter={EmployeesPresenter} />
      </QueryClientProvider>
    );
    expect(html).toContain("الموظفون");
    expect(html).toContain("إضافة موظف");
    expect(html).toContain("في إجازة");
    expect(html).toContain("كل المخازن");
  });

  it("adapts F1 rows, filters, and form payloads to legacy presentational components", () => {
    const row = mapEmployeeToRow(mockEmployee, new Map([["wh-1", "Main Depot"]]));
    const legacyRow = adaptRowToLegacy(row);
    expect(legacyRow.warehouseId).toBe("wh-1");
    expect(legacyRow.warehouseName).toBe("Main Depot");
    expect(legacyRow.status).toBe("ON_LEAVE");

    const legacyFilters = adaptFiltersToLegacy({
      q: "Omar",
      department: "TECHNICAL",
      role: Role.TECHNICIAN,
      status: "ON_LEAVE",
      warehouse_id: "wh-1",
      page: 2,
      pageSize: 20,
    });
    expect(legacyFilters).toEqual({
      search: "Omar",
      department: "TECHNICAL",
      role: Role.TECHNICIAN,
      status: "ON_LEAVE",
    });

    expect(
      adaptLegacyFiltersToFilter(
        { search: "Ali", department: "WAREHOUSE", role: "", status: "INACTIVE" },
        { page: 3, pageSize: 20, warehouse_id: "wh-1" }
      )
    ).toEqual({
      page: 3,
      pageSize: 20,
      warehouse_id: "wh-1",
      q: "Ali",
      department: "WAREHOUSE",
      role: undefined,
      status: "INACTIVE",
    });

    expect(
      adaptFormToCreateDto({
        name: "New",
        email: "new@alfahd.local",
        phone: "0100",
        department: "TECHNICAL",
        role: Role.TECHNICIAN,
        warehouseId: "wh-1",
        status: "ACTIVE",
        statusReason: "",
      })
    ).toEqual({
      name: "New",
      email: "new@alfahd.local",
      phone: "0100",
      department: "TECHNICAL",
      role: Role.TECHNICIAN,
      assignedWarehouseId: "wh-1",
    });

    expect(
      adaptFormToUpdateDto({
        name: "Updated",
        email: "ignored@alfahd.local",
        phone: "0100",
        department: "WAREHOUSE",
        role: Role.ADMIN,
        warehouseId: "wh-2",
        status: "INACTIVE",
        statusReason: "Left",
      })
    ).toEqual({
      name: "Updated",
      phone: "0100",
      department: "WAREHOUSE",
      assignedWarehouseId: "wh-2",
    });

    expect(
      adaptFormToUpdateDto({
        name: "Cleared",
        email: "ignored@alfahd.local",
        phone: "  ",
        department: "WAREHOUSE",
        role: Role.ADMIN,
        warehouseId: "",
        status: "ACTIVE",
        statusReason: "",
      })
    ).toEqual({
      name: "Cleared",
      phone: null,
      department: "WAREHOUSE",
      assignedWarehouseId: null,
    });
  });

  it("provides empty state when employee list is empty", () => {
    queryClient.setQueryData(queryKeys.employees.list({ page: 1, pageSize: 20 }), {
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
      totalPages: 0,
    });
    queryClient.setQueryData(queryKeys.warehouses.allOptions(), []);

    let capturedProps: EmployeeProps | null = null;
    function MockPresenter(props: EmployeeProps) {
      capturedProps = props;
      return null;
    }

    renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <EmployeesContainer Presenter={MockPresenter} />
      </QueryClientProvider>
    );
    expect(capturedProps!.data.kind).toBe("empty");
  });

  it("provides error state with retry callback when employee query fails", () => {
    const refetchSpy = vi.fn();
    vi.spyOn(useEmployeesHooks, "useEmployees").mockReturnValue({
      data: undefined,
      employees: [],
      total: 0,
      page: 1,
      pageSize: 20,
      totalPages: 0,
      isLoading: false,
      isFetching: false,
      isError: true,
      error: "Failed to load employees",
      refetch: refetchSpy as never,
    });
    queryClient.setQueryData(queryKeys.warehouses.allOptions(), []);

    let capturedProps: EmployeeProps | null = null;
    function MockPresenter(props: EmployeeProps) {
      capturedProps = props;
      return null;
    }

    renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <EmployeesContainer Presenter={MockPresenter} />
      </QueryClientProvider>
    );

    expect(capturedProps!.data.kind).toBe("error");
    if (capturedProps!.data.kind === "error") {
      expect(capturedProps!.data.message).toBe("Failed to load employees");
      capturedProps!.data.retry();
      expect(refetchSpy).toHaveBeenCalledTimes(1);
    }
  });

  it("provides ready state with resolved warehouse names and ON_LEAVE status", () => {
    queryClient.setQueryData(queryKeys.employees.list({ page: 1, pageSize: 20 }), {
      items: [mockEmployee],
      total: 1,
      page: 1,
      pageSize: 20,
      totalPages: 1,
    });
    queryClient.setQueryData(queryKeys.warehouses.allOptions(), [
      { id: "wh-1", name: "Main Depot" },
    ]);

    let capturedProps: EmployeeProps | null = null;
    function MockPresenter(props: EmployeeProps) {
      capturedProps = props;
      return null;
    }

    renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <EmployeesContainer Presenter={MockPresenter} />
      </QueryClientProvider>
    );

    expect(capturedProps!.data.kind).toBe("ready");
    if (capturedProps!.data.kind === "ready") {
      expect(capturedProps!.data.value.items[0].warehouseName).toBe("Main Depot");
      expect(capturedProps!.data.value.items[0].status).toBe("ON_LEAVE");
    }
  });

  it("executes create, update (stripping hireDate), and status mutations and rejects on failure", async () => {
    vi.spyOn(warehousesApi, "fetchWarehouses").mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      pageSize: 100,
      totalPages: 0,
    });
    const createSpy = vi
      .spyOn(employeesApi, "createEmployee")
      .mockResolvedValueOnce(mockEmployee)
      .mockRejectedValueOnce(new Error("Conflict: email exists"));
    const updateSpy = vi
      .spyOn(employeesApi, "updateEmployee")
      .mockResolvedValueOnce(mockEmployee)
      .mockRejectedValueOnce(new Error("Update failed"));
    const statusSpy = vi
      .spyOn(employeesApi, "updateEmployeeStatus")
      .mockResolvedValueOnce({ ...mockEmployee, status: "INACTIVE" })
      .mockRejectedValueOnce(new Error("Status transition failed"));

    let capturedProps: EmployeeProps | null = null;
    function MockPresenter(props: EmployeeProps) {
      capturedProps = props;
      return null;
    }

    renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <EmployeesContainer Presenter={MockPresenter} />
      </QueryClientProvider>
    );

    await capturedProps!.onCreate({
      name: "Omar Ali",
      email: "omar@alfahd.local",
      role: Role.TECHNICIAN,
      hireDate: "2026-01-15",
    });
    expect(createSpy).toHaveBeenCalledWith({
      name: "Omar Ali",
      email: "omar@alfahd.local",
      role: Role.TECHNICIAN,
      hireDate: "2026-01-15",
    });

    await expect(
      capturedProps!.onCreate({
        name: "Dup",
        email: "omar@alfahd.local",
        role: Role.TECHNICIAN,
      })
    ).rejects.toThrow("Conflict: email exists");

    await capturedProps!.onUpdate("emp-1", {
      name: "Omar Updated",
      hireDate: "2026-05-01",
      phone: "01000000000",
    } as Parameters<EmployeeProps["onUpdate"]>[1] & Record<string, unknown>);
    expect(updateSpy).toHaveBeenCalledWith("emp-1", {
      name: "Omar Updated",
      phone: "01000000000",
    });

    await expect(capturedProps!.onUpdate("emp-1", { name: "Fail" })).rejects.toThrow(
      "Update failed"
    );

    await capturedProps!.onStatus("emp-1", {
      status: "INACTIVE",
      reason: "Contract ended",
    });
    expect(statusSpy).toHaveBeenCalledWith("emp-1", {
      status: "INACTIVE",
      reason: "Contract ended",
    });

    await expect(
      capturedProps!.onStatus("emp-1", { status: "ON_LEAVE", reason: "Leave" })
    ).rejects.toThrow("Status transition failed");
  });

  it("resets page to 1 on filter change while preserving pageSize", () => {
    expect(
      applyFilterChange(
        { page: 4, pageSize: 50, status: "ACTIVE" },
        { page: 4, status: "ON_LEAVE", q: "Omar" }
      )
    ).toEqual({
      page: 1,
      pageSize: 50,
      status: "ON_LEAVE",
      q: "Omar",
    });
  });

  it("treats disabled non-admin query as error rather than empty list", () => {
    mockAuthState.user = {
      id: "tech-1",
      email: "tech@alfahd.local",
      role: Role.TECHNICIAN,
      isActive: true,
      createdAt: "2026-01-01T00:00:00Z",
    };

    let capturedProps: EmployeeProps | null = null;
    function MockPresenter(props: EmployeeProps) {
      capturedProps = props;
      return null;
    }

    renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <EmployeesContainer Presenter={MockPresenter} />
      </QueryClientProvider>
    );

    expect(capturedProps!.data.kind).toBe("error");
    expect(capturedProps!.capabilities).toEqual({
      create: false,
      edit: false,
      changeStatus: false,
      uploadPhoto: false,
    });
  });

  it("maps employee detail transport into Remote<EmployeeRow> via useEmployeeDetailController", () => {
    queryClient.setQueryData(queryKeys.employees.detail("emp-1"), mockEmployee);
    queryClient.setQueryData(queryKeys.warehouses.allOptions(), [
      { id: "wh-1", name: "Main Depot" },
    ]);

    const captured: { detail?: Remote<EmployeeRow> } = {};
    function DetailProbe() {
      captured.detail = useEmployeeDetailController(
        "emp-1",
        new Map([["wh-1", "Main Depot"]])
      );
      return null;
    }

    renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <DetailProbe />
      </QueryClientProvider>
    );

    expect(captured.detail).toBeDefined();
    expect(captured.detail?.kind).toBe("ready");
    if (captured.detail?.kind === "ready") {
      expect(captured.detail.value.warehouseName).toBe("Main Depot");
      expect(captured.detail.value.status).toBe("ON_LEAVE");
    }
  });

  it("disables immutable email and role fields in EmployeeForm edit mode", () => {
    const row = mapEmployeeToRow(mockEmployee, new Map([["wh-1", "Main Depot"]]));
    const html = renderToStaticMarkup(
      <EmployeeForm
        employee={adaptRowToLegacy(row)}
        warehouses={[{ id: "wh-1", name: "Main Depot" }]}
        onSubmit={async () => {}}
      />
    );

    expect(html).toMatch(/<input[^>]*id="employee-email"[^>]*disabled=""/);
    expect(html).toMatch(/<select[^>]*id="employee-role"[^>]*disabled=""/);
  });

  it("surfaces warehouse lookup failures with a retry instead of an empty option list", () => {
    const retry = vi.fn();
    renderPresenter(
      createPresenterProps({
        warehouseLookup: {
          kind: "error",
          message: "تعذر تحميل بيانات المخازن",
          retry,
        },
      })
    );

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("تعذر تحميل بيانات المخازن");
    fireEvent.click(within(alert).getByRole("button", { name: "إعادة المحاولة" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("opens the read-only detail view from the employee name and can switch to edit", async () => {
    const onOpenDetail = vi.fn();
    renderPresenter(createPresenterProps({ onOpenDetail }));

    fireEvent.click(screen.getByRole("button", { name: "تفاصيل Omar Ali" }));
    expect(onOpenDetail).toHaveBeenCalledWith("emp-1");

    const dialog = await screen.findByRole("heading", { name: "تفاصيل الموظف" });
    const detailDialog = dialog.closest('[data-slot="dialog"]');
    if (!(detailDialog instanceof HTMLElement)) throw new Error("expected detail dialog");

    expect(within(detailDialog).getByText("Omar Ali")).toBeDefined();
    expect(within(detailDialog).getByText("فني")).toBeDefined();
    expect(within(detailDialog).getByText("في إجازة")).toBeDefined();
    expect(within(detailDialog).getByText("Main Depot")).toBeDefined();

    fireEvent.click(
      within(detailDialog).getByRole("button", { name: "تعديل بيانات الموظف" })
    );
    expect(screen.getByLabelText(/اسم الموظف/)).toBeDefined();
  });

  it("keeps the create dialog open with typed input after a rejected write", async () => {
    const onCreate = vi
      .fn()
      .mockRejectedValue(new Error("البريد الإلكتروني مستخدم بالفعل"));
    renderPresenter(createPresenterProps({}, { onCreate }));

    fireEvent.click(screen.getByRole("button", { name: "إضافة موظف" }));
    const dialog = within(getOpenDialog());
    fireEvent.change(dialog.getByLabelText(/اسم الموظف/), {
      target: { value: "Tariq Typed" },
    });
    fireEvent.change(dialog.getByLabelText(/البريد الإلكتروني/), {
      target: { value: "tariq@alfahd.local" },
    });
    fireEvent.change(dialog.getByLabelText(/القسم/), {
      target: { value: "TECHNICAL" },
    });
    fireEvent.change(dialog.getByLabelText(/الدور/), {
      target: { value: Role.TECHNICIAN },
    });
    fireEvent.change(dialog.getByLabelText(/المخزن التابع له/), {
      target: { value: "wh-1" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "إضافة الموظف" }));

    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate).toHaveBeenCalledWith({
      name: "Tariq Typed",
      email: "tariq@alfahd.local",
      role: Role.TECHNICIAN,
      department: "TECHNICAL",
      phone: undefined,
      assignedWarehouseId: "wh-1",
    });
    const openDialog = within(getOpenDialog());
    expect(openDialog.getAllByText("إضافة موظف جديد").length).toBeGreaterThan(0);
    expect(openDialog.getByRole("alert").textContent).toContain(
      "البريد الإلكتروني مستخدم بالفعل"
    );
    expect((openDialog.getByLabelText(/اسم الموظف/) as HTMLInputElement).value).toBe(
      "Tariq Typed"
    );
    expect(
      (openDialog.getByLabelText(/البريد الإلكتروني/) as HTMLInputElement).value
    ).toBe("tariq@alfahd.local");
    expect(openDialog.queryByText("تم بنجاح")).toBeNull();
  });

  it("keeps the edit dialog open with typed input after a rejected update", async () => {
    const onUpdate = vi
      .fn()
      .mockRejectedValue(new Error("تعذر تحديث بيانات الموظف"));
    renderPresenter(createPresenterProps({}, { onUpdate }));

    const nameButton = screen.getByRole("button", { name: "تفاصيل Omar Ali" });
    const row = nameButton.closest("tr");
    if (!row) throw new Error("expected employee row");
    fireEvent.click(row);

    const dialog = within(getOpenDialog());
    fireEvent.change(dialog.getByLabelText(/اسم الموظف/), {
      target: { value: "Omar Edited" },
    });
    fireEvent.change(dialog.getByLabelText(/رقم الهاتف/), {
      target: { value: "" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "حفظ التعديلات" }));

    await waitFor(() =>
      expect(onUpdate).toHaveBeenCalledWith("emp-1", {
        name: "Omar Edited",
        department: "TECHNICAL",
        phone: null,
        assignedWarehouseId: "wh-1",
      })
    );
    const openDialog = within(getOpenDialog());
    expect(openDialog.getByRole("heading", { name: "تعديل بيانات الموظف" })).toBeDefined();
    expect(openDialog.getByRole("alert").textContent).toContain(
      "تعذر تحديث بيانات الموظف"
    );
    expect((openDialog.getByLabelText(/اسم الموظف/) as HTMLInputElement).value).toBe(
      "Omar Edited"
    );
    expect((openDialog.getByLabelText(/رقم الهاتف/) as HTMLInputElement).value).toBe("");
    expect(openDialog.queryByText("تم بنجاح")).toBeNull();
  });

  it("rejects combined metadata and status edits before any write", async () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    const onStatus = vi.fn().mockResolvedValue(undefined);
    renderPresenter(createPresenterProps({}, { onUpdate, onStatus }));

    const nameButton = screen.getByRole("button", { name: "تفاصيل Omar Ali" });
    const row = nameButton.closest("tr");
    if (!row) throw new Error("expected employee row");
    fireEvent.click(row);

    const dialog = within(getOpenDialog());
    fireEvent.change(dialog.getByLabelText(/اسم الموظف/), {
      target: { value: "Both Changed" },
    });
    fireEvent.change(dialog.getByLabelText(/الحالة/), {
      target: { value: "INACTIVE" },
    });
    fireEvent.change(dialog.getByLabelText(/سبب تغيير الحالة/), {
      target: { value: "Left" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "حفظ التعديلات" }));

    await waitFor(() =>
      expect(within(getOpenDialog()).getByRole("alert").textContent).toContain(
        "كلٌ على حدة"
      )
    );
    expect(onUpdate).not.toHaveBeenCalled();
    expect(onStatus).not.toHaveBeenCalled();
  });

  it("hides the status select in create mode", () => {
    renderPresenter(createPresenterProps());
    fireEvent.click(screen.getByRole("button", { name: "إضافة موظف" }));

    const dialog = within(getOpenDialog());
    expect(dialog.queryByLabelText(/الحالة/)).toBeNull();
  });

  it("clears stale mutation errors when opening, editing, or closing the modal", () => {
    const onClearErrors = vi.fn();
    renderPresenter(createPresenterProps({ onClearErrors }));

    fireEvent.click(screen.getByRole("button", { name: "إضافة موظف" }));
    expect(onClearErrors).toHaveBeenCalledTimes(1);

    const dialog = within(getOpenDialog());
    fireEvent.change(dialog.getByLabelText(/اسم الموظف/), { target: { value: "New" } });
    expect(onClearErrors).toHaveBeenCalledTimes(2);

    fireEvent.click(dialog.getByRole("button", { name: "إلغاء" }));
    expect(onClearErrors).toHaveBeenCalledTimes(3);
  });

  it("clears warehouse_id when resetting filters", () => {
    const onFilterChange = vi.fn();
    renderPresenter(
      createPresenterProps({
        filter: { page: 1, pageSize: 20, warehouse_id: "wh-1" },
        onFilterChange,
      })
    );

    fireEvent.click(screen.getByRole("button", { name: "مسح الفلاتر" }));
    expect(onFilterChange).toHaveBeenCalledWith({ page: 1, pageSize: 20 });
  });

  it("keeps ready state and total on an empty page > 1", () => {
    queryClient.setQueryData(queryKeys.employees.list({ page: 1, pageSize: 20 }), {
      items: [],
      total: 25,
      page: 2,
      pageSize: 20,
      totalPages: 2,
    });
    queryClient.setQueryData(queryKeys.warehouses.allOptions(), []);

    let capturedProps: EmployeeProps | null = null;
    function MockPresenter(props: EmployeeProps) {
      capturedProps = props;
      return null;
    }

    renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <EmployeesContainer Presenter={MockPresenter} />
      </QueryClientProvider>
    );
    expect(capturedProps!.data.kind).toBe("ready");
    if (capturedProps!.data.kind === "ready") {
      expect(capturedProps!.data.value.total).toBe(25);
      expect(capturedProps!.data.value.page).toBe(2);
    }
  });

  describe("Employee photo upload, validation, retry-after-create, and display (#73)", () => {
    const jpegFile = () =>
      new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], "avatar.jpg", {
        type: "image/jpeg",
      });
    const pngFile = () =>
      new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "avatar.png", {
        type: "image/png",
      });

    it("validates JPEG/PNG and 5 MiB limits client-side before upload", async () => {
      const uploadSpy = vi.spyOn(employeesApi, "uploadEmployeePhoto");

      const badType = new File([new Uint8Array([1, 2, 3])], "doc.pdf", {
        type: "application/pdf",
      });
      expect(validateEmployeePhotoFile(badType)).toContain("JPEG أو PNG");

      const tooLarge = new File(
        [new Uint8Array(MAX_EMPLOYEE_PHOTO_BYTES + 1)],
        "huge.jpg",
        { type: "image/jpeg" }
      );
      expect(validateEmployeePhotoFile(tooLarge)).toContain("5 ميجابايت");

      expect(validateEmployeePhotoFile(jpegFile())).toBeNull();
      expect(validateEmployeePhotoFile(pngFile())).toBeNull();

      queryClient.setQueryData(queryKeys.warehouses.allOptions(), []);
      queryClient.setQueryData(queryKeys.employees.list({ page: 1, pageSize: 20 }), {
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
        totalPages: 0,
      });

      let capturedProps: EmployeeProps | null = null;
      function MockPresenter(props: EmployeeProps) {
        capturedProps = props;
        return null;
      }

      render(
        <QueryClientProvider client={queryClient}>
          <EmployeesContainer Presenter={MockPresenter} />
        </QueryClientProvider>
      );

      await expect(capturedProps!.onPhoto("emp-1", badType)).rejects.toThrow("JPEG أو PNG");
      await expect(capturedProps!.onPhoto("emp-1", tooLarge)).rejects.toThrow("5 ميجابايت");
      expect(uploadSpy).not.toHaveBeenCalled();
    });

    it("uploads valid photo via onPhoto and refreshes employee query state", async () => {
      vi.spyOn(warehousesApi, "fetchWarehouses").mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        pageSize: 100,
        totalPages: 0,
      });
      const uploadSpy = vi
        .spyOn(employeesApi, "uploadEmployeePhoto")
        .mockResolvedValue({
          profilePhotoKey: "employees/photos/new-key",
          url: "https://cdn.example.com/employees/photos/new-key.png",
        });

      const listKey = queryKeys.employees.list({ page: 1, pageSize: 20 });
      queryClient.setQueryData(listKey, {
        items: [mockEmployee],
        total: 1,
        page: 1,
        pageSize: 20,
        totalPages: 1,
      });

      let capturedProps: EmployeeProps | null = null;
      function MockPresenter(props: EmployeeProps) {
        capturedProps = props;
        return null;
      }

      render(
        <QueryClientProvider client={queryClient}>
          <EmployeesContainer Presenter={MockPresenter} />
        </QueryClientProvider>
      );

      const file = pngFile();
      await capturedProps!.onPhoto("emp-1", file);
      expect(uploadSpy).toHaveBeenCalledWith("emp-1", file);
      expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
    });

    it("preserves created employee and retries only photo upload when initial upload fails", async () => {
      queryClient.setQueryData(queryKeys.warehouses.allOptions(), [
        {
          id: "wh-1",
          name: "Main Depot",
          address: "Cairo",
          latitude: 30,
          longitude: 31,
          geofenceRadiusMeters: 150,
          managerId: null,
          isActive: true,
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
        },
      ]);
      queryClient.setQueryData(queryKeys.employees.list({ page: 1, pageSize: 20 }), {
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
        totalPages: 0,
      });
      vi.spyOn(employeesApi, "fetchEmployees").mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
        totalPages: 0,
      });

      const createdDto = createMockEmployeeDto({ id: "created-emp-99", photoUrl: null });
      const createSpy = vi
        .spyOn(employeesApi, "createEmployee")
        .mockResolvedValueOnce(createdDto);
      const uploadSpy = vi
        .spyOn(employeesApi, "uploadEmployeePhoto")
        .mockRejectedValueOnce(new Error("Storage timeout"))
        .mockResolvedValueOnce({
          profilePhotoKey: "employees/photos/retry-key",
          url: "https://cdn.example.com/employees/photos/retry-key.jpg",
        });

      render(
        <QueryClientProvider client={queryClient}>
          <EmployeesContainer Presenter={EmployeesPresenter} />
        </QueryClientProvider>
      );

      fireEvent.click(screen.getByRole("button", { name: "إضافة موظف" }));
      const dialog = within(getOpenDialog());
      await dialog.findByRole("option", { name: "Main Depot" });

      fireEvent.change(dialog.getByLabelText(/اسم الموظف/), {
        target: { value: "Tariq Photo" },
      });
      fireEvent.change(dialog.getByLabelText(/البريد الإلكتروني/), {
        target: { value: "tariq.photo@alfahd.local" },
      });
      fireEvent.change(dialog.getByLabelText(/القسم/), {
        target: { value: "TECHNICAL" },
      });
      fireEvent.change(dialog.getByLabelText(/الدور/), {
        target: { value: Role.TECHNICIAN },
      });
      fireEvent.change(dialog.getByLabelText(/المخزن التابع له/), {
        target: { value: "wh-1" },
      });

      const fileInput = dialog.getByLabelText(/الصورة الشخصية/);
      fireEvent.change(fileInput, { target: { files: [jpegFile()] } });
      fireEvent.click(dialog.getByRole("button", { name: "إضافة الموظف" }));

      await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(uploadSpy).toHaveBeenCalledTimes(1));
      expect(uploadSpy).toHaveBeenCalledWith("created-emp-99", expect.any(File));

      const retryDialog = within(getOpenDialog());
      expect(retryDialog.getByRole("status").textContent).toContain("تم إنشاء حساب الموظف بنجاح");
      expect(retryDialog.getByRole("alert").textContent).toContain("Storage timeout");

      // Retry uploads ONLY the photo for the already-created employee
      fireEvent.click(retryDialog.getByRole("button", { name: "إعادة محاولة رفع الصورة" }));
      await waitFor(() => expect(uploadSpy).toHaveBeenCalledTimes(2));
      expect(createSpy).toHaveBeenCalledTimes(1);
      expect(uploadSpy).toHaveBeenLastCalledWith("created-emp-99", expect.any(File));
      await waitFor(() => expect(document.querySelector('[data-slot="dialog"]')).toBeNull());
    });

    it("rejects unsupported and oversized files in EmployeeForm without submitting", () => {
      const onSubmit = vi.fn();
      renderPresenter(createPresenterProps({}, { onCreate: onSubmit }));

      fireEvent.click(screen.getByRole("button", { name: "إضافة موظف" }));
      const dialog = within(getOpenDialog());
      const fileInput = dialog.getByLabelText(/الصورة الشخصية/);

      const invalidFile = new File(["not-img"], "bad.gif", { type: "image/gif" });
      fireEvent.change(fileInput, { target: { files: [invalidFile] } });
      expect(dialog.getByRole("alert").textContent).toContain("JPEG أو PNG");

      const oversizedFile = new File(
        [new Uint8Array(MAX_EMPLOYEE_PHOTO_BYTES + 1)],
        "big.png",
        { type: "image/png" }
      );
      fireEvent.change(fileInput, { target: { files: [oversizedFile] } });
      expect(dialog.getByRole("alert").textContent).toContain("5 ميجابايت");
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("renders persistent photoUrl, falls back on null or broken image, and updates when photoUrl changes", () => {
      const initialRow = mapEmployeeToRow(
        { ...mockEmployee, photoUrl: "https://cdn.example.com/emp-1-v1.jpg" },
        new Map([["wh-1", "Main Depot"]])
      );

      const { rerender } = render(
        <QueryClientProvider client={queryClient}>
          <EmployeesPresenter
            {...createPresenterProps({
              data: {
                kind: "ready",
                value: { items: [initialRow], total: 1, page: 1, pageSize: 20 },
              },
            })}
            warehouses={[{ id: "wh-1", name: "Main Depot" }]}
          />
        </QueryClientProvider>
      );

      const img = screen.getByRole("img", { name: "Omar Ali" }) as HTMLImageElement;
      expect(img.getAttribute("src")).toBe("https://cdn.example.com/emp-1-v1.jpg");

      // Broken image falls back honestly to placeholder
      fireEvent.error(img);
      expect(screen.queryByRole("img", { name: "Omar Ali" })).toBeNull();
      expect(screen.getByTestId("employee-photo-fallback")).toBeDefined();

      // Replacement photoUrl renders the updated image again
      const replacedRow = mapEmployeeToRow(
        { ...mockEmployee, photoUrl: "https://cdn.example.com/emp-1-v2.jpg" },
        new Map([["wh-1", "Main Depot"]])
      );
      rerender(
        <QueryClientProvider client={queryClient}>
          <EmployeesPresenter
            {...createPresenterProps({
              data: {
                kind: "ready",
                value: { items: [replacedRow], total: 1, page: 1, pageSize: 20 },
              },
            })}
            warehouses={[{ id: "wh-1", name: "Main Depot" }]}
          />
        </QueryClientProvider>
      );

      const replacedImg = screen.getByRole("img", { name: "Omar Ali" }) as HTMLImageElement;
      expect(replacedImg.getAttribute("src")).toBe("https://cdn.example.com/emp-1-v2.jpg");

      // Null photoUrl renders honest fallback
      const nullPhotoRow = mapEmployeeToRow(
        { ...mockEmployee, photoUrl: null },
        new Map([["wh-1", "Main Depot"]])
      );
      rerender(
        <QueryClientProvider client={queryClient}>
          <EmployeesPresenter
            {...createPresenterProps({
              data: {
                kind: "ready",
                value: { items: [nullPhotoRow], total: 1, page: 1, pageSize: 20 },
              },
            })}
            warehouses={[{ id: "wh-1", name: "Main Depot" }]}
          />
        </QueryClientProvider>
      );
      expect(screen.queryByRole("img", { name: "Omar Ali" })).toBeNull();
      expect(screen.getByTestId("employee-photo-fallback")).toBeDefined();
    });
  });
});
