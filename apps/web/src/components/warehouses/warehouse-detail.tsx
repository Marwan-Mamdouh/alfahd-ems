"use client";

import { useRef, useState } from "react";
import {
  ArrowRight,
  MapPin,
  Pencil,
  PowerOff,
  ShieldAlert,
  Users,
  Package,
  History,
  AlertTriangle,
  RefreshCw,
  UserCheck,
  Router,
  Loader2,
  Info,
} from "lucide-react";

import { WarehouseStockTable } from "./warehouse-stock-table";
import { WarehouseStaffTable } from "./warehouse-staff-table";
import { WarehouseMovementsTable } from "./warehouse-movements-table";
import type {
  WarehouseRow,
  WarehouseStockRow,
  WarehouseStaffRow,
  WarehouseMovementRow,
  WarehouseRouterRow,
  WarehouseCapabilities,
} from "./types";

export interface WarehouseDetailProps {
  warehouse: WarehouseRow;
  managerName?: string | null;
  staff?: WarehouseStaffRow[];
  stock?: WarehouseStockRow[];
  movements?: WarehouseMovementRow[];
  routers?: WarehouseRouterRow[];
  isLoadingStaff?: boolean;
  isLoadingStock?: boolean;
  isLoadingMovements?: boolean;
  isLoadingRouters?: boolean;
  staffError?: Error | string | null;
  stockError?: Error | string | null;
  movementsError?: Error | string | null;
  routersError?: Error | string | null;
  isStaffForbidden?: boolean;
  isMovementsForbidden?: boolean;
  isRoutersForbidden?: boolean;
  onRetryStaff?: () => void;
  onRetryStock?: () => void;
  onRetryMovements?: () => void;
  onRetryRouters?: () => void;
  totalStock?: number;
  totalStaff?: number;
  totalMovements?: number;
  totalRouters?: number;
  onBack: () => void;
  onEdit?: (warehouse: WarehouseRow) => void;
  onDeactivate?: (warehouse: WarehouseRow) => void;
  canManage?: boolean;
  capabilities?: WarehouseCapabilities;
}

const DETAIL_TABS = ["stock", "staff", "movements", "routers"] as const;
type DetailTab = (typeof DETAIL_TABS)[number];

