"use client";

import { useRef, useState, type FormEvent } from "react";
import { AlertCircle, AlertTriangle, Loader2, Save, X } from "lucide-react";
import { CustomerStatus, type CreateCustomerDto } from "@alfahd/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ActionState, CustomerStubFormValues } from "@/phase3-proposal/contracts";
import { customerStatusLabel } from "./customer-status-badge";

interface CustomerFormBaseProps {
  isOpen: boolean;
  action?: ActionState;
  onClose: () => void;
}

export interface CustomerCreateFormProps extends CustomerFormBaseProps {
  mode: "create";
  initialValues?: Partial<CreateCustomerDto>;
  onSubmit: (values: CreateCustomerDto) => Promise<void>;
}

export interface CustomerEditFormProps extends CustomerFormBaseProps {
  mode: "edit";
  initialValues?: CustomerStubFormValues;
  onSubmit: (values: CustomerStubFormValues) => Promise<void>;
}

export type CustomerFormProps = CustomerCreateFormProps | CustomerEditFormProps;

const CUSTOMER_STATUS_VALUES: readonly CustomerStatus[] = [
  CustomerStatus.ACTIVE,
  CustomerStatus.SUSPENDED,
  CustomerStatus.INACTIVE,
];

export function validateCustomerStubForm(values: {
  name: string;
  phone: string;
  address: string;
  latText: string;
  lngText: string;
}): Partial<Record<"name" | "phone" | "address" | "gpsLat" | "gpsLng", string>> {
  const errors: Partial<Record<"name" | "phone" | "address" | "gpsLat" | "gpsLng", string>> = {};

  if (values.name.trim().length < 2) {
    errors.name = "اسم العميل مطلوب ولا يقل عن حرفين.";
  }
  const phoneDigits = values.phone.trim();
  if (phoneDigits.length < 7 || phoneDigits.length > 50) {
    errors.phone = "رقم الهاتف مطلوب (من 7 إلى 50 حرفاً).";
  }
  if (values.address.trim().length < 5) {
    errors.address = "العنوان مطلوب ولا يقل عن 5 أحرف.";
  }

  const hasLat = values.latText.trim() !== "";
  const hasLng = values.lngText.trim() !== "";

  if (hasLat !== hasLng) {
    if (!hasLat) errors.gpsLat = "يرجى إدخال خط العرض مع خط الطول معاً.";
    if (!hasLng) errors.gpsLng = "يرجى إدخال خط الطول مع خط العرض معاً.";
  } else if (hasLat && hasLng) {
    const lat = Number(values.latText);
    const lng = Number(values.lngText);
    if (Number.isNaN(lat) || lat < -90 || lat > 90) {
      errors.gpsLat = "خط العرض يجب أن يكون بين -90 و 90.";
    }
    if (Number.isNaN(lng) || lng < -180 || lng > 180) {
      errors.gpsLng = "خط الطول يجب أن يكون بين -180 و 180.";
    }
  }

  return errors;
}

export function CustomerForm(props: CustomerFormProps) {
  if (!props.isOpen) return null;

  const init = props.initialValues;
  const statusKey =
    props.mode === "edit" ? (props.initialValues?.status ?? CustomerStatus.ACTIVE) : "";
  const formKey = [
    props.mode,
    init?.name ?? "",
    init?.phone ?? "",
    init?.address ?? "",
    init?.gpsLat ?? "",
    init?.gpsLng ?? "",
    statusKey,
  ].join("\0");

  return <CustomerFormBody key={formKey} {...props} />;
}

