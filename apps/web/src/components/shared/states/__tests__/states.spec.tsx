// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { EmptyState, ErrorState, ForbiddenState, LoadingState, SuccessState } from "../index";

describe("Shared Accessible States (#88)", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders LoadingState with polite status and aria-busy", () => {
    render(<LoadingState label="جارٍ تحميل البيانات..." />);

    const status = screen.getByRole("status");
    expect(status.getAttribute("aria-busy")).toBe("true");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.textContent).toContain("جارٍ تحميل البيانات...");
  });

  it("renders ErrorState with alert role and invokes retry handler", () => {
    const onRetry = vi.fn();
    render(<ErrorState message="فشل تحميل السجلات" onRetry={onRetry} />);

    const alert = screen.getByRole("alert");
    expect(alert.getAttribute("aria-live")).toBe("assertive");
    expect(alert.textContent).toContain("فشل تحميل السجلات");

    fireEvent.click(screen.getByRole("button", { name: "إعادة المحاولة" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("renders EmptyState with status role", () => {
    render(<EmptyState title="لا توجد بيانات" description="جرّب تغيير عوامل التصفية" />);

    const status = screen.getByRole("status");
    expect(status.textContent).toContain("لا توجد بيانات");
    expect(status.textContent).toContain("جرّب تغيير عوامل التصفية");
  });

  it("renders ForbiddenState with alert role and optional action", () => {
    render(
      <ForbiddenState
        title="ممنوع الدخول"
        description="غير مصرح"
        action={<a href="/ip-management">رجوع</a>}
      />
    );

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("ممنوع الدخول");
    expect(screen.getByRole("link", { name: "رجوع" }).getAttribute("href")).toBe(
      "/ip-management"
    );
  });

  it("renders SuccessState with status role and dismiss button", () => {
    const onDismiss = vi.fn();
    render(
      <SuccessState
        title="تم الحفظ بنجاح"
        description="تم تحديث الصلاحيات"
        onDismiss={onDismiss}
      />
    );

    const status = screen.getByRole("status");
    expect(status.textContent).toContain("تم الحفظ بنجاح");
    expect(status.textContent).toContain("تم تحديث الصلاحيات");

    fireEvent.click(screen.getByRole("button", { name: "إغلاق" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