export function WarehouseDetail({
  warehouse,
  managerName,
  staff,
  stock,
  movements,
  routers,
  isLoadingStaff = false,
  isLoadingStock = false,
  isLoadingMovements = false,
  isLoadingRouters = false,
  staffError = null,
  stockError = null,
  movementsError = null,
  routersError = null,
  isStaffForbidden = false,
  isMovementsForbidden = false,
  isRoutersForbidden = false,
  onRetryStaff,
  onRetryStock,
  onRetryMovements,
  onRetryRouters,
  totalStock,
  totalStaff,
  totalMovements,
  totalRouters,
  onBack,
  onEdit,
  onDeactivate,
  canManage: _canManage = false,
  capabilities,
}: WarehouseDetailProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>("stock");
  const tabRefs = useRef<Partial<Record<DetailTab, HTMLButtonElement | null>>>({});

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, currentTab: DetailTab) {
    const currentIndex = DETAIL_TABS.indexOf(currentTab);
    let nextTab: DetailTab | null = null;

    if (event.key === "ArrowLeft") {
      nextTab = DETAIL_TABS[(currentIndex + 1) % DETAIL_TABS.length];
    } else if (event.key === "ArrowRight") {
      nextTab = DETAIL_TABS[(currentIndex - 1 + DETAIL_TABS.length) % DETAIL_TABS.length];
    } else if (event.key === "Home") {
      nextTab = DETAIL_TABS[0];
    } else if (event.key === "End") {
      nextTab = DETAIL_TABS[DETAIL_TABS.length - 1];
    }

    if (nextTab) {
      event.preventDefault();
      setActiveTab(nextTab);
      tabRefs.current[nextTab]?.focus();
    }
  }

  // Fail-closed write permissions: only allow edit/deactivate when explicitly authorized
  const canEdit = Boolean(capabilities?.edit);
  const canDeactivate = Boolean(capabilities?.deactivate);

  const resolvedStockError = typeof stockError === "string" ? new Error(stockError) : stockError;
  const resolvedStaffError = typeof staffError === "string" ? new Error(staffError) : staffError;
  const resolvedMovementsError =
    typeof movementsError === "string" ? new Error(movementsError) : movementsError;
  const resolvedRoutersError =
    typeof routersError === "string" ? new Error(routersError) : routersError;

  const lowStockItems = (stock ?? []).filter((item) => item.quantity <= item.lowStockThreshold);

  // Authoritative counts only when supplied (do not fabricate zero when omitted)
  const authoritativeStockCount =
    typeof totalStock === "number" ? totalStock : stock !== undefined ? stock.length : undefined;
  const authoritativeStaffCount =
    typeof totalStaff === "number" ? totalStaff : staff !== undefined ? staff.length : undefined;
  const authoritativeMovementsCount =
    typeof totalMovements === "number"
      ? totalMovements
      : movements !== undefined
        ? movements.length
        : undefined;
  const authoritativeRouterCount =
    typeof totalRouters === "number"
      ? totalRouters
      : routers !== undefined
        ? routers.length
        : undefined;

  // Truthful manager label
  const resolvedManagerLabel =
    managerName ??
    warehouse.managerName ??
    (warehouse.managerId ? "مدير مسجل (المعرف متاح)" : "بدون مدير مخزن حاليًا");

  return (
    <div className="space-y-6" dir="rtl">
      {/* Header and Back Navigation */}
      <section className="space-y-5 rounded-2xl border bg-card p-6 shadow-sm">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-teal-700 hover:underline dark:text-teal-300"
        >
          <ArrowRight className="h-4 w-4" />
          العودة إلى قائمة المخازن
        </button>

        <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-5">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-foreground">{warehouse.name}</h1>
              <span
                className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  warehouse.isActive
                    ? "border border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-300"
                    : "border border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400"
                }`}
              >
                {warehouse.isActive ? "نشط" : "معطل"}
              </span>
            </div>

            <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
              <MapPin className="h-4 w-4 shrink-0 text-slate-400" />
              {warehouse.address}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {canEdit && onEdit && (
              <button
                type="button"
                onClick={() => onEdit(warehouse)}
                className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-700"
                aria-label={`تعديل بيانات ${warehouse.name}`}
              >
                <Pencil className="h-4 w-4" />
                تعديل المخزن
              </button>
            )}

            {canDeactivate && warehouse.isActive && onDeactivate && (
              <button
                type="button"
                onClick={() => onDeactivate(warehouse)}
                className="inline-flex items-center gap-2 rounded-lg border border-amber-200 px-4 py-2.5 text-sm font-semibold text-amber-700 transition-colors hover:bg-amber-50 dark:border-amber-900/50 dark:text-amber-400 dark:hover:bg-amber-950/30"
                aria-label={`تعطيل ${warehouse.name}`}
              >
                <PowerOff className="h-4 w-4" />
                تعطيل المخزن
              </button>
            )}
          </div>
        </div>

        {/* Real Info Grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border p-4 bg-background">
            <p className="text-xs text-muted-foreground">خط العرض (Latitude)</p>
            <p className="mt-1.5 font-mono text-base font-semibold" dir="ltr">
              {warehouse.latitude.toFixed(6)}
            </p>
          </div>

          <div className="rounded-xl border p-4 bg-background">
            <p className="text-xs text-muted-foreground">خط الطول (Longitude)</p>
            <p className="mt-1.5 font-mono text-base font-semibold" dir="ltr">
              {warehouse.longitude.toFixed(6)}
            </p>
          </div>

          <div className="rounded-xl border p-4 bg-background">
            <p className="text-xs text-muted-foreground">السياج الجغرافي للحضور</p>
            <p className="mt-1.5 flex items-center gap-1.5 text-base font-bold text-teal-700 dark:text-teal-300">
              <ShieldAlert className="h-4 w-4" />
              {warehouse.geofenceRadiusMeters ?? 150} متر
            </p>
          </div>

          <div className="rounded-xl border p-4 bg-background">
            <p className="text-xs text-muted-foreground">المدير المسؤول</p>
            <p className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold truncate text-foreground">
              <UserCheck className="h-4 w-4 text-slate-400 shrink-0" />
              <span className="truncate">{resolvedManagerLabel}</span>
            </p>
          </div>
        </div>
      </section>

      {/* Low Stock Banner if low stock items exist */}
      {lowStockItems.length > 0 && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold text-sm">تنبيه انخفاض المخزون</p>
            <p className="mt-1 text-xs">
              يوجد {lowStockItems.length} صنف يحتاج إلى مراجعة مستوى المخزون، بما في ذلك الأصناف
              التي نفدت كميتها بالكامل.
            </p>
          </div>
        </div>
      )}

      {/* Tabs navigation */}
      <div className="border-b">
        <div
          role="tablist"
          aria-label="أقسام تفاصيل المخزن"
          className="flex space-x-reverse space-x-6 text-sm font-medium"
        >
          <button
            ref={(el) => {
              tabRefs.current.stock = el;
            }}
            type="button"
            role="tab"
            id="warehouse-tab-stock"
            aria-selected={activeTab === "stock"}
            aria-controls="warehouse-panel-stock"
            tabIndex={activeTab === "stock" ? 0 : -1}
            onClick={() => setActiveTab("stock")}
            onKeyDown={(e) => handleTabKeyDown(e, "stock")}
            className={`inline-flex items-center gap-2 border-b-2 py-3 px-1 transition-colors ${
              activeTab === "stock"
                ? "border-teal-600 text-teal-600 dark:border-teal-400 dark:text-teal-400 font-bold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Package className="h-4 w-4" />
            الأصناف والمخزون
            {authoritativeStockCount !== undefined && !isLoadingStock && !resolvedStockError
              ? ` (${authoritativeStockCount})`
              : ""}
          </button>

          <button
            ref={(el) => {
              tabRefs.current.staff = el;
            }}
            type="button"
            role="tab"
            id="warehouse-tab-staff"
            aria-selected={activeTab === "staff"}
            aria-controls="warehouse-panel-staff"
            tabIndex={activeTab === "staff" ? 0 : -1}
            onClick={() => setActiveTab("staff")}
            onKeyDown={(e) => handleTabKeyDown(e, "staff")}
            className={`inline-flex items-center gap-2 border-b-2 py-3 px-1 transition-colors ${
              activeTab === "staff"
                ? "border-teal-600 text-teal-600 dark:border-teal-400 dark:text-teal-400 font-bold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Users className="h-4 w-4" />
            الموظفون التابعون
            {authoritativeStaffCount !== undefined &&
            !isLoadingStaff &&
            !isStaffForbidden &&
            !resolvedStaffError
              ? ` (${authoritativeStaffCount})`
              : ""}
          </button>

          <button
            ref={(el) => {
              tabRefs.current.movements = el;
            }}
            type="button"
            role="tab"
            id="warehouse-tab-movements"
            aria-selected={activeTab === "movements"}
            aria-controls="warehouse-panel-movements"
            tabIndex={activeTab === "movements" ? 0 : -1}
            onClick={() => setActiveTab("movements")}
            onKeyDown={(e) => handleTabKeyDown(e, "movements")}
            className={`inline-flex items-center gap-2 border-b-2 py-3 px-1 transition-colors ${
              activeTab === "movements"
                ? "border-teal-600 text-teal-600 dark:border-teal-400 dark:text-teal-400 font-bold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <History className="h-4 w-4" />
            حركات المخزون
            {authoritativeMovementsCount !== undefined &&
            !isLoadingMovements &&
            !isMovementsForbidden &&
            !resolvedMovementsError
              ? ` (${authoritativeMovementsCount})`
              : ""}
          </button>

          <button
            ref={(el) => {
              tabRefs.current.routers = el;
            }}
            type="button"
            role="tab"
            id="warehouse-tab-routers"
            aria-selected={activeTab === "routers"}
            aria-controls="warehouse-panel-routers"
            tabIndex={activeTab === "routers" ? 0 : -1}
            onClick={() => setActiveTab("routers")}
            onKeyDown={(e) => handleTabKeyDown(e, "routers")}
            className={`inline-flex items-center gap-2 border-b-2 py-3 px-1 transition-colors ${
              activeTab === "routers"
                ? "border-teal-600 text-teal-600 dark:border-teal-400 dark:text-teal-400 font-bold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Router className="h-4 w-4" />
            أجهزة الراوتر بالمخزن
            {authoritativeRouterCount !== undefined &&
            !isLoadingRouters &&
            !isRoutersForbidden &&
            !resolvedRoutersError
              ? ` (${authoritativeRouterCount})`
              : ""}
          </button>
        </div>
      </div>

      {/* Tab Panels */}
      {activeTab === "stock" && (
        <section
          role="tabpanel"
          id="warehouse-panel-stock"
          aria-labelledby="warehouse-tab-stock"
          className="space-y-4 rounded-2xl border bg-card p-5 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold">الأصناف المتاحة في المخزن</h3>
            {onRetryStock && (
              <button
                type="button"
                onClick={onRetryStock}
                className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
              >
                <RefreshCw className="h-3 w-3" />
                تحديث
              </button>
            )}
          </div>
          <WarehouseStockTable
            items={stock ?? []}
            isLoading={isLoadingStock}
            error={resolvedStockError}
            onRetry={onRetryStock}
          />
        </section>
      )}

      {activeTab === "staff" && (
        <section
          role="tabpanel"
          id="warehouse-panel-staff"
          aria-labelledby="warehouse-tab-staff"
          className="space-y-4 rounded-2xl border bg-card p-5 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold">الموظفون والفنيون المعينون</h3>
            {!isStaffForbidden && onRetryStaff && (
              <button
                type="button"
                onClick={onRetryStaff}
                className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
              >
                <RefreshCw className="h-3 w-3" />
                تحديث
              </button>
            )}
          </div>
          {isStaffForbidden ? (
            <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
              بيانات موظفي المستودع مخصصة للإدارة ومسؤولي المستودعات فقط.
            </div>
          ) : (
            <WarehouseStaffTable
              staff={staff ?? []}
              isLoading={isLoadingStaff}
              error={resolvedStaffError}
              onRetry={onRetryStaff}
            />
          )}
        </section>
      )}

      {activeTab === "movements" && (
        <section
          role="tabpanel"
          id="warehouse-panel-movements"
          aria-labelledby="warehouse-tab-movements"
          className="space-y-4 rounded-2xl border bg-card p-5 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold">سجل حركات الوارد والصادر والمرتجعات</h3>
            {!isMovementsForbidden && onRetryMovements && (
              <button
                type="button"
                onClick={onRetryMovements}
                className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
              >
                <RefreshCw className="h-3 w-3" />
                تحديث
              </button>
            )}
          </div>
          {isMovementsForbidden ? (
            <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
              سجل حركات المستودع مخصص للإدارة ومسؤولي المستودعات فقط.
            </div>
          ) : (
            <WarehouseMovementsTable
              movements={movements ?? []}
              isLoading={isLoadingMovements}
              error={resolvedMovementsError}
              onRetry={onRetryMovements}
            />
          )}
        </section>
      )}

      {activeTab === "routers" && (
        <section
          role="tabpanel"
          id="warehouse-panel-routers"
          aria-labelledby="warehouse-tab-routers"
          className="space-y-4 rounded-2xl border bg-card p-5 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold">أجهزة الراوتر المسجلة في المخزن</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                الأجهزة الموجودة فعليًا في هذا المخزن والتي تؤثر (مع العهدة النشطة والمخزون
                والموظفين) على إمكانية تعطيله.
              </p>
            </div>
            {!isRoutersForbidden && onRetryRouters && (
              <button
                type="button"
                onClick={onRetryRouters}
                className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
              >
                <RefreshCw className="h-3 w-3" />
                تحديث
              </button>
            )}
          </div>

          {/* Loading State */}
          {isLoadingRouters && (
            <div className="flex items-center justify-center p-8 text-sm text-muted-foreground gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
              <span>جاري تحميل بيانات أجهزة الراوتر بالمخزن...</span>
            </div>
          )}

          {/* Forbidden State */}
          {!isLoadingRouters && isRoutersForbidden && (
            <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
              عرض أجهزة الراوتر بالمخزن مخصص للمستخدمين المصرح لهم فقط.
            </div>
          )}

          {/* Error State */}
          {!isLoadingRouters && !isRoutersForbidden && resolvedRoutersError && (
            <div
              role="alert"
              className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
                <span>{resolvedRoutersError.message || "تعذر تحميل أجهزة الراوتر."}</span>
              </div>
              {onRetryRouters && (
                <button
                  type="button"
                  onClick={onRetryRouters}
                  className="font-semibold text-red-800 hover:underline dark:text-red-200"
                >
                  إعادة المحاولة
                </button>
              )}
            </div>
          )}

          {/* Honest Unavailable State (when data is completely omitted, never fabricate 0) */}
          {!isLoadingRouters &&
            !isRoutersForbidden &&
            !resolvedRoutersError &&
            routers === undefined && (
              <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                <Info className="mx-auto mb-2 h-5 w-5 text-slate-400" />
                <p>بيانات أجهزة الراوتر غير متاحة حاليًا لهذا المخزن.</p>
              </div>
            )}

          {/* Empty State */}
          {!isLoadingRouters &&
            !isRoutersForbidden &&
            !resolvedRoutersError &&
            routers !== undefined &&
            routers.length === 0 && (
              <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                لا توجد أجهزة راوتر مسجلة في هذا المخزن حاليًا.
              </div>
            )}

          {/* Routers List & Blockers */}
          {!isLoadingRouters &&
            !isRoutersForbidden &&
            !resolvedRoutersError &&
            routers !== undefined &&
            routers.length > 0 && (
              <div className="space-y-4">
                {/* Router Blockers Operational Notice */}
                <div
                  role="status"
                  className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200"
                >
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div className="text-xs leading-relaxed">
                    <p className="font-semibold">مانع تشغيلي متعلق بالراوترات:</p>
                    <p className="mt-1">
                      يوجد {authoritativeRouterCount ?? routers.length} جهاز راوتر مسجل في هذا
                      المخزن. تشكل الراوترات الموجودة بالمخزن (إلى جانب العهدة النشطة) مانعًا رسميًا
                      لتعطيل المخزن حتى يتم نقلها أو تسوية العهد أو إعادة تعيينها لمخزن آخر.
                    </p>
                  </div>
                </div>

                {/* Table of located routers */}
                <div className="overflow-x-auto rounded-xl border">
                  <table className="w-full text-right text-xs" aria-label="أجهزة الراوتر بالمخزن">
                    <thead className="border-b bg-muted/50 font-semibold text-muted-foreground">
                      <tr>
                        <th className="p-3">الرقم التسلسلي</th>
                        <th className="p-3">الموديل</th>
                        <th className="p-3">الحالة التشغيلية</th>
                        <th className="p-3">الحالة المادية</th>
                        <th className="p-3">ملاحظات المانع</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {routers.map((router) => (
                        <tr key={router.id} className="hover:bg-muted/40 transition-colors">
                          <td className="p-3 font-mono font-medium" dir="ltr">
                            {router.serialNumber}
                          </td>
                          <td className="p-3">{router.model}</td>
                          <td className="p-3">
                            <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                              {router.status}
                            </span>
                          </td>
                          <td className="p-3">{router.physicalCondition}</td>
                          <td className="p-3 text-muted-foreground">
                            {router.blockerReason || "راوتر موجود في المخزن (مانع تعطيل)"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
        </section>
      )}
    </div>
  );
}
