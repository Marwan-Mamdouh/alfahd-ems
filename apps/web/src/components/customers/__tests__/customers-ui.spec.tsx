// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CustomerStatus } from "@alfahd/types";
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
      () =>
        new Promise<void>((resolve) => {
          resolveSubmit = resolve;
        })
    );

    render(<CustomerForm isOpen={true} mode="create" onClose={vi.fn()} onSubmit={onSubmit} />);

    // Explicitly verify M4 CRM fields are absent from M3a stub form
    expect(screen.queryByText(/الرقم القومي/)).toBeNull();
    expect(screen.queryByText(/باقة الاشتراك/)).toBeNull();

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
    expect(onSubmit).toHaveBeenCalledWith({
      name: "شركة الفهد التجريبية",
      phone: "01099887766",
      address: "القاهرة - مدينة نصر - شارع الطيران",
      gpsLat: null,
      gpsLng: null,
      status: CustomerStatus.ACTIVE,
    });
    expect(submitBtn.disabled).toBe(true);

    resolveSubmit();
    await waitFor(() => expect(submitBtn.disabled).toBe(false));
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
