"use client";

import { useRef, useState, type FormEvent } from "react";
import { AlertTriangle, Loader2, Plus, RotateCw, Upload, X } from "lucide-react";
import { DEPARTMENTS, Role, type Department } from "@alfahd/types";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { departmentLabel } from "@/core/auth/employee-labels";
import { roleLabel } from "@/core/auth/role-labels";
import { sanitizePhotoUrl } from "@/lib/safe-photo-url";
import { ALLOWED_EMPLOYEE_PHOTO_MIME_TYPES } from "./employee-adapters";
import {
  SELECT_FIELD_CLASS,
  usePhotoSelection,
  validateEgyptianNationalId,
  validateEmployeeEmail,
  validateEmployeeName,
  validateEmployeePhone,
  validateTechnicianWarehouse,
} from "./employee-form-helpers";
import type {
  CreateEmployeeDto,
  CreatedEmployeePhotoRetry,
  Mutation,
  WarehouseOption,
} from "./types";

export interface EmployeeCreateFormProps {
  warehouses: WarehouseOption[];
  onCreate: (value: CreateEmployeeDto, photoFile?: File | null) => Promise<void>;
  mutation?: Mutation<CreateEmployeeDto>;
  createdPhotoRetry?: CreatedEmployeePhotoRetry | null;
  canUploadPhoto?: boolean;
  onCancel?: () => void;
  onRetryDismiss?: () => void;
}

interface CreateFormState {
  name: string;
  email: string;
  role: Role | "";
  department: Department | "";
  phone: string;
  nationalId: string;
  hireDate: string;
  assignedWarehouseId: string;
}

const INITIAL_VALUES: CreateFormState = {
  name: "",
  email: "",
  role: Role.TECHNICIAN,
  department: "TECHNICAL",
  phone: "",
  nationalId: "",
  hireDate: "",
  assignedWarehouseId: "",
};

type CreateFieldKey = keyof CreateFormState | "photoFile";

