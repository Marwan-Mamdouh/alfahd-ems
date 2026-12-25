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
    expect(screen.getByText("TCK-20261208-0001")).toBeDefined();
  });
});
