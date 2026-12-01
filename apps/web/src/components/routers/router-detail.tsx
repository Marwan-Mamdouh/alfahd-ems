"use client";

import {
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  CheckCircle2,
  MapPin,
  UserRoundPlus,
  Wrench,
} from "lucide-react";

import {
  ROUTER_CONDITION_CONFIG,
  ROUTER_STATUS_CONFIG,
  RouterCustodyDisplay,
  formatRouterDate,
  formatRouterLocation,
} from "./router-display";
import { RouterTripleAudit } from "./router-triple-audit";
import type {
  RouterAssignmentItem,
  RouterAuditFeedState,
  RouterCapabilities,
  RouterConditionHistoryItem,
  RouterRow,
  RouterStatusHistoryItem,
} from "./types";

export interface RouterDetailProps {
  router: RouterRow;
  capabilities?: Partial<RouterCapabilities>;
  assignments?: RouterAuditFeedState<RouterAssignmentItem>;
  conditionHistory?: RouterAuditFeedState<RouterConditionHistoryItem>;
  statusHistory?: RouterAuditFeedState<RouterStatusHistoryItem>;
  onAssign?: () => void;
  onTransition?: () => void;
  onUpdateCondition?: () => void;
  onBack?: () => void;
}

export function RouterDetail({
  router,
  capabilities,
  assignments,
  conditionHistory,
  statusHistory,
  onAssign,
  onTransition,
  onUpdateCondition,
  onBack,
}: RouterDetailProps) {
  const canAssign = capabilities?.assign === true;
  const canTransition = capabilities?.transition === true;
  const canUpdateCondition = capabilities?.updateCondition === true;
  const canViewHistory = capabilities?.viewHistory !== false;

  const statusConfig = ROUTER_STATUS_CONFIG[router.status] ?? {
    label: router.status,
    className: "border-gray-200 bg-gray-50 text-gray-700",
  };

  const conditionConfig = ROUTER_CONDITION_CONFIG[router.physicalCondition] ?? {
    label: router.physicalCondition,
    auditLabel: router.physicalCondition,
    icon: CheckCircle2,
    className: "text-gray-700 bg-gray-50 border-gray-200",
  };
  const ConditionIcon = conditionConfig.icon;

  const isTerminal = router.status === "LOST" || router.status === "DECOMMISSIONED";
  const isEligibleForAssignment =
    router.status === "AVAILABLE" &&
    router.physicalCondition === "SERVICEABLE" &&
    Boolean(router.warehouseId);

  return (
    <div className="space-y-6" dir="rtl">
      {/* Top Header & Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="الرجوع لقائمة الأجهزة"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border hover:bg-muted"
            >
              <ArrowRight className="h-5 w-5 rtl:rotate-0" />
            </button>
          )}

          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-mono text-2xl font-bold tracking-tight text-foreground" dir="ltr">
                {router.serialNumber}
              </h1>
              <span
                className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${statusConfig.className}`}
              >
                {statusConfig.label}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-xs font-medium ${conditionConfig.className}`}
              >
                <ConditionIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {conditionConfig.label}
              </span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {router.productName} {router.productModel ? `(${router.productModel})` : ""}{" "}
              {router.productSku ? `— ${router.productSku}` : ""}
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {canAssign && isEligibleForAssignment && onAssign && (
            <button
              type="button"
              onClick={onAssign}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-teal-600 px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-700"
            >
              <UserRoundPlus className="h-4 w-4" aria-hidden="true" />
              صرف وتخصيص للفني
            </button>
          )}

          {!isTerminal && (
            <>
              {canTransition && onTransition && (
                <button
                  type="button"
                  onClick={onTransition}
                  className="inline-flex h-10 items-center gap-2 rounded-lg border bg-background px-4 text-sm font-medium transition-colors hover:bg-muted"
                >
                  <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
                  تغيير حالة الدورة
                </button>
              )}

              {canUpdateCondition && onUpdateCondition && (
                <button
                  type="button"
                  onClick={onUpdateCondition}
                  className="inline-flex h-10 items-center gap-2 rounded-lg border bg-background px-4 text-sm font-medium transition-colors hover:bg-muted"
                >
                  <Wrench className="h-4 w-4" aria-hidden="true" />
                  تعديل الحالة والموقع
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Terminal State Warning Banner */}
      {isTerminal && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-900 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-200">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
            <div>
              <p className="text-sm font-semibold">حالة نهائية غير قابلة للتغيير</p>
              <p className="mt-1 text-xs leading-relaxed">
                هذا الجهاز مسجل في حالة نهائية ({statusConfig.label}). بموجب قواعد الحوكمة والرقابة المعتمدة، لا يمكن نقل عهدته أو تغيير حالته أو تعديل موقعه.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Ineligibility Reason Notice (when AVAILABLE but cannot be assigned) */}
      {router.status === "AVAILABLE" && !isEligibleForAssignment && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="text-sm font-semibold">الجهاز غير مؤهل للصرف الميداني</p>
              <p className="mt-1 text-xs leading-relaxed">
                {router.physicalCondition !== "SERVICEABLE"
                  ? `الحالة الفيزيائية الحالية للجهاز (${conditionConfig.label}) تمنع صرفه للفني. يجب صيانة الجهاز والتأكد من سلامته أولاً.`
                  : "الجهاز غير مرتبط بمخزن معتمد حالياً. يلزم تحديد موقع مخزني صالح قبل الصرف."}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Four Independent Dimensions Summary Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* 1. Lifecycle Status */}
        <div className="rounded-xl border bg-card p-4">
          <span className="text-xs text-muted-foreground">1. دورة الحياة (Lifecycle)</span>
          <div className="mt-2 flex items-center gap-2">
            <span
              className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${statusConfig.className}`}
            >
              {statusConfig.label}
            </span>
          </div>
        </div>

        {/* 2. Physical Condition */}
        <div className="rounded-xl border bg-card p-4">
          <span className="text-xs text-muted-foreground">2. الحالة الفيزيائية (Condition)</span>
          <div className="mt-2 flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium ${conditionConfig.className}`}
            >
              <ConditionIcon className="h-3.5 w-3.5" aria-hidden="true" />
              {conditionConfig.label}
            </span>
          </div>
        </div>

        {/* 3. Physical Location */}
        <div className="rounded-xl border bg-card p-4">
          <span className="text-xs text-muted-foreground">3. الموقع الفيزيائي (Location)</span>
          <div className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>
              {formatRouterLocation({
                warehouseName: router.warehouseName,
                warehouseId: router.warehouseId,
                externalLocation: router.externalLocation,
              })}
            </span>
          </div>
        </div>

        {/* 4. Current Custody */}
        <div className="rounded-xl border bg-card p-4">
          <span className="text-xs text-muted-foreground">4. العهدة الحالية (Custody)</span>
          <div className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <RouterCustodyDisplay
              holderType={router.currentHolderType}
              holderId={router.currentHolderId}
              holderName={router.currentHolderName}
              warehouseName={router.warehouseName}
              warehouseId={router.warehouseId}
            />
          </div>
        </div>
      </div>

      {/* Additional Details & Notes */}
      <div className="rounded-xl border bg-card p-5">
        <h3 className="text-sm font-bold text-foreground">بيانات إضافية</h3>
        <dl className="mt-3 grid grid-cols-1 gap-4 text-xs sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">تاريخ التسجيل بالنظام:</dt>
            <dd className="mt-1 font-semibold text-foreground">
              {formatRouterDate(router.createdAt, { month: "long" })}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">كتالوج الصنف:</dt>
            <dd className="mt-1 font-semibold text-foreground">{router.productName}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">ملاحظات تشغيلية:</dt>
            <dd className="mt-1 leading-relaxed text-foreground">
              {router.notes || "لا توجد ملاحظات مسجلة."}
            </dd>
          </div>
        </dl>
      </div>

      {/* Three Audit Views */}
      <div>
        <div className="mb-3">
          <h2 className="text-lg font-bold text-foreground">سجلات التدقيق الرقابي (Triple Audit)</h2>
          <p className="text-xs text-muted-foreground">
            تتبع مستقل لكل من: حركات العهدة، وتغيرات الحالة الفيزيائية والموقع، وانتقالات دورة الحياة.
          </p>
        </div>

        <RouterTripleAudit
          key={router.id}
          assignments={assignments}
          conditionHistory={conditionHistory}
          statusHistory={statusHistory}
          canView={canViewHistory}
        />
      </div>
    </div>
  );
}
