"use client";

/**
 * @deprecated Superseded by the separate F1 employee management components:
 * `EmployeeCreateForm`, `EmployeeEditForm`, `EmployeeStatusDialog`, and `EmployeePhotoDialog`.
 * Retained temporarily for backward compatibility with `EmployeesPresenter`.
 */

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { DEPARTMENTS, Role, USER_STATUSES, type Department, type UserStatus } from "@alfahd/types";
import { Loader2, RotateCw, Save, Upload, X } from "lucide-react";

import { departmentLabel, statusLabel } from "@/core/auth/employee-labels";
import { roleLabel } from "@/core/auth/role-labels";
import type { CreatedEmployeePhotoRetry } from "@/phase2-handoff/interfaces";
import { validateEmployeePhotoFile } from "./employee-adapters";
import { EmployeeAvatar, type EmployeeRow } from "./employee-table";

export interface EmployeeFormValues {
  name: string;
  email: string;
  phone: string;
  department: Department | "";
  role: Role | "";
  warehouseId: string;
  status: UserStatus;
  statusReason: string;
  photoFile?: File | null;
}

interface EmployeeFormProps {
  employee?: EmployeeRow | null;
  warehouses: { id: string; name: string }[];
  onSubmit: (values: EmployeeFormValues) => void | Promise<void>;
  onCancel?: () => void;
  isSubmitting?: boolean;
  externalError?: string | null;
  values?: EmployeeFormValues;
  onValuesChange?: (values: EmployeeFormValues) => void;
  canUploadPhoto?: boolean;
  currentPhotoUrl?: string | null;
  createdPhotoRetry?: CreatedEmployeePhotoRetry | null;
  onRetrySuccess?: () => void;
}

const EMPTY_VALUES: EmployeeFormValues = {
  name: "",
  email: "",
  phone: "",
  department: "",
  role: "",
  warehouseId: "",
  status: "ACTIVE",
  statusReason: "",
  photoFile: null,
};

export function getInitialEmployeeFormValues(employee?: EmployeeRow | null): EmployeeFormValues {
  if (!employee) return { ...EMPTY_VALUES };

  return {
    name: employee.name,
    email: employee.email,
    phone: employee.phone ?? "",
    department: (employee.department as Department) || "",
    role: (employee.role as Role) || "",
    warehouseId: employee.warehouseId ?? "",
    status: employee.status,
    statusReason: "",
    photoFile: null,
  };
}

const inputClass =
  "h-11 w-full rounded-lg border border-slate-200 " +
  "bg-background px-3 text-sm outline-none " +
  "transition-colors focus:border-teal-500 " +
  "focus:ring-2 focus:ring-teal-500/10";

const labelClass = "mb-2 block text-sm font-medium text-foreground";

export async function submitEmployeeForm(
  values: EmployeeFormValues,
  employee: Pick<EmployeeRow, "status"> | null | undefined,
  warehouses: readonly { id: string; name: string }[],
  onSubmit: (values: EmployeeFormValues) => void | Promise<void>
): Promise<
  | { ok: true; values: EmployeeFormValues }
  | { ok: false; error: string; values: EmployeeFormValues }
> {
  const statusChanged = Boolean(employee && values.status !== employee.status);
  const cleanedValues: EmployeeFormValues = {
    ...values,
    name: values.name.trim(),
    email: values.email.trim().toLowerCase(),
    phone: values.phone.trim(),
    statusReason: values.statusReason.trim(),
  };

  if (!cleanedValues.name || !cleanedValues.email) {
    return { ok: false, error: "يرجى إدخال الاسم والبريد الإلكتروني.", values: cleanedValues };
  }
  if (!cleanedValues.department || !cleanedValues.role) {
    return { ok: false, error: "يرجى اختيار القسم والدور.", values: cleanedValues };
  }
  if (
    (cleanedValues.role === Role.TECHNICIAN || cleanedValues.warehouseId) &&
    !warehouses.some((warehouse) => warehouse.id === cleanedValues.warehouseId)
  ) {
    return { ok: false, error: "يرجى اختيار مخزن موجود للفني.", values: cleanedValues };
  }
  if (statusChanged && !cleanedValues.statusReason) {
    return { ok: false, error: "سبب تغيير الحالة مطلوب.", values: cleanedValues };
  }

  try {
    await onSubmit(cleanedValues);
    return { ok: true, values: cleanedValues };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "حدث خطأ أثناء تنفيذ العملية.",
      values: cleanedValues,
    };
  }
}

