"use client";

import { useRef, useState, type FormEvent } from "react";
import { Loader2, Lock, Save, X } from "lucide-react";
import { DEPARTMENTS, Role, type Department } from "@alfahd/types";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { departmentLabel } from "@/core/auth/employee-labels";
import { roleLabel } from "@/core/auth/role-labels";
import {
  SELECT_FIELD_CLASS,
  validateEmployeeName,
  validateEmployeePhone,
  validateTechnicianWarehouse,
} from "./employee-form-helpers";
import { EmployeeStatusBadge } from "./employee-status-badge";
import type { EmployeeRow, Mutation, UpdateEmployeeDto, WarehouseOption } from "./types";

export interface EmployeeEditFormProps {
  employee: EmployeeRow;
  warehouses: WarehouseOption[];
  onSubmit: (value: UpdateEmployeeDto) => Promise<void>;
  mutation?: Mutation<UpdateEmployeeDto>;
  onCancel?: () => void;
}

interface EditFormState {
  name: string;
  department: Department | "";
  phone: string;
  assignedWarehouseId: string;
}

function getInitialEditState(employee: EmployeeRow): EditFormState {
  return {
    name: employee.name ?? "",
    department: employee.department ?? "",
    phone: employee.phone ?? "",
    assignedWarehouseId: employee.assignedWarehouseId ?? "",
  };
}

type EditFieldKey = keyof EditFormState;

