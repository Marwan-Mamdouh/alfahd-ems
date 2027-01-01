"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  History,
  Lock,
  MapPin,
  RotateCw,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import {
  ROUTER_CONDITION_CONFIG,
  ROUTER_STATUS_CONFIG,
  RouterCustodyDisplay,
  formatRouterDate,
  formatRouterLocation,
} from "./router-display";
import type {
  RouterAssignmentItem,
  RouterAuditFeedState,
  RouterConditionHistoryItem,
  RouterStatusHistoryItem,
} from "./types";

export interface RouterTripleAuditProps {
  assignments?: RouterAuditFeedState<RouterAssignmentItem>;
  conditionHistory?: RouterAuditFeedState<RouterConditionHistoryItem>;
  statusHistory?: RouterAuditFeedState<RouterStatusHistoryItem>;
  canView?: boolean;
}

type TabType = "assignments" | "condition" | "status";

const TAB_ORDER: readonly TabType[] = ["assignments", "condition", "status"];

const EMPTY_ASSIGNMENTS: RouterAuditFeedState<RouterAssignmentItem> = { items: [] };
const EMPTY_CONDITION_HISTORY: RouterAuditFeedState<RouterConditionHistoryItem> = { items: [] };
const EMPTY_STATUS_HISTORY: RouterAuditFeedState<RouterStatusHistoryItem> = { items: [] };

function renderErrorMessage(error: string | Error | null | undefined): string | null {
  if (!error) return null;
  return error instanceof Error ? error.message : error;
}

function AuditStatePanel({
  feed,
  loadingLabel,
  emptyLabel,
  children,
}: {
  feed: RouterAuditFeedState<unknown>;
  loadingLabel: string;
  emptyLabel: string;
  children: React.ReactNode;
}) {
  if (feed.isForbidden) {
    return (
      <div
        role="status"
        className="flex flex-col items-center justify-center gap-2 rounded-xl border border-amber-200 bg-amber-50/50 py-8 px-4 text-center text-xs text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-200"
      >
        <Lock className="h-5 w-5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
        <p className="font-semibold">صلاحية محدودة</p>
        <p className="text-muted-foreground">ليس لديك صلاحية عرض هذا السجل الرقابي.</p>
      </div>
    );
  }

  if (feed.isLoading) {
    return (
      <div className="py-8 text-center text-sm text-muted-foreground" role="status">
        {loadingLabel}
      </div>
    );
  }

  const errorMessage = renderErrorMessage(feed.error);
  if (errorMessage) {
    return (
      <div
        role="alert"
        className="flex flex-col items-center justify-center gap-3 rounded-xl border border-rose-200 bg-rose-50/60 py-6 px-4 text-center text-xs text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200"
      >
        <AlertTriangle className="h-5 w-5 text-rose-600" aria-hidden="true" />
        <p className="font-semibold">{errorMessage}</p>
        {feed.onRetry && (
          <button
            type="button"
            onClick={feed.onRetry}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-background px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-200"
          >
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            إعادة المحاولة
          </button>
        )}
      </div>
    );
  }

  if (feed.items.length === 0) {
    return <div className="py-8 text-center text-sm text-muted-foreground">{emptyLabel}</div>;
  }

  return <>{children}</>;
}

function ActorIdentifier({ name, id }: { name?: string | null; id?: string | null }) {
  if (name) {
    return <span className="text-xs text-foreground">{name}</span>;
  }
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">الاسم غير متاح</span>
      {id && (
        <span className="font-mono text-[11px] break-all text-muted-foreground/80" dir="ltr">
          {id}
        </span>
      )}
    </div>
  );
}