function CustomerFormBody(props: CustomerFormProps) {
  const { isOpen, mode, initialValues, action, onClose } = props;
  const [name, setName] = useState(initialValues?.name ?? "");
  const [phone, setPhone] = useState(initialValues?.phone ?? "");
  const [address, setAddress] = useState(initialValues?.address ?? "");
  const [latText, setLatText] = useState(
    initialValues?.gpsLat !== null && initialValues?.gpsLat !== undefined
      ? String(initialValues.gpsLat)
      : ""
  );
  const [lngText, setLngText] = useState(
    initialValues?.gpsLng !== null && initialValues?.gpsLng !== undefined
      ? String(initialValues.gpsLng)
      : ""
  );
  const [status, setStatus] = useState<CustomerStatus>(
    mode === "edit" ? (initialValues?.status ?? CustomerStatus.ACTIVE) : CustomerStatus.ACTIVE
  );
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<"name" | "phone" | "address" | "gpsLat" | "gpsLng", string>>
  >({});
  const [localPending, setLocalPending] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const busy = Boolean(action?.pending) || localPending;
  const conflictMessage = action?.conflict?.trim() || null;
  const activeError = conflictMessage || action?.error?.trim() || localError;
  const isConflict = Boolean(conflictMessage);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy || submittingRef.current) return;

    const errors = validateCustomerStubForm({
      name,
      phone,
      address,
      latText,
      lngText,
    });
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    const gpsLat = latText.trim() !== "" ? Number(latText.trim()) : null;
    const gpsLng = lngText.trim() !== "" ? Number(lngText.trim()) : null;

    const basePayload: CreateCustomerDto = {
      name: name.trim(),
      phone: phone.trim(),
      address: address.trim(),
      gpsLat,
      gpsLng,
    };

    try {
      submittingRef.current = true;
      setLocalPending(true);
      setLocalError(null);
      if (props.mode === "create") {
        await props.onSubmit(basePayload);
      } else {
        await props.onSubmit({
          ...basePayload,
          status,
        });
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "تعذر حفظ بيانات العميل المبدئية.");
    } finally {
      submittingRef.current = false;
      setLocalPending(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent dir="rtl" className="max-w-lg rounded-2xl" data-testid="customer-form-dialog">
        <DialogHeader className="text-start sm:text-start">
          <DialogTitle>{mode === "create" ? "إضافة عميل جديد" : "تعديل بيانات العميل"}</DialogTitle>
          <DialogDescription>
            {mode === "create"
              ? "يقتصر التسجيل المبدئي على الاسم والهاتف والعنوان والإحداثيات فقط؛ وتُعيَّن الحالة الافتراضية «نشط» تلقائياً."
              : "تقتصر بيانات العميل المبدئية على الاسم والهاتف والعنوان والإحداثيات والحالة فقط."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {activeError && (
            <div
              role="alert"
              data-variant={isConflict ? "conflict" : "error"}
              className={
                isConflict
                  ? "flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                  : "flex items-start gap-2 rounded-xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive"
              }
              data-testid="customer-form-error"
            >
              {isConflict ? (
                <AlertTriangle
                  className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
                  aria-hidden="true"
                />
              ) : (
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              )}
              <span>
                {isConflict && <strong>تعارض في البيانات: </strong>}
                {activeError}
              </span>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="customer-name-input">اسم العميل *</Label>
            <Input
              id="customer-name-input"
              value={name}
              disabled={busy}
              aria-invalid={Boolean(fieldErrors.name)}
              onChange={(e) => {
                setName(e.target.value);
                setFieldErrors((p) => ({ ...p, name: undefined }));
              }}
              placeholder="الاسم الكامل أو اسم الشركة"
              data-testid="customer-name-input"
            />
            {fieldErrors.name && (
              <p className="text-xs text-destructive" data-testid="customer-name-error">
                {fieldErrors.name}
              </p>
            )}
          </div>

          <div
            className={mode === "edit" ? "grid grid-cols-1 gap-4 sm:grid-cols-2" : "space-y-1.5"}
          >
            <div className="space-y-1.5">
              <Label htmlFor="customer-phone-input">رقم الهاتف *</Label>
              <Input
                id="customer-phone-input"
                dir="ltr"
                value={phone}
                disabled={busy}
                aria-invalid={Boolean(fieldErrors.phone)}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setFieldErrors((p) => ({ ...p, phone: undefined }));
                }}
                placeholder="01012345678"
                data-testid="customer-phone-input"
              />
              {fieldErrors.phone && (
                <p className="text-xs text-destructive" data-testid="customer-phone-error">
                  {fieldErrors.phone}
                </p>
              )}
            </div>

            {mode === "edit" && (
              <div className="space-y-1.5">
                <Label htmlFor="customer-status-select">الحالة *</Label>
                <select
                  id="customer-status-select"
                  value={status}
                  disabled={busy}
                  onChange={(e) => setStatus(e.target.value as CustomerStatus)}
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-teal-500"
                  data-testid="customer-status-select"
                >
                  {CUSTOMER_STATUS_VALUES.map((s) => (
                    <option key={s} value={s}>
                      {customerStatusLabel(s)}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="customer-address-input">العنوان *</Label>
            <Input
              id="customer-address-input"
              value={address}
              disabled={busy}
              aria-invalid={Boolean(fieldErrors.address)}
              onChange={(e) => {
                setAddress(e.target.value);
                setFieldErrors((p) => ({ ...p, address: undefined }));
              }}
              placeholder="المحافظة - المنطقة - الشارع - رقم العقار"
              data-testid="customer-address-input"
            />
            {fieldErrors.address && (
              <p className="text-xs text-destructive" data-testid="customer-address-error">
                {fieldErrors.address}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="customer-lat-input">خط العرض (اختياري في M3a)</Label>
              <Input
                id="customer-lat-input"
                dir="ltr"
                value={latText}
                disabled={busy}
                aria-invalid={Boolean(fieldErrors.gpsLat)}
                onChange={(e) => {
                  setLatText(e.target.value);
                  setFieldErrors((p) => ({ ...p, gpsLat: undefined }));
                }}
                placeholder="30.0444"
                data-testid="customer-lat-input"
              />
              {fieldErrors.gpsLat && (
                <p className="text-xs text-destructive">{fieldErrors.gpsLat}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="customer-lng-input">خط الطول (اختياري في M3a)</Label>
              <Input
                id="customer-lng-input"
                dir="ltr"
                value={lngText}
                disabled={busy}
                aria-invalid={Boolean(fieldErrors.gpsLng)}
                onChange={(e) => {
                  setLngText(e.target.value);
                  setFieldErrors((p) => ({ ...p, gpsLng: undefined }));
                }}
                placeholder="31.2357"
                data-testid="customer-lng-input"
              />
              {fieldErrors.gpsLng && (
                <p className="text-xs text-destructive">{fieldErrors.gpsLng}</p>
              )}
            </div>
          </div>

          <DialogFooter className="gap-2 pt-2">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              <X className="me-1.5 size-4" aria-hidden="true" />
              إلغاء
            </Button>
            <Button
              type="submit"
              disabled={busy}
              className="bg-teal-600 text-white hover:bg-teal-700"
              data-testid="customer-form-submit-btn"
            >
              {busy ? (
                <Loader2 className="me-1.5 size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="me-1.5 size-4" aria-hidden="true" />
              )}
              {busy ? "جارٍ الحفظ..." : mode === "create" ? "إضافة العميل" : "حفظ التعديلات"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