function EmployeeEditFormContent({
  employee,
  warehouses,
  onSubmit,
  mutation,
  onCancel,
}: EmployeeEditFormProps) {
  const [values, setValues] = useState<EditFormState>(() => getInitialEditState(employee));
  const [errors, setErrors] = useState<Partial<Record<EditFieldKey, string>>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [localSubmitting, setLocalSubmitting] = useState(false);

  const submittingRef = useRef(false);

  const isBusy = Boolean(mutation?.pending) || localSubmitting;

  const getFieldError = (field: EditFieldKey): string | undefined =>
    errors[field] ?? mutation?.fieldErrors?.[field as keyof UpdateEmployeeDto];

  const updateField = <K extends keyof EditFormState>(field: K, val: EditFormState[K]) => {
    setValues((prev) => ({ ...prev, [field]: val }));
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    setGeneralError(null);
  };

  const validate = (): boolean => {
    const nextErrors: Partial<Record<EditFieldKey, string>> = {};

    const nameErr = validateEmployeeName(values.name);
    if (nameErr) nextErrors.name = nameErr;

    const whErr = validateTechnicianWarehouse(employee.role, values.assignedWarehouseId);
    if (whErr) nextErrors.assignedWarehouseId = whErr;

    const phoneErr = validateEmployeePhone(values.phone);
    if (phoneErr) nextErrors.phone = phoneErr;

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isBusy || submittingRef.current) return;
    if (!validate()) return;

    const dto: UpdateEmployeeDto = {
      name: values.name.trim(),
      ...(values.department ? { department: values.department } : {}),
      phone: values.phone.trim() || null,
      assignedWarehouseId: values.assignedWarehouseId.trim() || null,
    };

    try {
      submittingRef.current = true;
      setLocalSubmitting(true);
      setGeneralError(null);
      await onSubmit(dto);
    } catch (err) {
      setGeneralError(err instanceof Error ? err.message : "حدث خطأ أثناء حفظ التعديلات.");
    } finally {
      submittingRef.current = false;
      setLocalSubmitting(false);
    }
  };

  const displayedError = generalError ?? mutation?.conflict ?? mutation?.error;
  const nameError = getFieldError("name");
  const departmentError = getFieldError("department");
  const phoneError = getFieldError("phone");
  const warehouseError = getFieldError("assignedWarehouseId");

  return (
    <form onSubmit={handleSubmit} className="space-y-6" dir="rtl" noValidate>
      <div>
        <h2 className="text-xl font-bold text-foreground">تعديل بيانات الموظف</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          تعديل البيانات القابلة للتحديث طبقاً لسياسات الأمان وصلاحيات النظام.
        </p>
      </div>

      {displayedError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
        >
          {displayedError}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/40">
        <div className="mb-3 flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <Lock className="h-3.5 w-3.5" />
            بيانات الهوية والصلاحيات (غير قابلة للتعديل المباشر)
          </span>
          <EmployeeStatusBadge status={employee.status} />
        </div>

        <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <span className="text-muted-foreground">البريد الإلكتروني:</span>
            <p className="mt-0.5 font-semibold text-foreground" dir="ltr">
              {employee.email}
            </p>
          </div>
          <div>
            <span className="text-muted-foreground">الدور الوظيفي:</span>
            <p className="mt-0.5 font-semibold text-foreground">{roleLabel(employee.role)}</p>
          </div>
          <div>
            <span className="text-muted-foreground">الرقم القومي:</span>
            <p className="mt-0.5 font-semibold text-foreground" dir="ltr">
              {employee.nationalId || "غير مسجل"}
            </p>
          </div>
          <div>
            <span className="text-muted-foreground">تاريخ التعيين:</span>
            <p className="mt-0.5 font-semibold text-foreground">
              {employee.hireDate
                ? new Date(employee.hireDate).toLocaleDateString("ar-EG")
                : "غير مسجل"}
            </p>
          </div>
        </div>
        <p className="mt-3 text-[11px] text-muted-foreground">
          * البريد الإلكتروني والدور والرقم القومي محمية لمنع اختراق الهوية؛ لتغيير الحالة أو الصورة
          الشخصية، استخدم الإجراءات الإدارية المخصصة.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div>
          <label htmlFor="edit-emp-name" className="mb-2 block text-sm font-medium text-foreground">
            اسم الموظف <span className="text-destructive">*</span>
          </label>
          <Input
            id="edit-emp-name"
            value={values.name}
            onChange={(e) => updateField("name", e.target.value)}
            placeholder="الاسم بالكامل"
            maxLength={255}
            disabled={isBusy}
            aria-invalid={Boolean(nameError)}
            aria-describedby={nameError ? "edit-emp-name-error" : undefined}
          />
          {nameError && (
            <p id="edit-emp-name-error" className="mt-1 text-xs text-destructive">
              {nameError}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="edit-emp-dept" className="mb-2 block text-sm font-medium text-foreground">
            القسم
          </label>
          <select
            id="edit-emp-dept"
            value={values.department}
            onChange={(e) => updateField("department", e.target.value as Department | "")}
            disabled={isBusy}
            className={SELECT_FIELD_CLASS}
            aria-invalid={Boolean(departmentError)}
            aria-describedby={departmentError ? "edit-emp-dept-error" : undefined}
          >
            <option value="">(غير محدد)</option>
            {DEPARTMENTS.map((dept) => (
              <option key={dept} value={dept}>
                {departmentLabel(dept)}
              </option>
            ))}
          </select>
          {departmentError && (
            <p id="edit-emp-dept-error" className="mt-1 text-xs text-destructive">
              {departmentError}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="edit-emp-phone"
            className="mb-2 block text-sm font-medium text-foreground"
          >
            رقم الهاتف
          </label>
          <Input
            id="edit-emp-phone"
            type="tel"
            dir="ltr"
            value={values.phone}
            onChange={(e) => updateField("phone", e.target.value)}
            placeholder="01xxxxxxxxx"
            maxLength={35}
            disabled={isBusy}
            aria-invalid={Boolean(phoneError)}
            aria-describedby={phoneError ? "edit-emp-phone-error" : undefined}
          />
          {phoneError && (
            <p id="edit-emp-phone-error" className="mt-1 text-xs text-destructive">
              {phoneError}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="edit-emp-wh" className="mb-2 block text-sm font-medium text-foreground">
            المخزن التابع له{" "}
            {employee.role === Role.TECHNICIAN && <span className="text-destructive">*</span>}
          </label>
          <select
            id="edit-emp-wh"
            value={values.assignedWarehouseId}
            onChange={(e) => updateField("assignedWarehouseId", e.target.value)}
            disabled={isBusy}
            className={SELECT_FIELD_CLASS}
            aria-invalid={Boolean(warehouseError)}
            aria-describedby={warehouseError ? "edit-emp-wh-error" : undefined}
          >
            <option value="">
              {employee.role === Role.TECHNICIAN
                ? "اختر المخزن (إلزامي للفني)"
                : "(بدون تعيين مخزن)"}
            </option>
            {warehouses.map((wh) => (
              <option key={wh.id} value={wh.id}>
                {wh.name}
              </option>
            ))}
          </select>
          {warehouseError && (
            <p id="edit-emp-wh-error" className="mt-1 text-xs text-destructive">
              {warehouseError}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-5">
        {onCancel && (
          <Button type="button" variant="outline" disabled={isBusy} onClick={onCancel}>
            <X className="ml-1 h-4 w-4" />
            إلغاء
          </Button>
        )}

        <Button
          type="submit"
          disabled={isBusy}
          className="gap-2 bg-teal-600 text-white hover:bg-teal-700"
        >
          {isBusy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              جاري الحفظ...
            </>
          ) : (
            <>
              <Save className="h-4 w-4" />
              حفظ التعديلات
            </>
          )}
        </Button>
      </div>
    </form>
  );
}

export function EmployeeEditForm(props: EmployeeEditFormProps) {
  const { employee } = props;
  const resetKey = JSON.stringify([
    employee.id,
    employee.name,
    employee.department ?? null,
    employee.phone ?? null,
    employee.assignedWarehouseId ?? null,
    employee.updatedAt ?? null,
  ]);

  return <EmployeeEditFormContent key={resetKey} {...props} />;
}