export function EmployeeCreateForm({
  warehouses,
  onCreate,
  mutation,
  createdPhotoRetry = null,
  canUploadPhoto = true,
  onCancel,
  onRetryDismiss,
}: EmployeeCreateFormProps) {
  const [values, setValues] = useState<CreateFormState>(INITIAL_VALUES);
  const [errors, setErrors] = useState<Partial<Record<CreateFieldKey, string>>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [localSubmitting, setLocalSubmitting] = useState(false);
  const [localRetrying, setLocalRetrying] = useState(false);
  const [retryLocalError, setRetryLocalError] = useState<string | null>(null);

  const submittingRef = useRef(false);
  const retryingRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const {
    selectedFile,
    previewUrl,
    error: photoSelectionError,
    setError: setPhotoSelectionError,
    handleFileChange,
    clearSelection,
  } = usePhotoSelection(fileInputRef);

  const isBusy = Boolean(mutation?.pending) || localSubmitting;
  const safePreviewUrl = sanitizePhotoUrl(previewUrl);

  const getFieldError = (field: CreateFieldKey): string | undefined => {
    if (field === "photoFile") {
      return photoSelectionError ?? errors.photoFile ?? undefined;
    }
    return errors[field] ?? mutation?.fieldErrors?.[field as keyof CreateEmployeeDto];
  };

  const updateField = <K extends keyof CreateFormState>(field: K, val: CreateFormState[K]) => {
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
    const nextErrors: Partial<Record<CreateFieldKey, string>> = {};

    const nameErr = validateEmployeeName(values.name);
    if (nameErr) nextErrors.name = nameErr;

    const emailErr = validateEmployeeEmail(values.email);
    if (emailErr) nextErrors.email = emailErr;

    if (!values.role) {
      nextErrors.role = "يرجى تحديد دور الموظف.";
    }

    const whErr = validateTechnicianWarehouse(values.role, values.assignedWarehouseId);
    if (whErr) nextErrors.assignedWarehouseId = whErr;

    const nidErr = validateEgyptianNationalId(values.nationalId);
    if (nidErr) nextErrors.nationalId = nidErr;

    const phoneErr = validateEmployeePhone(values.phone);
    if (phoneErr) nextErrors.phone = phoneErr;

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isBusy || submittingRef.current) return;
    if (!validate()) return;

    const dto: CreateEmployeeDto = {
      name: values.name.trim(),
      email: values.email.trim().toLowerCase(),
      role: values.role as Role,
      ...(values.department ? { department: values.department } : {}),
      ...(values.phone.trim() ? { phone: values.phone.trim() } : {}),
      ...(values.nationalId.trim() ? { nationalId: values.nationalId.trim() } : {}),
      ...(values.hireDate.trim() ? { hireDate: values.hireDate.trim() } : {}),
      ...(values.assignedWarehouseId.trim()
        ? { assignedWarehouseId: values.assignedWarehouseId.trim() }
        : {}),
    };

    try {
      submittingRef.current = true;
      setLocalSubmitting(true);
      setGeneralError(null);
      await onCreate(dto, canUploadPhoto ? selectedFile : null);
    } catch (err) {
      setGeneralError(err instanceof Error ? err.message : "حدث خطأ أثناء إنشاء الموظف.");
    } finally {
      submittingRef.current = false;
      setLocalSubmitting(false);
    }
  };

  const handleRetryPhoto = async () => {
    if (!createdPhotoRetry) return;
    const isRetryBusy = createdPhotoRetry.action.pending || localRetrying || retryingRef.current;
    if (isRetryBusy) return;

    if (!selectedFile) {
      setPhotoSelectionError("يرجى اختيار ملف صورة لإعادة المحاولة.");
      return;
    }

    try {
      retryingRef.current = true;
      setLocalRetrying(true);
      setRetryLocalError(null);
      await createdPhotoRetry.onRetryUpload(createdPhotoRetry.employeeId, selectedFile);
    } catch (err) {
      setRetryLocalError(
        err instanceof Error ? err.message : "فشلت إعادة محاولة رفع الصورة مرة أخرى."
      );
    } finally {
      retryingRef.current = false;
      setLocalRetrying(false);
    }
  };

  if (createdPhotoRetry) {
    const isRetryBusy = createdPhotoRetry.action.pending || localRetrying;
    const retryError =
      retryLocalError ?? createdPhotoRetry.action.conflict ?? createdPhotoRetry.action.error;

    return (
      <div
        className="space-y-6 rounded-xl border border-amber-200 bg-amber-50/60 p-6 dark:border-amber-900 dark:bg-amber-950/30"
        dir="rtl"
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="space-y-2">
            <h3 className="text-lg font-bold text-amber-900 dark:text-amber-200">
              تم إنشاء حساب الموظف بنجاح، ولكن فشل رفع الصورة الشخصية
            </h3>
            <p className="text-sm text-amber-800 dark:text-amber-300">
              لن يتم تكرار إنشاء حساب الموظف عند إعادة المحاولة؛ سيتم فقط رفع الصورة وربطها بالموظف
              المسجل.
            </p>
            {retryError && (
              <div
                role="alert"
                className="rounded-md border border-amber-300 bg-white/70 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-black/30 dark:text-amber-300"
              >
                {retryError}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <input
            ref={fileInputRef}
            type="file"
            accept={ALLOWED_EMPLOYEE_PHOTO_MIME_TYPES.join(",")}
            onChange={handleFileChange}
            disabled={isRetryBusy}
            aria-label="اختيار صورة لإعادة الرفع"
            aria-invalid={Boolean(photoSelectionError)}
            aria-describedby={photoSelectionError ? "create-retry-photo-error" : undefined}
            className="hidden"
            id="employee-photo-retry-file"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isRetryBusy}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-4 w-4" />
              {selectedFile ? "تغيير الصورة المختارة" : "اختيار صورة"}
            </Button>
            {selectedFile && (
              <span className="text-xs text-muted-foreground">{selectedFile.name}</span>
            )}
          </div>
          {photoSelectionError && (
            <p id="create-retry-photo-error" className="text-xs font-medium text-destructive">
              {photoSelectionError}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-amber-200 pt-4 dark:border-amber-900">
          {onRetryDismiss && (
            <Button type="button" variant="outline" disabled={isRetryBusy} onClick={onRetryDismiss}>
              تخطي ومتابعة بدون صورة
            </Button>
          )}

          <Button
            type="button"
            disabled={isRetryBusy}
            onClick={handleRetryPhoto}
            className="gap-2 bg-amber-600 text-white hover:bg-amber-700"
          >
            {isRetryBusy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                جاري إعادة رفع الصورة...
              </>
            ) : (
              <>
                <RotateCw className="h-4 w-4" />
                إعادة محاولة رفع الصورة
              </>
            )}
          </Button>
        </div>
      </div>
    );
  }

  const displayedError = generalError ?? mutation?.conflict ?? mutation?.error;
  const nameError = getFieldError("name");
  const emailError = getFieldError("email");
  const roleError = getFieldError("role");
  const departmentError = getFieldError("department");
  const phoneError = getFieldError("phone");
  const nationalIdError = getFieldError("nationalId");
  const hireDateError = getFieldError("hireDate");
  const warehouseError = getFieldError("assignedWarehouseId");
  const photoError = getFieldError("photoFile");

  return (
    <form onSubmit={handleSubmit} className="space-y-6" dir="rtl" noValidate>
      <div>
        <h2 className="text-xl font-bold text-foreground">إضافة موظف جديد</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          أدخل بيانات الموظف الأساسية وفقاً لصلاحيات وحقول النظام.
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

      {canUploadPhoto && (
        <div className="rounded-xl border border-dashed border-input p-4">
          <label
            htmlFor="employee-photo-file"
            className="mb-2 block text-sm font-medium text-foreground"
          >
            الصورة الشخصية (اختياري)
          </label>
          <div className="flex flex-col items-center gap-4 sm:flex-row">
            <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-muted">
              {safePreviewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={safePreviewUrl}
                  alt="معاينة الصورة"
                  className="h-full w-full object-cover"
                />
              ) : (
                <Upload className="h-6 w-6 text-muted-foreground" />
              )}
            </div>

            <div className="flex-1 space-y-2 text-center sm:text-right">
              <input
                type="file"
                ref={fileInputRef}
                accept={ALLOWED_EMPLOYEE_PHOTO_MIME_TYPES.join(",")}
                onChange={handleFileChange}
                disabled={isBusy}
                aria-invalid={Boolean(photoError)}
                aria-describedby={photoError ? "create-emp-photo-error" : undefined}
                className="hidden"
                id="employee-photo-file"
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="gap-1.5"
                >
                  <Upload className="h-4 w-4" />
                  {previewUrl ? "تغيير الصورة" : "اختر صورة"}
                </Button>

                {(previewUrl || selectedFile) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isBusy}
                    onClick={clearSelection}
                    className="text-destructive hover:bg-destructive/10"
                  >
                    <X className="ml-1 h-4 w-4" />
                    إزالة
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                صيغ مدعومة: JPEG, PNG — الحد الأقصى: 5 ميجابايت (يفضل صورة مربعة للوجه).
              </p>
              {photoError && (
                <p id="create-emp-photo-error" className="text-xs font-medium text-destructive">
                  {photoError}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div>
          <label
            htmlFor="create-emp-name"
            className="mb-2 block text-sm font-medium text-foreground"
          >
            الاسم الكامل <span className="text-destructive">*</span>
          </label>
          <Input
            id="create-emp-name"
            value={values.name}
            onChange={(e) => updateField("name", e.target.value)}
            placeholder="الاسم الرباعي كما في الهوية"
            maxLength={255}
            disabled={isBusy}
            aria-invalid={Boolean(nameError)}
            aria-describedby={nameError ? "create-emp-name-error" : undefined}
          />
          {nameError && (
            <p id="create-emp-name-error" className="mt-1 text-xs text-destructive">
              {nameError}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="create-emp-email"
            className="mb-2 block text-sm font-medium text-foreground"
          >
            البريد الإلكتروني <span className="text-destructive">*</span>
          </label>
          <Input
            id="create-emp-email"
            type="email"
            dir="ltr"
            value={values.email}
            onChange={(e) => updateField("email", e.target.value)}
            placeholder="employee@alfahd.com"
            disabled={isBusy}
            aria-invalid={Boolean(emailError)}
            aria-describedby={emailError ? "create-emp-email-error" : undefined}
          />
          {emailError && (
            <p id="create-emp-email-error" className="mt-1 text-xs text-destructive">
              {emailError}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="create-emp-role"
            className="mb-2 block text-sm font-medium text-foreground"
          >
            الدور الوظيفي <span className="text-destructive">*</span>
          </label>
          <select
            id="create-emp-role"
            value={values.role}
            onChange={(e) => updateField("role", e.target.value as Role | "")}
            disabled={isBusy}
            className={SELECT_FIELD_CLASS}
            aria-invalid={Boolean(roleError)}
            aria-describedby={roleError ? "create-emp-role-error" : undefined}
          >
            <option value="">اختر الدور الوظيفي</option>
            {Object.values(Role).map((role) => (
              <option key={role} value={role}>
                {roleLabel(role)}
              </option>
            ))}
          </select>
          {roleError && (
            <p id="create-emp-role-error" className="mt-1 text-xs text-destructive">
              {roleError}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="create-emp-dept"
            className="mb-2 block text-sm font-medium text-foreground"
          >
            القسم
          </label>
          <select
            id="create-emp-dept"
            value={values.department}
            onChange={(e) => updateField("department", e.target.value as Department | "")}
            disabled={isBusy}
            className={SELECT_FIELD_CLASS}
            aria-invalid={Boolean(departmentError)}
            aria-describedby={departmentError ? "create-emp-dept-error" : undefined}
          >
            <option value="">(غير محدد)</option>
            {DEPARTMENTS.map((dept) => (
              <option key={dept} value={dept}>
                {departmentLabel(dept)}
              </option>
            ))}
          </select>
          {departmentError && (
            <p id="create-emp-dept-error" className="mt-1 text-xs text-destructive">
              {departmentError}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="create-emp-phone"
            className="mb-2 block text-sm font-medium text-foreground"
          >
            رقم الهاتف
          </label>
          <Input
            id="create-emp-phone"
            type="tel"
            dir="ltr"
            value={values.phone}
            onChange={(e) => updateField("phone", e.target.value)}
            placeholder="01xxxxxxxxx"
            maxLength={35}
            disabled={isBusy}
            aria-invalid={Boolean(phoneError)}
            aria-describedby={phoneError ? "create-emp-phone-error" : undefined}
          />
          {phoneError && (
            <p id="create-emp-phone-error" className="mt-1 text-xs text-destructive">
              {phoneError}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="create-emp-nid"
            className="mb-2 block text-sm font-medium text-foreground"
          >
            الرقم القومي (14 رقماً)
          </label>
          <Input
            id="create-emp-nid"
            dir="ltr"
            value={values.nationalId}
            onChange={(e) => updateField("nationalId", e.target.value.replace(/\D/g, ""))}
            placeholder="2xxxxxxxxxxxxx"
            maxLength={14}
            disabled={isBusy}
            aria-invalid={Boolean(nationalIdError)}
            aria-describedby={nationalIdError ? "create-emp-nid-error" : undefined}
          />
          {nationalIdError && (
            <p id="create-emp-nid-error" className="mt-1 text-xs text-destructive">
              {nationalIdError}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="create-emp-hiredate"
            className="mb-2 block text-sm font-medium text-foreground"
          >
            تاريخ التعيين
          </label>
          <Input
            id="create-emp-hiredate"
            type="date"
            dir="ltr"
            value={values.hireDate}
            onChange={(e) => updateField("hireDate", e.target.value)}
            disabled={isBusy}
            aria-invalid={Boolean(hireDateError)}
            aria-describedby={hireDateError ? "create-emp-hiredate-error" : undefined}
          />
          {hireDateError && (
            <p id="create-emp-hiredate-error" className="mt-1 text-xs text-destructive">
              {hireDateError}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="create-emp-wh" className="mb-2 block text-sm font-medium text-foreground">
            المخزن التابع له{" "}
            {values.role === Role.TECHNICIAN && <span className="text-destructive">*</span>}
          </label>
          <select
            id="create-emp-wh"
            value={values.assignedWarehouseId}
            onChange={(e) => updateField("assignedWarehouseId", e.target.value)}
            disabled={isBusy}
            className={SELECT_FIELD_CLASS}
            aria-invalid={Boolean(warehouseError)}
            aria-describedby={warehouseError ? "create-emp-wh-error" : undefined}
          >
            <option value="">
              {values.role === Role.TECHNICIAN ? "اختر المخزن (إلزامي للفني)" : "(بدون تعيين مخزن)"}
            </option>
            {warehouses.map((wh) => (
              <option key={wh.id} value={wh.id}>
                {wh.name}
              </option>
            ))}
          </select>
          {warehouseError && (
            <p id="create-emp-wh-error" className="mt-1 text-xs text-destructive">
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
              جاري الإضافة...
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" />
              إضافة الموظف
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
