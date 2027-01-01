// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReportJob } from "@/phase2-handoff/interfaces";
import { AttendanceExportDialog } from "../attendance-export-dialog";

vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ children, open }: { children: React.ReactNode; open: boolean }) =>
    open ? <div data-slot="dialog">{children}</div> : null,
  DialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
  DialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

describe("AttendanceExportDialog (Export Report Lifecycle)", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders nothing when open is false", () => {
    render(
      <AttendanceExportDialog
        open={false}
        initialFilter={{}}
        job={{ kind: "idle" }}
        pending={false}
        error={null}
        onStartExport={vi.fn()}
        onReset={vi.fn()}
        onClose={vi.fn()}
      />
    );

    expect(document.querySelector('[data-slot="dialog"]')).toBeNull();
  });

  it("validates missing dates, inverted range, and >366 day range before calling onStartExport", () => {
    const onStartExport = vi.fn().mockResolvedValue(undefined);

    render(
      <AttendanceExportDialog
        open={true}
        initialFilter={{}}
        job={{ kind: "idle" }}
        pending={false}
        error={null}
        onStartExport={onStartExport}
        onReset={vi.fn()}
        onClose={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "تجهيز التقرير" }));
    expect(screen.getByRole("alert").textContent).toContain(
      "يرجى تحديد تاريخ البداية وتاريخ النهاية"
    );
    expect(onStartExport).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/من تاريخ/), { target: { value: "2026-11-20" } });
    fireEvent.change(screen.getByLabelText(/إلى تاريخ/), { target: { value: "2026-11-10" } });
    fireEvent.click(screen.getByRole("button", { name: "تجهيز التقرير" }));
    expect(screen.getByRole("alert").textContent).toContain("قبل أو مساوياً");
    expect(onStartExport).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/من تاريخ/), { target: { value: "2025-01-01" } });
    fireEvent.change(screen.getByLabelText(/إلى تاريخ/), { target: { value: "2026-12-31" } });
    fireEvent.click(screen.getByRole("button", { name: "تجهيز التقرير" }));
    expect(screen.getByRole("alert").textContent).toContain("366");
    expect(onStartExport).not.toHaveBeenCalled();
  });

  it("submits valid filter range to onStartExport", async () => {
    const onStartExport = vi.fn().mockResolvedValue(undefined);

    render(
      <AttendanceExportDialog
        open={true}
        initialFilter={{ department: "TECHNICAL" }}
        job={{ kind: "idle" }}
        pending={false}
        error={null}
        onStartExport={onStartExport}
        onReset={vi.fn()}
        onClose={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText(/من تاريخ/), { target: { value: "2026-11-01" } });
    fireEvent.change(screen.getByLabelText(/إلى تاريخ/), { target: { value: "2026-11-30" } });
    fireEvent.click(screen.getByRole("button", { name: "تجهيز التقرير" }));

    await waitFor(() =>
      expect(onStartExport).toHaveBeenCalledWith({
        department: "TECHNICAL",
        from: "2026-11-01",
        to: "2026-11-30",
      })
    );
  });

  it("renders submitting, queued polling, and running polling states", () => {
    const { rerender } = render(
      <AttendanceExportDialog
        open={true}
        initialFilter={{}}
        job={{ kind: "submitting" }}
        pending={true}
        error={null}
        onStartExport={vi.fn()}
        onReset={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText("جارٍ إرسال طلب التقرير...")).toBeTruthy();

    rerender(
      <AttendanceExportDialog
        open={true}
        initialFilter={{}}
        job={{ kind: "polling", job: { id: "job-1", status: "QUEUED", error: null } }}
        pending={true}
        error={null}
        onStartExport={vi.fn()}
        onReset={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText("التقرير في قائمة الانتظار...")).toBeTruthy();

    rerender(
      <AttendanceExportDialog
        open={true}
        initialFilter={{}}
        job={{ kind: "polling", job: { id: "job-1", status: "RUNNING", error: null } }}
        pending={true}
        error={null}
        onStartExport={vi.fn()}
        onReset={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText("جارٍ إنشاء ملف التقرير...")).toBeTruthy();
  });

  it("uses authorized job.download.onDownload(job.job.id) on completion and hides button when canDownload is false", async () => {
    const onDownload = vi.fn().mockResolvedValue(undefined);
    const windowOpenSpy = vi.spyOn(window, "open").mockImplementation(() => null);

    const completeJob: ReportJob = {
      kind: "complete",
      job: { id: "job-123", status: "COMPLETED", error: null },
      download: {
        canDownload: true,
        action: { pending: false, error: null, conflict: null },
        onDownload,
      },
    };

    const { rerender } = render(
      <AttendanceExportDialog
        open={true}
        initialFilter={{}}
        job={completeJob}
        pending={false}
        error={null}
        onStartExport={vi.fn()}
        onReset={vi.fn()}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByText("تم تجهيز التقرير بنجاح.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /تحميل التقرير/ }));
    await waitFor(() => expect(onDownload).toHaveBeenCalledWith("job-123"));
    expect(windowOpenSpy).not.toHaveBeenCalled();

    rerender(
      <AttendanceExportDialog
        open={true}
        initialFilter={{}}
        job={{
          ...completeJob,
          download: {
            ...completeJob.download,
            canDownload: false,
            action: { pending: false, error: "تعذر تنزيل الملف", conflict: null },
          },
        }}
        pending={false}
        error={null}
        onStartExport={vi.fn()}
        onReset={vi.fn()}
        onClose={vi.fn()}
      />
    );

    expect(screen.queryByRole("button", { name: /تحميل التقرير/ })).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("تعذر تنزيل الملف");
  });

  it("renders error state and wires retry button to onReset", () => {
    const onReset = vi.fn();

    render(
      <AttendanceExportDialog
        open={true}
        initialFilter={{}}
        job={{ kind: "error", message: "فشل إنشاء تقرير الحضور." }}
        pending={false}
        error={null}
        onStartExport={vi.fn()}
        onReset={onReset}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByRole("alert").textContent).toContain("فشل إنشاء تقرير الحضور.");
    fireEvent.click(screen.getByRole("button", { name: "المحاولة مجدداً" }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it("handles onStartExport and job.download.onDownload rejections without unhandled errors", async () => {
    const onStartExport = vi.fn().mockRejectedValue(new Error("Export failed"));
    const onDownload = vi.fn().mockRejectedValue(new Error("Download failed"));

    const { rerender } = render(
      <AttendanceExportDialog
        open={true}
        initialFilter={{}}
        job={{ kind: "idle" }}
        pending={false}
        error={null}
        onStartExport={onStartExport}
        onReset={vi.fn()}
        onClose={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText(/من تاريخ/), { target: { value: "2026-11-01" } });
    fireEvent.change(screen.getByLabelText(/إلى تاريخ/), { target: { value: "2026-11-30" } });
    fireEvent.click(screen.getByRole("button", { name: "تجهيز التقرير" }));

    await waitFor(() => expect(onStartExport).toHaveBeenCalledTimes(1));

    rerender(
      <AttendanceExportDialog
        open={true}
        initialFilter={{}}
        job={{
          kind: "complete",
          job: { id: "job-123", status: "COMPLETED", error: null },
          download: {
            canDownload: true,
            action: { pending: false, error: null, conflict: null },
            onDownload,
          },
        }}
        pending={false}
        error={null}
        onStartExport={onStartExport}
        onReset={vi.fn()}
        onClose={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /تحميل التقرير/ }));
    await waitFor(() => expect(onDownload).toHaveBeenCalledWith("job-123"));
  });
});