export function RouterTripleAudit({
  assignments = EMPTY_ASSIGNMENTS,
  conditionHistory = EMPTY_CONDITION_HISTORY,
  statusHistory = EMPTY_STATUS_HISTORY,
  canView = true,
}: RouterTripleAuditProps) {
  const [activeTab, setActiveTab] = useState<TabType>("assignments");
  const tabRefs = useRef<Partial<Record<TabType, HTMLButtonElement | null>>>({});

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, currentTab: TabType) {
    const currentIndex = TAB_ORDER.indexOf(currentTab);
    let nextTab: TabType | null = null;

    if (event.key === "ArrowLeft") {
      nextTab = TAB_ORDER[(currentIndex + 1) % TAB_ORDER.length];
    } else if (event.key === "ArrowRight") {
      nextTab = TAB_ORDER[(currentIndex - 1 + TAB_ORDER.length) % TAB_ORDER.length];
    } else if (event.key === "Home") {
      nextTab = TAB_ORDER[0];
    } else if (event.key === "End") {
      nextTab = TAB_ORDER[TAB_ORDER.length - 1];
    }

    if (!nextTab) return;

    event.preventDefault();
    setActiveTab(nextTab);
    tabRefs.current[nextTab]?.focus();
  }

  if (!canView) {
    return (
      <div
        role="region"
        aria-label="سجلات التدقيق الرقابي"
        className="flex flex-col items-center justify-center gap-2 rounded-2xl border bg-card p-8 text-center shadow-sm"
        dir="rtl"
      >
        <Lock className="h-6 w-6 text-amber-600" aria-hidden="true" />
        <p className="text-sm font-semibold text-foreground">صلاحية محدودة</p>
        <p className="text-xs text-muted-foreground">
          عرض سجلات التدقيق والعهدة والتغييرات مقصور على مدراء النظام وأمناء المستودعات فقط.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border bg-card shadow-sm" dir="rtl">
      {/* Tab Navigation */}
      <div className="flex border-b bg-muted/30 px-6 pt-4">
        <div
          className="flex gap-2 overflow-x-auto"
          role="tablist"
          aria-label="سجلات التدقيق الثلاثة"
        >
          <button
            ref={(el) => {
              tabRefs.current.assignments = el;
            }}
            id="router-audit-tab-assignments"
            type="button"
            role="tab"
            aria-selected={activeTab === "assignments"}
            aria-controls="router-audit-panel-assignments"
            tabIndex={activeTab === "assignments" ? 0 : -1}
            onClick={() => setActiveTab("assignments")}
            onKeyDown={(e) => handleTabKeyDown(e, "assignments")}
            className={`flex items-center gap-2 border-b-2 px-4 pb-3 text-sm font-semibold transition-colors ${
              activeTab === "assignments"
                ? "border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            سجل العهدة والتخصيصات
            <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-xs">
              {assignments.items.length}
            </span>
          </button>

          <button
            ref={(el) => {
              tabRefs.current.condition = el;
            }}
            id="router-audit-tab-condition"
            type="button"
            role="tab"
            aria-selected={activeTab === "condition"}
            aria-controls="router-audit-panel-condition"
            tabIndex={activeTab === "condition" ? 0 : -1}
            onClick={() => setActiveTab("condition")}
            onKeyDown={(e) => handleTabKeyDown(e, "condition")}
            className={`flex items-center gap-2 border-b-2 px-4 pb-3 text-sm font-semibold transition-colors ${
              activeTab === "condition"
                ? "border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Wrench className="h-4 w-4" aria-hidden="true" />
            سجل الحالة الفيزيائية والموقع
            <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-xs">
              {conditionHistory.items.length}
            </span>
          </button>

          <button
            ref={(el) => {
              tabRefs.current.status = el;
            }}
            id="router-audit-tab-status"
            type="button"
            role="tab"
            aria-selected={activeTab === "status"}
            aria-controls="router-audit-panel-status"
            tabIndex={activeTab === "status" ? 0 : -1}
            onClick={() => setActiveTab("status")}
            onKeyDown={(e) => handleTabKeyDown(e, "status")}
            className={`flex items-center gap-2 border-b-2 px-4 pb-3 text-sm font-semibold transition-colors ${
              activeTab === "status"
                ? "border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <History className="h-4 w-4" aria-hidden="true" />
            سجل دورة الحياة
            <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-xs">
              {statusHistory.items.length}
            </span>
          </button>
        </div>
      </div>

      {/* Tab Panels */}
      <div className="p-6">
        {/* Tab 1: Assignments History */}
        {activeTab === "assignments" && (
          <div
            id="router-audit-panel-assignments"
            className="space-y-4"
            role="tabpanel"
            aria-labelledby="router-audit-tab-assignments"
            aria-label="سجل العهدة والتخصيصات"
          >
            <AuditStatePanel
              feed={assignments}
              loadingLabel="جاري تحميل سجل العهدة والتخصيصات..."
              emptyLabel="لا توجد سجلات عهدة سابقة لهذا الجهاز."
            >
              <div className="overflow-x-auto">
                <table className="w-full text-right text-sm">
                  <thead className="border-b bg-muted/20 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">تغيير العهدة</th>
                      <th className="px-4 py-3">المستلم / الجهة المستلمة</th>
                      <th className="px-4 py-3">المسؤول عن الصرف</th>
                      <th className="px-4 py-3">تاريخ الاستلام</th>
                      <th className="px-4 py-3">حالة العهدة</th>
                      <th className="px-4 py-3">ملاحظات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {assignments.items.map((asgn) => {
                      const isActive = !asgn.releasedAt;
                      const newTargetId =
                        asgn.holderType === "TECHNICIAN"
                          ? asgn.technicianId
                          : asgn.holderType === "WAREHOUSE"
                            ? asgn.warehouseId
                            : (asgn.customerId ?? null);
                      const newTargetName =
                        asgn.holderType === "TECHNICIAN"
                          ? asgn.technicianName
                          : asgn.holderType === "WAREHOUSE"
                            ? asgn.warehouseName
                            : asgn.customerName;

                      return (
                        <tr key={asgn.id} className="transition-colors hover:bg-muted/40">
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {asgn.previousHolderType !== undefined && (
                                <>
                                  <RouterCustodyDisplay
                                    holderType={asgn.previousHolderType}
                                    holderId={asgn.previousHolderId}
                                    holderName={asgn.previousHolderName}
                                  />
                                  <ArrowLeftRight
                                    className="h-3 w-3 shrink-0 text-muted-foreground"
                                    aria-hidden="true"
                                  />
                                </>
                              )}
                              <RouterCustodyDisplay
                                holderType={asgn.holderType}
                                holderId={newTargetId}
                                holderName={newTargetName}
                                warehouseName={asgn.warehouseName}
                                warehouseId={asgn.warehouseId}
                              />
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <ActorIdentifier name={newTargetName} id={newTargetId} />
                          </td>
                          <td className="px-4 py-3">
                            <ActorIdentifier name={asgn.assignedByName} id={asgn.assignedBy} />
                          </td>
                          <td className="px-4 py-3 text-xs">
                            {formatRouterDate(asgn.assignedAt, { includeTime: true })}
                          </td>
                          <td className="px-4 py-3">
                            {isActive ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-700 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-300">
                                <span className="h-1.5 w-1.5 rounded-full bg-teal-600" />
                                عهدة نشطة حالياً
                              </span>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                تم إخلاء العهدة:{" "}
                                {formatRouterDate(asgn.releasedAt, { includeTime: true })}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">
                            {asgn.notes || "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </AuditStatePanel>
          </div>
        )}

        {/* Tab 2: Condition & Location History */}
        {activeTab === "condition" && (
          <div
            id="router-audit-panel-condition"
            className="space-y-4"
            role="tabpanel"
            aria-labelledby="router-audit-tab-condition"
            aria-label="سجل الحالة الفيزيائية والموقع"
          >
            <AuditStatePanel
              feed={conditionHistory}
              loadingLabel="جاري تحميل سجل الحالة والموقع..."
              emptyLabel="لا توجد تعديلات سابقة للحالة الفيزيائية أو الموقع."
            >
              <div className="overflow-x-auto">
                <table className="w-full text-right text-sm">
                  <thead className="border-b bg-muted/20 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">الحالة الفيزيائية (قبل / بعد)</th>
                      <th className="px-4 py-3">الموقع الفيزيائي (قبل / بعد)</th>
                      <th className="px-4 py-3">سبب التعديل / تقرير الفحص</th>
                      <th className="px-4 py-3">المسؤول</th>
                      <th className="px-4 py-3">التاريخ والوقت</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {conditionHistory.items.map((item) => {
                      const beforeLoc = formatRouterLocation({
                        warehouseName: item.fromWarehouseName,
                        warehouseId: item.fromWarehouseId,
                        fallback: "غير محدد",
                      });
                      const afterLoc = formatRouterLocation({
                        warehouseName: item.toWarehouseName,
                        warehouseId: item.toWarehouseId,
                        externalLocation: item.externalLocation,
                        fallback: "غير محدد",
                      });

                      return (
                        <tr key={item.id} className="transition-colors hover:bg-muted/40">
                          <td className="px-4 py-3 text-xs">
                            <span className="inline-flex flex-wrap items-center gap-1.5">
                              <span className="text-muted-foreground line-through">
                                {ROUTER_CONDITION_CONFIG[item.fromCondition]?.auditLabel ??
                                  item.fromCondition}
                              </span>
                              <ArrowLeftRight
                                className="h-3 w-3 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              />
                              <span className="font-semibold text-foreground">
                                {ROUTER_CONDITION_CONFIG[item.toCondition]?.auditLabel ??
                                  item.toCondition}
                              </span>
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <span className="inline-flex flex-wrap items-center gap-1.5 break-all">
                              <MapPin
                                className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              />
                              <span className="text-muted-foreground">{beforeLoc}</span>
                              <ArrowLeftRight
                                className="h-3 w-3 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              />
                              <span className="font-semibold text-foreground">{afterLoc}</span>
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-foreground">
                            {item.reason || "—"}
                          </td>
                          <td className="px-4 py-3">
                            <ActorIdentifier name={item.changedByName} id={item.changedBy} />
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">
                            {formatRouterDate(item.createdAt, { includeTime: true })}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </AuditStatePanel>
          </div>
        )}

        {/* Tab 3: Lifecycle Status History */}
        {activeTab === "status" && (
          <div
            id="router-audit-panel-status"
            className="space-y-4"
            role="tabpanel"
            aria-labelledby="router-audit-tab-status"
            aria-label="سجل دورة الحياة"
          >
            <AuditStatePanel
              feed={statusHistory}
              loadingLabel="جاري تحميل سجل دورة الحياة..."
              emptyLabel="لا توجد انتقالات سابقة مسجلة لدورة الحياة."
            >
              <div className="overflow-x-auto">
                <table className="w-full text-right text-sm">
                  <thead className="border-b bg-muted/20 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">الانتقال (قبل / بعد)</th>
                      <th className="px-4 py-3">سبب الانتقال</th>
                      <th className="px-4 py-3">المسؤول</th>
                      <th className="px-4 py-3">التاريخ والوقت</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {statusHistory.items.map((item) => (
                      <tr key={item.id} className="transition-colors hover:bg-muted/40">
                        <td className="px-4 py-3 text-xs">
                          <span className="inline-flex flex-wrap items-center gap-1.5">
                            <span className="text-muted-foreground line-through">
                              {ROUTER_STATUS_CONFIG[item.fromStatus]?.label ?? item.fromStatus}
                            </span>
                            <ArrowLeftRight
                              className="h-3 w-3 shrink-0 text-muted-foreground"
                              aria-hidden="true"
                            />
                            <span className="font-semibold text-teal-700 dark:text-teal-300">
                              {ROUTER_STATUS_CONFIG[item.toStatus]?.label ?? item.toStatus}
                            </span>
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-foreground">
                          {item.reason || "—"}
                        </td>
                        <td className="px-4 py-3">
                          <ActorIdentifier name={item.changedByName} id={item.changedBy} />
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          {formatRouterDate(item.createdAt, { includeTime: true })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </AuditStatePanel>
          </div>
        )}
      </div>
    </div>
  );
}
