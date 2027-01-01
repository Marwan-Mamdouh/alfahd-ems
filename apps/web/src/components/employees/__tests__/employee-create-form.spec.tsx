// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Role } from "@alfahd/types";
import { EmployeeCreateForm } from "../employee-create-form";

describe("EmployeeCreateForm", () => {
  const warehouses = [{ id: "wh-1", name: "المخزن الرئيسي" }];
  const OriginalURL = globalThis.URL;

  beforeEach(() => {
    vi.stubGlobal(
      "URL",
      Object.assign(class extends OriginalURL {}, {
        createObjectURL: vi.fn(() => "blob:http://localhost/mock-preview"),
        revokeObjectURL: vi.fn(),
      })
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows accessible validation errors with aria-invalid and aria-describedby on invalid submit", async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined);

    render(<EmployeeCreateForm warehouses={warehouses} onCreate={onCreate} />);

    fireEvent.change(screen.getByLabelText(/الدور الوظيفي/), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText(/رقم الهاتف/), {
      target: { value: "01234567890123456789012345678901" },
    });
    fireEvent.change(screen.getByLabelText(/الرقم القومي/), { target: { value: "12345" } });

    fireEvent.click(screen.getByRole("button", { name: /إضافة الموظف/ }));

    expect(onCreate).not.toHaveBeenCalled();

    const nameInput = screen.getByLabelText(/الاسم الكامل/);
    expect(nameInput.getAttribute("aria-invalid")).toBe("true");
    expect(nameInput.getAttribute("aria-describedby")).toBe("create-emp-name-error");
    expect(screen.getByText("اسم الموظف مطلوب.")).toBeDefined();

    const emailInput = screen.getByLabelText(/البريد الإلكتروني/);
    expect(emailInput.getAttribute("aria-invalid")).toBe("true");
    expect(emailInput.getAttribute("aria-describedby")).toBe("create-emp-email-error");
    expect(screen.getByText("البريد الإلكتروني مطلوب.")).toBeDefined();

    const roleSelect = screen.getByLabelText(/الدور الوظيفي/);
    expect(roleSelect.getAttribute("aria-invalid")).toBe("true");
    expect(roleSelect.getAttribute("aria-describedby")).toBe("create-emp-role-error");
    expect(screen.getByText("يرجى تحديد دور الموظف.")).toBeDefined();

    const phoneInput = screen.getByLabelText(/رقم الهاتف/);
    expect(phoneInput.getAttribute("aria-invalid")).toBe("true");
    expect(phoneInput.getAttribute("aria-describedby")).toBe("create-emp-phone-error");
    expect(screen.getByText("رقم الهاتف يجب ألا يتجاوز 30 حرفاً/رقماً.")).toBeDefined();

    const nidInput = screen.getByLabelText(/الرقم القومي/);
    expect(nidInput.getAttribute("aria-invalid")).toBe("true");
    expect(nidInput.getAttribute("aria-describedby")).toBe("create-emp-nid-error");

    fireEvent.change(roleSelect, { target: { value: Role.TECHNICIAN } });
    fireEvent.click(screen.getByRole("button", { name: /إضافة الموظف/ }));
    const whSelect = screen.getByLabelText(/المخزن التابع له/);
    expect(whSelect.getAttribute("aria-invalid")).toBe("true");
    expect(whSelect.getAttribute("aria-describedby")).toBe("create-emp-wh-error");
  });

  it("rejects WebP and > 5 MiB photo files", () => {
    render(<EmployeeCreateForm warehouses={warehouses} onCreate={vi.fn()} />);

    const fileInput = document.getElementById("employee-photo-file") as HTMLInputElement;

    const webpFile = new File(["webp"], "avatar.webp", { type: "image/webp" });
    fireEvent.change(fileInput, { target: { files: [webpFile] } });
    expect(screen.getByText(/JPEG أو PNG/)).toBeDefined();

    const hugeFile = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "huge.png", {
      type: "image/png",
    });
    fireEvent.change(fileInput, { target: { files: [hugeFile] } });
    expect(screen.getByText(/حجم الصورة يتجاوز الحد الأقصى المسموح به/)).toBeDefined();
  });

  it("prevents double submission and preserves entered values when onCreate rejects", async () => {
    let rejectCreate!: (err: Error) => void;
    const onCreate = vi.fn().mockImplementation(
      () =>
        new Promise<void>((_, reject) => {
          rejectCreate = reject;
        })
    );

    render(<EmployeeCreateForm warehouses={warehouses} onCreate={onCreate} />);

    fireEvent.change(screen.getByLabelText(/الاسم الكامل/), {
      target: { value: "أحمد علي" },
    });
    fireEvent.change(screen.getByLabelText(/البريد الإلكتروني/), {
      target: { value: "ahmed@alfahd.local" },
    });
    fireEvent.change(screen.getByLabelText(/المخزن التابع له/), {
      target: { value: "wh-1" },
    });
    fireEvent.change(screen.getByLabelText(/الرقم القومي/), {
      target: { value: "29901011234567" },
    });

    const submitBtn = screen.getByRole("button", { name: /إضافة الموظف/ });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    expect(onCreate).toHaveBeenCalledTimes(1);

    rejectCreate(new Error("البريد الإلكتروني مستخدم بالفعل"));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("البريد الإلكتروني مستخدم بالفعل");
    });

    expect((screen.getByLabelText(/الاسم الكامل/) as HTMLInputElement).value).toBe("أحمد علي");
    expect((screen.getByLabelText(/البريد الإلكتروني/) as HTMLInputElement).value).toBe(
      "ahmed@alfahd.local"
    );
    expect((screen.getByLabelText(/الرقم القومي/) as HTMLInputElement).value).toBe(
      "29901011234567"
    );
  });

  it("retries photo upload via createdPhotoRetry without re-invoking onCreate", async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined);
    const onRetryUpload = vi.fn().mockResolvedValue(undefined);
    const onRetryDismiss = vi.fn();

    render(
      <EmployeeCreateForm
        warehouses={warehouses}
        onCreate={onCreate}
        createdPhotoRetry={{
          employeeId: "emp-99",
          action: { pending: false, error: "فشل الاتصال بخدمة الصور", conflict: null },
          onRetryUpload,
        }}
        onRetryDismiss={onRetryDismiss}
      />
    );

    expect(screen.getByText("فشل الاتصال بخدمة الصور")).toBeDefined();

    const retryInput = document.getElementById("employee-photo-retry-file") as HTMLInputElement;
    fireEvent.click(screen.getByRole("button", { name: /إعادة محاولة رفع الصورة/ }));
    expect(retryInput.getAttribute("aria-invalid")).toBe("true");
    expect(retryInput.getAttribute("aria-describedby")).toBe("create-retry-photo-error");

    const validFile = new File(["jpg"], "retry.jpg", { type: "image/jpeg" });
    fireEvent.change(retryInput, { target: { files: [validFile] } });

    fireEvent.click(screen.getByRole("button", { name: /إعادة محاولة رفع الصورة/ }));

    await waitFor(() => {
      expect(onRetryUpload).toHaveBeenCalledWith("emp-99", validFile);
    });
    expect(onCreate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /تخطي ومتابعة بدون صورة/ }));
    expect(onRetryDismiss).toHaveBeenCalledTimes(1);
  });
});
