// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Role } from "@alfahd/types";
import { EmployeePhotoDialog } from "../employee-photo-dialog";
import type { EmployeeRow } from "../types";

const baseEmployee: EmployeeRow = {
  id: "emp-1",
  name: "نادية كمال",
  email: "nadia@alfahd.local",
  role: Role.CS,
  department: "CUSTOMER_SERVICE",
  phone: null,
  nationalId: null,
  hireDate: null,
  status: "ACTIVE",
  assignedWarehouseId: null,
  warehouseName: null,
  photoUrl: "https://cdn.example.com/nadia.png",
  createdAt: "2025-01-01T00:00:00Z",
};

describe("EmployeePhotoDialog", () => {
  const OriginalURL = globalThis.URL;

  beforeEach(() => {
    vi.stubGlobal(
      "URL",
      Object.assign(class extends OriginalURL {}, {
        createObjectURL: vi.fn(() => "blob:http://localhost/photo-preview"),
        revokeObjectURL: vi.fn(),
      })
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows missing-file validation when submitting without a selected file", () => {
    const onUpload = vi.fn().mockResolvedValue(undefined);

    render(
      <EmployeePhotoDialog
        employee={baseEmployee}
        isOpen={true}
        onClose={vi.fn()}
        onUpload={onUpload}
      />
    );

    const submitBtn = screen.getByRole("button", { name: /حفظ ورفع الصورة/ });
    expect((submitBtn as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(submitBtn);
    expect(onUpload).not.toHaveBeenCalled();
    expect(screen.getByText("يرجى اختيار ملف صورة أولاً.")).toBeDefined();
  });

  it("renders photoUrl or honest placeholder and validates JPEG/PNG <= 5 MiB", () => {
    const { rerender } = render(
      <EmployeePhotoDialog
        employee={baseEmployee}
        isOpen={true}
        onClose={vi.fn()}
        onUpload={vi.fn()}
      />
    );

    const img = screen.getByRole("img", { name: "نادية كمال" }) as HTMLImageElement;
    expect(img.src).toBe("https://cdn.example.com/nadia.png");

    rerender(
      <EmployeePhotoDialog
        employee={{ ...baseEmployee, photoUrl: null }}
        isOpen={true}
        onClose={vi.fn()}
        onUpload={vi.fn()}
      />
    );
    expect(screen.getByTestId("employee-photo-placeholder")).toBeDefined();

    const fileInput = document.getElementById("photo-dialog-file-input") as HTMLInputElement;
    const webpFile = new File(["webp"], "bad.webp", { type: "image/webp" });
    fireEvent.change(fileInput, { target: { files: [webpFile] } });
    expect(screen.getByText(/JPEG أو PNG/)).toBeDefined();

    const bigFile = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "big.jpg", {
      type: "image/jpeg",
    });
    fireEvent.change(fileInput, { target: { files: [bigFile] } });
    expect(screen.getByText(/حجم الصورة يتجاوز الحد الأقصى المسموح به/)).toBeDefined();
  });

  it("handles Escape, focus trapping, double-submit prevention, and preserves selection on rejection", async () => {
    const onClose = vi.fn();
    let rejectUpload!: (err: Error) => void;
    const onUpload = vi.fn().mockImplementation(
      () =>
        new Promise<void>((_, reject) => {
          rejectUpload = reject;
        })
    );

    render(
      <EmployeePhotoDialog
        employee={baseEmployee}
        isOpen={true}
        onClose={onClose}
        onUpload={onUpload}
      />
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog.contains(document.activeElement)).toBe(true);

    const closeBtn = screen.getByRole("button", { name: "إغلاق" });
    const submitBtn = screen.getByRole("button", { name: /حفظ ورفع الصورة/ });
    submitBtn.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(closeBtn);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    const fileInput = document.getElementById("photo-dialog-file-input") as HTMLInputElement;
    const validFile = new File(["png"], "avatar.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    expect(onUpload).toHaveBeenCalledTimes(1);
    expect(onUpload).toHaveBeenCalledWith(validFile);

    rejectUpload(new Error("فشل رفع الصورة"));

    await waitFor(() => {
      expect(screen.getByText("فشل رفع الصورة")).toBeDefined();
    });

    expect(screen.getByRole("img", { name: "معاينة الصورة الجديدة" })).toBeDefined();
  });
});
