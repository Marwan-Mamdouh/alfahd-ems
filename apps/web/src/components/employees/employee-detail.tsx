"use client";

import {
  ArrowRight,
  Building2,
  Calendar,
  Camera,
  CreditCard,
  Edit,
  Mail,
  MapPin,
  Phone,
  Shield,
  UserCheck,
} from "lucide-react";

import { EmployeeAttendanceHistory } from "@/components/attendance/employee-attendance-history";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { departmentLabel } from "@/core/auth/employee-labels";
import { roleLabel } from "@/core/auth/role-labels";
import { EmployeeStatusBadge } from "./employee-status-badge";
import { EmployeeAvatar } from "./employee-table";
import type { EmployeeCapabilities, EmployeeDetailProps, EmployeeRow } from "./types";

export interface EmployeeDetailComponentProps extends EmployeeDetailProps {
  capabilities?: Partial<EmployeeCapabilities>;
  onBack?: () => void;
  onEdit?: (employee: EmployeeRow) => void;
  onChangeStatus?: (employee: EmployeeRow) => void;
  onUploadPhoto?: (employee: EmployeeRow) => void;
}

export function EmployeeDetail({
  employee,
  photo,
  attendance,
  capabilities,
  onBack,
  onEdit,
  onChangeStatus,
  onUploadPhoto,
}: EmployeeDetailComponentProps) {
  if (employee.kind === "loading") {
    return <LoadingState />;
  }

  if (employee.kind === "error") {
    return <ErrorState message={employee.message} onRetry={employee.retry} />;
  }

  if (employee.kind === "empty") {
    return (
      <EmptyState
        title="لم يتم العثور على الموظف"
        description="قد يكون تم حذف الحساب أو أن الرابط غير صحيح."
      />
    );
  }

  const emp = employee.value;
  const resolvedPhotoUrl = photo.photoUrl ?? emp.photoUrl;
  const canEdit = capabilities?.edit ?? Boolean(onEdit);
  const canChangeStatus = capabilities?.changeStatus ?? Boolean(onChangeStatus);
  const canUploadPhoto = capabilities?.uploadPhoto ?? Boolean(onUploadPhoto);

  return (
    <div className="space-y-6" dir="rtl">
      {onBack && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onBack}
          className="gap-2 text-muted-foreground hover:text-foreground"
        >
          <ArrowRight className="h-4 w-4" />
          العودة لقائمة الموظفين
        </Button>
      )}

      <div className="relative overflow-hidden rounded-2xl border bg-card p-6 shadow-sm">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col items-center gap-5 text-center sm:flex-row sm:text-right">
            <div className="group relative shrink-0">
              <EmployeeAvatar photoUrl={resolvedPhotoUrl} name={emp.name} size="xl" />

              {canUploadPhoto && onUploadPhoto && (
                <button
                  type="button"
                  onClick={() => onUploadPhoto(emp)}
                  title="تغيير الصورة الشخصية"
                  aria-label="تغيير الصورة الشخصية"
                  className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 text-white opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                >
                  <Camera className="h-6 w-6" />
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                <h1 className="text-2xl font-bold text-foreground">{emp.name}</h1>
                <EmployeeStatusBadge status={emp.status} />
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 text-sm text-muted-foreground sm:justify-start">
                <span className="flex items-center gap-1">
                  <Shield className="h-3.5 w-3.5" />
                  {roleLabel(emp.role)}
                </span>
                <span>•</span>
                <span className="flex items-center gap-1">
                  <Building2 className="h-3.5 w-3.5" />
                  {departmentLabel(emp.department)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            {canUploadPhoto && onUploadPhoto && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onUploadPhoto(emp)}
                className="gap-1.5"
              >
                <Camera className="h-4 w-4" />
                تحديث الصورة
              </Button>
            )}

            {canEdit && onEdit && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onEdit(emp)}
                className="gap-1.5"
              >
                <Edit className="h-4 w-4" />
                تعديل البيانات
              </Button>
            )}

            {canChangeStatus && onChangeStatus && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onChangeStatus(emp)}
                className="gap-1.5 text-amber-600 hover:text-amber-700 dark:text-amber-400"
              >
                <UserCheck className="h-4 w-4" />
                تغيير الحالة
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="space-y-4 rounded-2xl border bg-card p-6 shadow-sm">
          <h2 className="flex items-center gap-2 border-b pb-3 text-base font-semibold text-foreground">
            <Mail className="h-4 w-4 text-teal-600" />
            بيانات الاتصال والهوية
          </h2>

          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">البريد الإلكتروني:</span>
              <span className="font-medium text-foreground" dir="ltr">
                {emp.email}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 text-muted-foreground">
                <Phone className="h-3.5 w-3.5" />
                رقم الهاتف:
              </span>
              <span className="font-medium text-foreground" dir="ltr">
                {emp.phone || "—"}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 text-muted-foreground">
                <CreditCard className="h-3.5 w-3.5" />
                الرقم القومي:
              </span>
              <span className="font-medium text-foreground" dir="ltr">
                {emp.nationalId || "—"}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 text-muted-foreground">
                <Calendar className="h-3.5 w-3.5" />
                تاريخ التعيين:
              </span>
              <span className="font-medium text-foreground">
                {emp.hireDate ? new Date(emp.hireDate).toLocaleDateString("ar-EG") : "—"}
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-4 rounded-2xl border bg-card p-6 shadow-sm">
          <h2 className="flex items-center gap-2 border-b pb-3 text-base font-semibold text-foreground">
            <Building2 className="h-4 w-4 text-teal-600" />
            بيانات التعيين والمخزن
          </h2>

          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">القسم الإداري:</span>
              <span className="font-medium text-foreground">{departmentLabel(emp.department)}</span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">الدور الوظيفي:</span>
              <span className="font-medium text-foreground">{roleLabel(emp.role)}</span>
            </div>

            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 text-muted-foreground">
                <MapPin className="h-3.5 w-3.5" />
                المخزن التابع له:
              </span>
              <span className="font-medium text-foreground">{emp.warehouseName || "—"}</span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">تاريخ إنشاء الحساب:</span>
              <span className="font-medium text-foreground">
                {new Date(emp.createdAt).toLocaleDateString("ar-EG")}
              </span>
            </div>
          </div>
        </div>
      </div>

      {attendance.capabilities.view && (
        <section className="space-y-3 rounded-2xl border bg-card p-6 shadow-sm">
          <h2 className="border-b pb-3 text-base font-semibold text-foreground">
            سجل الحضور والانصراف
          </h2>
          <EmployeeAttendanceHistory
            {...attendance}
            employeeName={emp.name}
            department={emp.department}
          />
        </section>
      )}
    </div>
  );
}