export function EmployeeForm({
  employee,
  warehouses,
  onSubmit,
  onCancel,
  isSubmitting = false,
  externalError = null,
  values: controlledValues,
  onValuesChange,
  canUploadPhoto = false,
  currentPhotoUrl = null,
  createdPhotoRetry = null,
  onRetrySuccess,
}: EmployeeFormProps) {
  const isEdit = Boolean(employee);

  const [internalValues, setInternalValues] = useState<EmployeeFormValues>(() =>
    getInitialEmployeeFormValues(employee)
  );
  const values = controlledValues ?? internalValues;

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [photoValidationError, setPhotoValidationError] = useState<string | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [localSubmitting, setLocalSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loading = isSubmitting || localSubmitting || Boolean(createdPhotoRetry?.action.pending);
  const statusChanged = Boolean(employee && values.status !== employee.status);

  function updateField<K extends keyof EmployeeFormValues>(field: K, value: EmployeeFormValues[K]) {
    const next = { ...values, [field]: value };
    if (onValuesChange) {
      onValuesChange(next);
    } else {
      setInternalValues(next);
    }
    setSubmitError(null);
  }

  function clearSelectedPhoto() {
    if (photoPreviewUrl && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(photoPreviewUrl);
    }
    setPhotoPreviewUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    updateField("photoFile", null);
  }

  function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    const validationError = validateEmployeePhotoFile(file);
    if (validationError) {
      clearSelectedPhoto();
      setPhotoValidationError(validationError);
      return;
    }

    setPhotoValidationError(null);
    if (photoPreviewUrl && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(photoPreviewUrl);
    }
    const preview = typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : null;
    setPhotoPreviewUrl(preview);
    updateField("photoFile", file);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (loading) return;

    if (createdPhotoRetry) {
      if (!values.photoFile) {
        setSubmitError("يرجى اختيار صورة بصيغة JPEG أو PNG لإعادة المحاولة.");
        return;
      }
      const validationError = validateEmployeePhotoFile(values.photoFile);
      if (validationError) {
        setPhotoValidationError(validationError);
        return;
      }
      try {
        setLocalSubmitting(true);
        setSubmitError(null);
        await createdPhotoRetry.onRetryUpload(createdPhotoRetry.employeeId, values.photoFile);
        if (onRetrySuccess) {
          onRetrySuccess();
        } else {
          onCancel?.();
        }
      } catch (error) {
        setSubmitError(error instanceof Error ? error.message : "تعذر رفع الصورة الشخصية.");
      } finally {
        setLocalSubmitting(false);
      }
      return;
    }

    try {
      setLocalSubmitting(true);
      setSubmitError(null);
      const result = await submitEmployeeForm(values, employee, warehouses, onSubmit);
      if (!result.ok) {
        setSubmitError(result.error);
      }
    } finally {
      setLocalSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6" dir="rtl">
      <div>
        <h2 className="text-xl font-bold text-foreground">
          {isEdit ? "تعديل بيانات موظف" : "إضافة موظف جديد"}
        </h2>

        <p className="mt-1 text-sm text-muted-foreground">
          {isEdit ? "قم بتحديث بيانات الموظف المطلوبة." : "أدخل البيانات الأساسية للموظف الجديد."}
        </p>
      </div>

      {createdPhotoRetry && (
        <div
          role="status"
          className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
        >
          تم إنشاء حساب الموظف بنجاح، ولكن تعذر رفع الصورة الشخصية. يمكنك إعادة محاولة رفع الصورة
          دون إعادة إنشاء الموظف.
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div>
          <label htmlFor="employee-name" className={labelClass}>
            اسم الموظف *
          </label>
          <input
            id="employee-name"
            type="text"
            required
            disabled={Boolean(createdPhotoRetry)}
            maxLength={150}
            autoComplete="name"
            value={values.name}
            onChange={(e) => updateField("name", e.target.value)}
            placeholder="الاسم بالكامل"
            className={`${inputClass} disabled:cursor-not-allowed disabled:opacity-60`}
          />
        </div>

        <div>
          <label htmlFor="employee-email" className={labelClass}>
            البريد الإلكتروني *
          </label>
          <input
            id="employee-email"
            type="email"
            required
            disabled={isEdit || Boolean(createdPhotoRetry)}
            autoComplete="email"
            value={values.email}
            onChange={(e) => updateField("email", e.target.value)}
            placeholder="example@company.com"
            className={`${inputClass} disabled:cursor-not-allowed disabled:opacity-60`}
            dir="ltr"
          />
        </div>

        <div>
          <label htmlFor="employee-phone" className={labelClass}>
            رقم الهاتف
          </label>
          <input
            id="employee-phone"
            type="tel"
            disabled={Boolean(createdPhotoRetry)}
            autoComplete="tel"
            value={values.phone}
            onChange={(e) => updateField("phone", e.target.value)}
            placeholder="رقم الهاتف"
            className={`${inputClass} disabled:cursor-not-allowed disabled:opacity-60`}
            dir="ltr"
          />
        </div>

        <div>
          <label htmlFor="employee-department" className={labelClass}>
            القسم *
          </label>
          <select
            id="employee-department"
            required
            disabled={Boolean(createdPhotoRetry)}
            value={values.department}
            onChange={(e) =>
              updateField("department", e.target.value as EmployeeFormValues["department"])
            }
            className={`${inputClass} disabled:cursor-not-allowed disabled:opacity-60`}
          >
            <option value="">اختر القسم</option>
            {DEPARTMENTS.map((department) => (
              <option key={department} value={department}>
                {departmentLabel(department)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="employee-role" className={labelClass}>
            الدور *
          </label>
          <select
            id="employee-role"
            required
            disabled={isEdit || Boolean(createdPhotoRetry)}
            value={values.role}
            onChange={(e) => updateField("role", e.target.value as EmployeeFormValues["role"])}
            className={`${inputClass} disabled:cursor-not-allowed disabled:opacity-60`}
          >
            <option value="">اختر الدور</option>
            {Object.values(Role).map((role) => (
              <option key={role} value={role}>
                {roleLabel(role)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="employee-warehouse" className={labelClass}>
            المخزن التابع له {values.role === Role.TECHNICIAN && "*"}
          </label>
          <select
            id="employee-warehouse"
            required={values.role === Role.TECHNICIAN}
            disabled={Boolean(createdPhotoRetry)}
            value={values.warehouseId}
            onChange={(e) => updateField("warehouseId", e.target.value)}
            className={`${inputClass} disabled:cursor-not-allowed disabled:opacity-60`}
          >
            <option value="">اختر المخزن</option>
            {warehouses.map((warehouse) => (
              <option key={warehouse.id} value={warehouse.id}>
                {warehouse.name}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-muted-foreground">اختيار مخزن مطلوب للفنيين.</p>
        </div>

        {isEdit && (
          <div>
            <label htmlFor="employee-status" className={labelClass}>
              الحالة
            </label>
            <select
              id="employee-status"
              value={values.status}
              onChange={(e) =>
                updateField("status", e.target.value as EmployeeFormValues["status"])
              }
              className={inputClass}
            >
              {USER_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {statusLabel(status)}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {statusChanged && (
        <div>
          <label htmlFor="employee-status-reason" className={labelClass}>
            سبب تغيير الحالة *
          </label>
          <input
            id="employee-status-reason"
            required
            value={values.statusReason}
            onChange={(event) => updateField("statusReason", event.target.value)}
            className={inputClass}
          />
        </div>
      )}

      {employee?.statusChanges && employee.statusChanges.length > 0 && (
        <section aria-label="سجل تغييرات الحالة" className="flex flex-col gap-2">
          <h3 className="font-semibold">سجل تغييرات الحالة — معاينة فقط</h3>
          <ul className="flex flex-col gap-2 text-sm text-muted-foreground">
            {employee.statusChanges.map((change, index) => (
              <li key={index}>
                <time dateTime={change.changedAt}>
                  {new Date(change.changedAt).toLocaleString("ar-EG")}
                </time>
                {" — "}
                {change.from}
                {" → "}
                {change.to}
                {": "}
                {change.reason}
              </li>
            ))}
          </ul>
        </section>
      )}

      {(canUploadPhoto || Boolean(createdPhotoRetry)) && (
        <div className="space-y-2 rounded-xl border border-dashed border-slate-200 p-4">
          <label htmlFor="employee-photo" className={labelClass}>
            الصورة الشخصية
          </label>
          <div className="flex flex-wrap items-center gap-4">
            <EmployeeAvatar
              photoUrl={photoPreviewUrl ?? currentPhotoUrl}
              name={values.name || "موظف"}
              size="lg"
            />
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  id="employee-photo"
                  type="file"
                  accept="image/jpeg,image/png"
                  disabled={loading}
                  onChange={handlePhotoChange}
                  className="text-sm file:ml-3 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-1.5 file:text-xs file:font-medium"
                />
                {values.photoFile && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={clearSelectedPhoto}
                    className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs text-destructive hover:bg-destructive/10"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    إزالة الصورة
                  </button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                الصيغ المدعومة: JPEG أو PNG (الحد الأقصى: 5 ميجابايت).
              </p>
            </div>
          </div>
        </div>
      )}

      {(photoValidationError ||
        submitError ||
        externalError ||
        createdPhotoRetry?.action.error) && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {photoValidationError ?? submitError ?? createdPhotoRetry?.action.error ?? externalError}
        </div>
      )}

      <div className="flex flex-wrap justify-end gap-3 border-t pt-5">
        {onCancel && (
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="inline-flex h-10 items-center gap-2 rounded-lg border px-5 text-sm font-medium hover:bg-muted disabled:opacity-50"
          >
            <X className="h-4 w-4" />
            {createdPhotoRetry ? "إغلاق" : "إلغاء"}
          </button>
        )}

        <button
          type="submit"
          disabled={loading}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-teal-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : createdPhotoRetry ? (
            <RotateCw className="h-4 w-4" />
          ) : (
            <Save className="h-4 w-4" />
          )}

          {loading
            ? "جاري التنفيذ..."
            : createdPhotoRetry
              ? "إعادة محاولة رفع الصورة"
              : isEdit
                ? "حفظ التعديلات"
                : "إضافة الموظف"}
        </button>
      </div>
    </form>
  );
}
