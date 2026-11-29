"use client";

import { useState, type FormEvent } from "react";
import { DEPARTMENTS, Role, USER_STATUSES, type Department, type UserStatus } from "@alfahd/types";
import { Loader2, Save, X } from "lucide-react";

import { departmentLabel, statusLabel } from "@/core/auth/employee-labels";
import { roleLabel } from "@/core/auth/role-labels";
import type { EmployeeRow } from "./employee-table";

export interface EmployeeFormValues {
  name: string;
  email: string;
  phone: string;
  department: Department | "";
  role: Role | "";
  warehouseId: string;
  status: UserStatus;
  statusReason: string;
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
): Promise<{ ok: true; values: EmployeeFormValues } | { ok: false; error: string; values: EmployeeFormValues }> {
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
}: EmployeeFormProps) {
  const isEdit = Boolean(employee);

  const [internalValues, setInternalValues] = useState<EmployeeFormValues>(() =>
    getInitialEmployeeFormValues(employee)
  );
  const values = controlledValues ?? internalValues;

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [localSubmitting, setLocalSubmitting] = useState(false);

  const loading = isSubmitting || localSubmitting;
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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (loading) return;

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

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div>
          <label htmlFor="employee-name" className={labelClass}>
            اسم الموظف *
          </label>
          <input
            id="employee-name"
            type="text"
            required
            maxLength={150}
            autoComplete="name"
            value={values.name}
            onChange={(e) => updateField("name", e.target.value)}
            placeholder="الاسم بالكامل"
            className={inputClass}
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
            disabled={isEdit}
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
            autoComplete="tel"
            value={values.phone}
            onChange={(e) => updateField("phone", e.target.value)}
            placeholder="رقم الهاتف"
            className={inputClass}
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
            value={values.department}
            onChange={(e) => updateField("department", e.target.value as EmployeeFormValues["department"])}
            className={inputClass}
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
            disabled={isEdit}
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
            value={values.warehouseId}
            onChange={(e) => updateField("warehouseId", e.target.value)}
            className={inputClass}
          >
            <option value="">اختر المخزن</option>
            {warehouses.map((warehouse) => (
              <option key={warehouse.id} value={warehouse.id}>
                {warehouse.name}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-muted-foreground">
            اختيار مخزن مطلوب للفنيين.
          </p>
        </div>

        {isEdit && (
          <div>
            <label htmlFor="employee-status" className={labelClass}>
              الحالة
            </label>
            <select
              id="employee-status"
              value={values.status}
              onChange={(e) => updateField("status", e.target.value as EmployeeFormValues["status"])}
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
                {" — "}{change.from}{" → "}{change.to}{": "}{change.reason}
              </li>
            ))}
          </ul>
        </section>
      )}

      {(submitError || externalError) && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {submitError ?? externalError}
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
            إلغاء
          </button>
        )}

        <button
          type="submit"
          disabled={loading}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-teal-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}

          {loading ? "جاري التنفيذ..." : isEdit ? "حفظ التعديلات" : "إضافة الموظف"}
        </button>
      </div>
    </form>
  );
}
