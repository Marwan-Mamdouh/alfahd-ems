"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type RefObject } from "react";
import { Role } from "@alfahd/types";
import { validateEmployeePhotoFile } from "./employee-adapters";

export const SELECT_FIELD_CLASS =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none " +
  "focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";

export function validateEmployeeName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) {
    return "اسم الموظف مطلوب.";
  }
  if (trimmed.length > 255) {
    return "اسم الموظف يجب ألا يتجاوز 255 حرفاً.";
  }
  return null;
}

export function validateEmployeeEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) {
    return "البريد الإلكتروني مطلوب.";
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return "يرجى إدخال بريد إلكتروني صالح.";
  }
  return null;
}

export function validateEgyptianNationalId(nationalId: string): string | null {
  const trimmed = nationalId.trim();
  if (!trimmed) {
    return null;
  }
  if (!/^\d{14}$/.test(trimmed)) {
    return "الرقم القومي يجب أن يتكون من 14 رقماً.";
  }
  return null;
}

export function validateEmployeePhone(phone: string): string | null {
  const trimmed = phone.trim();
  if (trimmed.length > 30) {
    return "رقم الهاتف يجب ألا يتجاوز 30 حرفاً/رقماً.";
  }
  return null;
}

export function validateTechnicianWarehouse(
  role: Role | "",
  assignedWarehouseId: string
): string | null {
  if (role === Role.TECHNICIAN && !assignedWarehouseId.trim()) {
    return "المخزن التابع له إلزامي للفنيين الميدانيين.";
  }
  return null;
}

function revokeUrlSafe(url: string | null) {
  if (url && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
    URL.revokeObjectURL(url);
  }
}

function createUrlSafe(file: File): string | null {
  if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
    return URL.createObjectURL(file);
  }
  return null;
}

export function usePhotoSelection(fileInputRef?: RefObject<HTMLInputElement | null>) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  useEffect(() => {
    previewUrlRef.current = previewUrl;
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      revokeUrlSafe(previewUrlRef.current);
    };
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedFile(null);
    setPreviewUrl((prev) => {
      revokeUrlSafe(prev);
      return null;
    });
    if (fileInputRef?.current) {
      fileInputRef.current.value = "";
    }
    setError(null);
  }, [fileInputRef]);

  const handleFileChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const validationError = validateEmployeePhotoFile(file);
    if (validationError) {
      setError(validationError);
      event.target.value = "";
      return;
    }

    const nextUrl = createUrlSafe(file);
    setSelectedFile(file);
    setError(null);
    setPreviewUrl((prev) => {
      revokeUrlSafe(prev);
      return nextUrl;
    });
  }, []);

  return {
    selectedFile,
    previewUrl,
    error,
    setError,
    handleFileChange,
    clearSelection,
  };
}

const FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "[href]",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

export function useDialogA11y({
  isOpen,
  onClose,
  disabled = false,
  dialogRef,
}: {
  isOpen: boolean;
  onClose: () => void;
  disabled?: boolean;
  dialogRef: RefObject<HTMLElement | null>;
}) {
  const onCloseRef = useRef(onClose);
  const disabledRef = useRef(disabled);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);

  useEffect(() => {
    if (!isOpen) return;

    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const container = dialogRef.current;

    if (container) {
      const focusables = Array.from(
        container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      );
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        container.focus();
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (!disabledRef.current) {
          event.preventDefault();
          onCloseRef.current();
        }
        return;
      }

      if (event.key !== "Tab" || !dialogRef.current) return;

      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      );
      if (focusables.length === 0) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;

      if (event.shiftKey) {
        if (active === first || !dialogRef.current.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !dialogRef.current.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (previousFocus && previousFocus.isConnected) {
        previousFocus.focus();
      }
    };
  }, [isOpen, dialogRef]);
}
