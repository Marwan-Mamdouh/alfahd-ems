// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RouterReportControl } from "../router-report-control";

afterEach(() => {
  cleanup();
});

describe("RouterReportControl Component (Admin-Only Export & Authenticated Download)", () => {
  it("defaults to deny (canExport=false) when capability is omitted", () => {
    const { container } = render(<RouterReportControl onExport={vi.fn()} />);

    expect((container.firstChild as HTMLElement).getAttribute("dir")).toBe("rtl");
    expect(
      screen.getByText("تصدير تقارير أجهزة الراوتر مقصور على مدير النظام (ADMIN) فقط.")
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "تصدير تقرير الراوترات" })).toBeNull();
  });

  it("triggers onExport only when canExport=true and callback exists, preventing duplicate clicks", async () => {
    let resolveExport!: () => void;
    const onExport = vi.fn(
      () =>
        new Promise<void>((res) => {
          resolveExport = res;
        })
    );

    const { rerender } = render(<RouterReportControl canExport={true} />);
    const unconfiguredBtn = screen.getByRole("button", {
      name: "تصدير تقرير الراوترات",
    }) as HTMLButtonElement;
    expect(unconfiguredBtn.disabled).toBe(true);

    rerender(<RouterReportControl canExport={true} onExport={onExport} />);
    const btn = screen.getByRole("button", { name: "تصدير تقرير الراوترات" });
    fireEvent.click(btn);
    fireEvent.click(btn);

    expect(onExport).toHaveBeenCalledTimes(1);
    expect(btn.hasAttribute("disabled")).toBe(true);

    resolveExport();
    await waitFor(() => {
      expect(btn.hasAttribute("disabled")).toBe(false);
    });
  });

  it("renders QUEUED and RUNNING states without fabricated progress percentages", () => {
    const { rerender } = render(
      <RouterReportControl canExport={true} job={{ id: "job-1", status: "QUEUED" }} />
    );

    expect(screen.getByText("طلب التصدير في طابور المعالجة (QUEUED)")).toBeTruthy();

    rerender(<RouterReportControl canExport={true} job={{ id: "job-1", status: "RUNNING" }} />);
    expect(screen.getByText("جاري تجهيز التقرير (RUNNING)...")).toBeTruthy();
    expect(screen.getByRole("progressbar")).toBeTruthy();
    expect(screen.queryByText(/%/)).toBeNull();
  });

  it("requires authorized onDownload callback for COMPLETED job and never renders bare anchor href", async () => {
    const onDownload = vi.fn().mockResolvedValue(undefined);

    const { container, rerender } = render(
      <RouterReportControl
        canExport={true}
        job={{ id: "job-1", status: "COMPLETED" }}
      />
    );

    expect(container.querySelector("a")).toBeNull();
    const disabledBtn = screen.getByRole("button", {
      name: /التحميل غير متاح/,
    }) as HTMLButtonElement;
    expect(disabledBtn.disabled).toBe(true);

    rerender(
      <RouterReportControl
        canExport={true}
        job={{ id: "job-1", status: "COMPLETED" }}
        onDownload={onDownload}
      />
    );

    expect(container.querySelector("a")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "تحميل التقرير" }));

    await waitFor(() => {
      expect(onDownload).toHaveBeenCalledWith({ id: "job-1", status: "COMPLETED" });
    });
  });

  it("surfaces errors from failed onDownload / onExport and supports FAILED retry & reset", async () => {
    const onDownload = vi.fn().mockRejectedValue(new Error("فشل التحميل المصادق عليه (403)"));
    const onExport = vi.fn().mockResolvedValue(undefined);
    const onReset = vi.fn();

    const { rerender } = render(
      <RouterReportControl
        canExport={true}
        job={{ id: "job-1", status: "COMPLETED" }}
        onDownload={onDownload}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "تحميل التقرير" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeTruthy();
    });
    expect(screen.getByText("فشل التحميل المصادق عليه (403)")).toBeTruthy();

    rerender(
      <RouterReportControl
        canExport={true}
        job={{ id: "job-1", status: "FAILED", error: "تجاوز المهلة" }}
        onExport={onExport}
        onReset={onReset}
      />
    );

    expect(screen.getByText("فشل تجهيز التقرير (FAILED)")).toBeTruthy();
    expect(screen.getByText("تجاوز المهلة")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "إعادة المحاولة" }));
    await waitFor(() => {
      expect(onExport).toHaveBeenCalledTimes(1);
    });

    fireEvent.click(screen.getByRole("button", { name: "إغلاق" }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});
