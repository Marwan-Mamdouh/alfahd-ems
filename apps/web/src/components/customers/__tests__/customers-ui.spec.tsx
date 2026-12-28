// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CustomerStatus, type CreateCustomerDto } from "@alfahd/types";
import { PREVIEW_CUSTOMERS, PREVIEW_TICKETS } from "@/phase3-proposal/fixtures";
import { CustomerDetail } from "../customer-detail";
import { CustomerForm, validateCustomerStubForm } from "../customer-form";
import { CustomerTable } from "../customer-table";

afterEach(() => {
  cleanup();
});

describe("Customer Stub UI Components (M3a Proposal)", () => {
  it("renders loading, empty, error with retry, and populated CustomerTable", () => {
    const retry = vi.fn();
    const { rerender } = render(<CustomerTable data={{ kind: "loading" }} />);
    expect(screen.getByRole("status")).toBeDefined();

    rerender(<CustomerTable data={{ kind: "empty" }} />);
    expect(screen.getByText("لا يوجد عملاء مطابقون")).toBeDefined();
    expect(screen.queryByText(/M3a/i)).toBeNull();

    rerender(<CustomerTable data={{ kind: "error", message: "خطأ في الخادم", retry }} />);
    fireEvent.click(screen.getByRole("button", { name: /إعادة المحاولة/ }));
    expect(retry).toHaveBeenCalledTimes(1);

    const onViewDetail = vi.fn();
    rerender(
      <CustomerTable
        data={{
          kind: "ready",
          value: {
            items: PREVIEW_CUSTOMERS,
            total: PREVIEW_CUSTOMERS.length,
            page: 1,
            pageSize: 10,
          },
        }}
        capabilities={{ edit: true }}
        onViewDetail={onViewDetail}
        onEdit={vi.fn()}
      />
    );
    fireEvent.click(screen.getByTestId("customer-open-cust-101"));
    expect(onViewDetail).toHaveBeenCalledWith(PREVIEW_CUSTOMERS[0]);
  });

  it("validates M3a stub fields only (no M4 CRM fields) and prevents duplicate submit", async () => {
    expect(
      validateCustomerStubForm({
        name: "أ",
        phone: "123",
        address: "مصر",
        latText: "30.1",
        lngText: "",
      })
    ).toMatchObject({
      name: expect.any(String),
      phone: expect.any(String),
      address: expect.any(String),
      gpsLng: expect.any(String),
    });

    let resolveSubmit!: () => void;
    const onSubmit = vi.fn(
      (_values: CreateCustomerDto) =>
        new Promise<void>((resolve) => {
          resolveSubmit = resolve;
        })
    );

    render(<CustomerForm isOpen={true} mode="create" onClose={vi.fn()} onSubmit={onSubmit} />);

    // Explicitly verify M4 CRM fields are absent from M3a stub form
    expect(screen.queryByText(/الرقم القومي/)).toBeNull();
    expect(screen.queryByText(/باقة الاشتراك/)).toBeNull();
    // Coordinate labels should not leak internal milestone tokens
    expect(screen.getByLabelText("خط العرض (اختياري)")).toBeDefined();
    expect(screen.getByLabelText("خط الطول (اختياري)")).toBeDefined();
    expect(screen.queryByText(/M3a/i)).toBeNull();
    // Create mode must NOT render the status selector (frozen CreateCustomerDto has no status)
    expect(screen.queryByTestId("customer-status-select")).toBeNull();

    fireEvent.change(screen.getByTestId("customer-name-input"), {
      target: { value: "شركة الفهد التجريبية" },
    });
    fireEvent.change(screen.getByTestId("customer-phone-input"), {
      target: { value: "01099887766" },
    });
    fireEvent.change(screen.getByTestId("customer-address-input"), {
      target: { value: "القاهرة - مدينة نصر - شارع الطيران" },
    });

    const submitBtn = screen.getByTestId("customer-form-submit-btn") as HTMLButtonElement;
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const submittedPayload = onSubmit.mock.calls[0][0];
    expect(submittedPayload).toEqual({
      name: "شركة الفهد التجريبية",
      phone: "01099887766",
      address: "القاهرة - مدينة نصر - شارع الطيران",
      gpsLat: null,
      gpsLng: null,
    });
    expect("status" in submittedPayload).toBe(false);
    expect(submitBtn.disabled).toBe(true);

    resolveSubmit();
    await waitFor(() => expect(submitBtn.disabled).toBe(false));
  });

  it("supports edit mode status selector and submits selected status per UpdateCustomerDto", async () => {
    const onSubmit = vi.fn(async () => {});

    render(
      <CustomerForm
        isOpen={true}
        mode="edit"
        initialValues={{
          name: "شركة النور للتجارة",
          phone: "01012345678",
          address: "مدينة نصر - شارع عباس العقاد",
          gpsLat: 30.0561,
          gpsLng: 31.3301,
          status: CustomerStatus.ACTIVE,
        }}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />
    );

    const statusSelect = screen.getByTestId("customer-status-select") as HTMLSelectElement;
    expect(statusSelect.value).toBe(CustomerStatus.ACTIVE);

    fireEvent.change(statusSelect, { target: { value: CustomerStatus.SUSPENDED } });
    fireEvent.click(screen.getByTestId("customer-form-submit-btn"));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({
      name: "شركة النور للتجارة",
      phone: "01012345678",
      address: "مدينة نصر - شارع عباس العقاد",
      gpsLat: 30.0561,
      gpsLng: 31.3301,
      status: CustomerStatus.SUSPENDED,
    });
  });

  it("honors ActionState pending and error props and preserves values on submission failure", async () => {
    const onSubmit = vi.fn(async () => {
      throw new Error("فشل حفظ العميل من الخادم");
    });

    const { rerender } = render(
      <CustomerForm
        isOpen={true}
        mode="create"
        action={{ pending: true, error: null }}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />
    );

    const submitBtn = screen.getByTestId("customer-form-submit-btn") as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);
    expect((screen.getByTestId("customer-name-input") as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(submitBtn);
    expect(onSubmit).not.toHaveBeenCalled();

    rerender(
      <CustomerForm
        isOpen={true}
        mode="create"
        action={{ pending: false, error: "خطأ صلاحيات من الخادم" }}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />
    );
    expect(screen.getByTestId("customer-form-error").textContent).toContain(
      "خطأ صلاحيات من الخادم"
    );

    rerender(
      <CustomerForm
        isOpen={true}
        mode="create"
        action={undefined}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />
    );
    fireEvent.change(screen.getByTestId("customer-name-input"), {
      target: { value: "عميل محفوظ عند الفشل" },
    });
    fireEvent.change(screen.getByTestId("customer-phone-input"), {
      target: { value: "01022334455" },
    });
    fireEvent.change(screen.getByTestId("customer-address-input"), {
      target: { value: "الجيزة - الدقي - شارع التحرير" },
    });
    fireEvent.click(screen.getByTestId("customer-form-submit-btn"));

    await waitFor(() =>
      expect(screen.getByTestId("customer-form-error").textContent).toContain(
        "فشل حفظ العميل من الخادم"
      )
    );
    expect((screen.getByTestId("customer-name-input") as HTMLInputElement).value).toBe(
      "عميل محفوظ عند الفشل"
    );
    expect((screen.getByTestId("customer-phone-input") as HTMLInputElement).value).toBe(
      "01022334455"
    );
    expect((screen.getByTestId("customer-address-input") as HTMLInputElement).value).toBe(
      "الجيزة - الدقي - شارع التحرير"
    );
  });

  it("renders M3a/M4 boundary banner and linked tickets on CustomerDetail", () => {
    render(
      <CustomerDetail
        data={{ kind: "ready", value: PREVIEW_CUSTOMERS[0] }}
        linkedTickets={[PREVIEW_TICKETS[0]]}
        capabilities={{ edit: true }}
        onBack={vi.fn()}
        onEdit={vi.fn()}
      />
    );

    expect(screen.getByTestId("customer-m3a-boundary-banner")).toBeDefined();
    expect(screen.getByTestId("customer-m3a-boundary-banner").textContent).not.toContain("PLAN.md");
    expect(screen.getByText("TCK-20261208-0001")).toBeDefined();
  });

  it("prioritizes ActionState.conflict (409) over error without duplicating messages and preserves form values", async () => {
    const { rerender } = render(
      <CustomerForm
        isOpen={true}
        mode="create"
        action={{
          pending: false,
          conflict: "رقم الهاتف مسجل لعميل آخر بالفعل",
          error: "خطأ عام لا يجب عرضه",
        }}
        onClose={vi.fn()}
        onSubmit={vi.fn(async () => {})}
      />
    );

    const banner = screen.getByTestId("customer-form-error");
    expect(banner.getAttribute("data-variant")).toBe("conflict");
    expect(banner.textContent).toContain("رقم الهاتف مسجل لعميل آخر بالفعل");
    expect(banner.textContent).not.toContain("خطأ عام لا يجب عرضه");

    // Whitespace conflict falls back cleanly to generic error
    rerender(
      <CustomerForm
        isOpen={true}
        mode="create"
        action={{
          pending: false,
          conflict: "   ",
          error: "خطأ صلاحيات",
        }}
        onClose={vi.fn()}
        onSubmit={vi.fn(async () => {})}
      />
    );
    expect(screen.getByTestId("customer-form-error").getAttribute("data-variant")).toBe("error");
    expect(screen.getByTestId("customer-form-error").textContent).toContain("خطأ صلاحيات");
  });

  it("resets CustomerForm state across close/reopen, mode switch, and target change without an external key", async () => {
    const onSubmitCreate = vi.fn(async () => {
      throw new Error("فشل مؤقت من الخادم");
    });

    const { rerender } = render(
      <CustomerForm isOpen={true} mode="create" onClose={vi.fn()} onSubmit={onSubmitCreate} />
    );

    fireEvent.change(screen.getByTestId("customer-name-input"), {
      target: { value: "عميل مؤقت" },
    });
    fireEvent.change(screen.getByTestId("customer-phone-input"), {
      target: { value: "01011223344" },
    });
    fireEvent.change(screen.getByTestId("customer-address-input"), {
      target: { value: "القاهرة - المعادي - شارع 9" },
    });
    fireEvent.click(screen.getByTestId("customer-form-submit-btn"));
    await waitFor(() =>
      expect(screen.getByTestId("customer-form-error").textContent).toContain("فشل مؤقت من الخادم")
    );

    // Ordinary rerender with updated action preserves typed input
    rerender(
      <CustomerForm
        isOpen={true}
        mode="create"
        action={{ pending: false, error: null, conflict: "تعارض بيانات" }}
        onClose={vi.fn()}
        onSubmit={onSubmitCreate}
      />
    );
    expect((screen.getByTestId("customer-name-input") as HTMLInputElement).value).toBe("عميل مؤقت");

    // Close and reopen clears stale values and local errors
    rerender(
      <CustomerForm isOpen={false} mode="create" onClose={vi.fn()} onSubmit={onSubmitCreate} />
    );
    rerender(
      <CustomerForm isOpen={true} mode="create" onClose={vi.fn()} onSubmit={onSubmitCreate} />
    );
    expect((screen.getByTestId("customer-name-input") as HTMLInputElement).value).toBe("");
    expect(screen.queryByTestId("customer-form-error")).toBeNull();

    // Switch mode from create -> edit with customer A, then edit customer B
    const customerA = PREVIEW_CUSTOMERS[0];
    const customerB = PREVIEW_CUSTOMERS[1];
    rerender(
      <CustomerForm
        isOpen={true}
        mode="edit"
        initialValues={{
          name: customerA.name,
          phone: customerA.phone,
          address: customerA.address,
          gpsLat: customerA.gpsLat,
          gpsLng: customerA.gpsLng,
          status: customerA.status,
        }}
        onClose={vi.fn()}
        onSubmit={vi.fn(async () => {})}
      />
    );
    expect((screen.getByTestId("customer-name-input") as HTMLInputElement).value).toBe(
      customerA.name
    );

    rerender(
      <CustomerForm
        isOpen={true}
        mode="edit"
        initialValues={{
          name: customerB.name,
          phone: customerB.phone,
          address: customerB.address,
          gpsLat: customerB.gpsLat,
          gpsLng: customerB.gpsLng,
          status: customerB.status,
        }}
        onClose={vi.fn()}
        onSubmit={vi.fn(async () => {})}
      />
    );
    expect((screen.getByTestId("customer-name-input") as HTMLInputElement).value).toBe(
      customerB.name
    );
  });
});
