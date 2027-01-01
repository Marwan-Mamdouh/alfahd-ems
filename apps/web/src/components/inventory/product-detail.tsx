"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Package,
  Pencil,
  Archive,
  RotateCcw,
  AlertTriangle,
  Warehouse,
  History,
  Hash,
  ShieldAlert,
  Loader2,
} from "lucide-react";

import { InventoryStockTable } from "./inventory-stock-table";
import { InventoryMovementsTable } from "./inventory-movements-table";
import type {
  ProductRow,
  InventoryStockRow,
  InventoryMovementRow,
  ProductCapabilities,
} from "./types";

export interface ProductDetailProps {
  product: ProductRow;
  stocks?: InventoryStockRow[];
  movements?: InventoryMovementRow[];
  isLoadingStocks?: boolean;
  isLoadingMovements?: boolean;
  stocksError?: Error | string | null;
  movementsError?: Error | string | null;
  onRetryStocks?: () => void;
  onRetryMovements?: () => void;
  onBack: () => void;
  onEdit?: (product: ProductRow) => void;
  onDeactivate?: (product: ProductRow) => void;
  onReactivate?: (product: ProductRow) => void | Promise<void>;
  isReactivating?: boolean;
  reactivateError?: string | null;
  capabilities?: ProductCapabilities;
  routersHref?: string;
  onNavigateToRouters?: () => void;
  movementsPage?: number;
  movementsPageSize?: number;
  movementsTotal?: number;
  onMovementsPageChange?: (page: number) => void;
}

export function ProductDetail({
  product,
  stocks = [],
  movements = [],
  isLoadingStocks = false,
  isLoadingMovements = false,
  stocksError = null,
  movementsError = null,
  onRetryStocks,
  onRetryMovements,
  onBack,
  onEdit,
  onDeactivate,
  onReactivate,
  isReactivating = false,
  reactivateError = null,
  capabilities,
  routersHref,
  onNavigateToRouters,
  movementsPage,
  movementsPageSize,
  movementsTotal,
  onMovementsPageChange,
}: ProductDetailProps) {
  const [activeTab, setActiveTab] = useState<"stocks" | "movements">("stocks");
  const [localReactivating, setLocalReactivating] = useState(false);
  const [localReactivateError, setLocalReactivateError] = useState<string | null>(null);

  const canEdit = capabilities?.edit === true;
  const canDeactivate = capabilities?.deactivate === true;
  const canReactivate = capabilities?.reactivate === true;
  const reactivating = isReactivating || localReactivating;

  // Authoritative global values must come from the product DTO, never partial-page stock rows.
  const totalStock = typeof product.totalStock === "number" ? product.totalStock : null;
  const isLowStock = typeof product.isLowStock === "boolean" ? product.isLowStock : null;

  const resolvedStocksError =
    typeof stocksError === "string" ? new Error(stocksError) : stocksError;
  const resolvedMovementsError =
    typeof movementsError === "string" ? new Error(movementsError) : movementsError;

  const activeReactivateError = reactivateError || localReactivateError;
  const trimmedRoutersHref = routersHref?.trim() || undefined;

  async function handleReactivate() {
    if (!onReactivate || reactivating) return;

    setLocalReactivateError(null);
    try {
      setLocalReactivating(true);
      await onReactivate(product);
    } catch (error) {
      setLocalReactivateError(
        error instanceof Error ? error.message : "تعذر إعادة تفعيل الصنف. يرجى المحاولة مرة أخرى."
      );
    } finally {
      setLocalReactivating(false);
    }
  }

  return (
    <div className="space-y-6" dir="rtl">
      {/* Header and Back navigation */}
      <section className="space-y-5 rounded-2xl border bg-card p-6 shadow-sm">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-teal-700 hover:underline dark:text-teal-300"
        >
          <ArrowRight className="h-4 w-4" />
          العودة إلى كتالوج الأصناف
        </button>

        <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-5">
          <div className="flex items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
              <Package className="h-7 w-7" />
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-bold text-foreground">{product.name}</h1>
                <span
                  className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    product.isActive
                      ? "border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : "border border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                  }`}
                >
                  {product.isActive ? "نشط" : "معطّل / مؤرشف"}
                </span>

                {product.isSerialized && (
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-900/60 dark:text-amber-300">
                    صنف متتبع بالسيريال
                  </span>
                )}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1 font-mono font-medium">
                  <Hash className="h-3.5 w-3.5" />
                  {product.sku}
                </span>
                <span>•</span>
                <span>الموديل: {product.model}</span>
                <span>•</span>
                <span>التصنيف: {product.category}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEdit && onEdit && (
              <button
                type="button"
                onClick={() => onEdit(product)}
                className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-700"
                aria-label={`تعديل بيانات ${product.name}`}
              >
                <Pencil className="h-4 w-4" />
                تعديل الصنف
              </button>
            )}

            {canDeactivate && product.isActive && onDeactivate && (
              <button
                type="button"
                onClick={() => onDeactivate(product)}
                className="inline-flex items-center gap-2 rounded-lg border border-amber-200 px-4 py-2.5 text-sm font-semibold text-amber-700 transition-colors hover:bg-amber-50 dark:border-amber-900/50 dark:text-amber-400 dark:hover:bg-amber-950/30"
                aria-label={`تعطيل ${product.name}`}
              >
                <Archive className="h-4 w-4" />
                تعطيل الصنف
              </button>
            )}

            {canReactivate && !product.isActive && onReactivate && (
              <button
                type="button"
                disabled={reactivating}
                onClick={handleReactivate}
                className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
                aria-label={`إعادة تفعيل ${product.name}`}
              >
                {reactivating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RotateCcw className="h-4 w-4" />
                )}
                {reactivating ? "جاري إعادة التفعيل..." : "إعادة تفعيل الصنف"}
              </button>
            )}
          </div>
        </div>

        {activeReactivateError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <div>
              <p className="font-semibold">تعذر إعادة تفعيل الصنف:</p>
              <p className="mt-0.5">{activeReactivateError}</p>
            </div>
          </div>
        )}

        {/* Product Attributes Overview */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border bg-background p-4">
            <p className="text-xs text-muted-foreground">رمز الصنف (SKU)</p>
            <p className="mt-1.5 font-mono text-base font-semibold" dir="ltr">
              {product.sku}
            </p>
          </div>

          <div className="rounded-xl border bg-background p-4">
            <p className="text-xs text-muted-foreground">إجمالي الرصيد بالمستودعات</p>
            <p className="mt-1.5 text-base font-bold text-foreground">
              {totalStock !== null ? `${totalStock.toLocaleString("ar-EG")} وحدة` : "غير متوفر"}
            </p>
          </div>

          <div className="rounded-xl border bg-background p-4">
            <p className="text-xs text-muted-foreground">حد التنبيه (Low Stock Threshold)</p>
            <p className="mt-1.5 text-base font-bold text-teal-700 dark:text-teal-300">
              {(product.lowStockThreshold ?? 10).toLocaleString("ar-EG")} وحدة
            </p>
          </div>

          <div className="rounded-xl border bg-background p-4">
            <p className="text-xs text-muted-foreground">حالة توفر المخزون</p>
            <p
              className={`mt-1.5 text-sm font-semibold ${
                isLowStock === null
                  ? "text-muted-foreground"
                  : isLowStock && totalStock === 0
                    ? "text-red-600"
                    : isLowStock
                      ? "text-amber-600"
                      : "text-emerald-600"
              }`}
            >
              {isLowStock === null
                ? "غير متوفر"
                : isLowStock && totalStock === 0
                  ? "نفد المخزون بالكامل"
                  : isLowStock
                    ? "مخزون منخفض"
                    : "متوفر بكمية كافية"}
            </p>
          </div>
        </div>

        {product.description && (
          <div className="rounded-xl border bg-muted/20 p-4 text-xs leading-relaxed text-muted-foreground">
            <span className="font-semibold text-foreground">الوصف والملاحظات: </span>
            {product.description}
          </div>
        )}
      </section>

      {/* Phase 4: Serialized Product Guardrail Banner */}
      {product.isSerialized && (
        <div
          role="region"
          aria-label="تنبيه الأجهزة المتبعة بالسيريال"
          className="rounded-2xl border border-amber-300 bg-amber-50/80 p-5 text-amber-950 shadow-xs dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <div className="flex items-start gap-3.5">
            <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="space-y-2">
              <h3 className="text-base font-bold">
                صنف خاضع للتتبع الفردي برقم السيريال (Serial Number)
              </h3>
              <p className="max-w-3xl text-xs leading-relaxed opacity-90">
                هذا الصنف خاضع لإدارة الأصول والتتبع الفردي برقم السيريال (راوترات وأجهزة معرّفة).
                يمنع النظام الحركات الكمية المجردة عليه لحماية دورة حياة العهدة والتتبع. يتم تسجيل
                استلام، صرف، فحص، وانتقال هذه الأجهزة حصرياً من خلال شاشة إدارة الراوترات.
              </p>
              {(trimmedRoutersHref || onNavigateToRouters) && (
                <div className="pt-1">
                  {trimmedRoutersHref ? (
                    <Link
                      href={trimmedRoutersHref}
                      onClick={onNavigateToRouters}
                      className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-700"
                    >
                      الانتقال إلى شاشة إدارة الراوترات
                      <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={onNavigateToRouters}
                      className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-700"
                    >
                      الانتقال إلى شاشة إدارة الراوترات
                      <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Low stock alert */}
      {isLowStock === true && !product.isSerialized && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div className="text-xs">
            <p className="text-sm font-semibold">
              {totalStock === 0 ? "تنبيه نفاد المخزون:" : "تنبيه انخفاض المخزون:"}
            </p>
            <p className="mt-1">
              {totalStock !== null
                ? `الرصيد الإجمالي الحالي (${totalStock.toLocaleString("ar-EG")}) وصل أو قل عن حد التنبيه المحدد (${product.lowStockThreshold.toLocaleString("ar-EG")}). يرجى المبادرة بطلب توريد كميات جديدة.`
                : `الرصيد الإجمالي الحالي وصل أو قل عن حد التنبيه المحدد (${product.lowStockThreshold.toLocaleString("ar-EG")}). يرجى المبادرة بطلب توريد كميات جديدة.`}
            </p>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="border-b">
        <div
          role="tablist"
          aria-label="أقسام تفاصيل الصنف"
          className="flex space-x-reverse space-x-6 text-sm font-medium"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "stocks"}
            onClick={() => setActiveTab("stocks")}
            className={`inline-flex items-center gap-2 border-b-2 px-1 py-3 transition-colors ${
              activeTab === "stocks"
                ? "border-teal-600 font-bold text-teal-600 dark:border-teal-400 dark:text-teal-400"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Warehouse className="h-4 w-4" />
            توزيع الرصيد عبر المخازن ({stocks.length})
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "movements"}
            onClick={() => setActiveTab("movements")}
            className={`inline-flex items-center gap-2 border-b-2 px-1 py-3 transition-colors ${
              activeTab === "movements"
                ? "border-teal-600 font-bold text-teal-600 dark:border-teal-400 dark:text-teal-400"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <History className="h-4 w-4" />
            سجل الحركات الخاصة بالصنف ({movementsTotal ?? movements.length})
          </button>
        </div>
      </div>

      {/* Tab Contents */}
      {activeTab === "stocks" && (
        <section className="space-y-4 rounded-2xl border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold">الأرصدة المتوفرة في المخازن</h3>
          </div>
          <InventoryStockTable
            stocks={stocks}
            isLoading={isLoadingStocks}
            error={resolvedStocksError}
            onRetry={onRetryStocks}
          />
        </section>
      )}

      {activeTab === "movements" && (
        <section className="space-y-4 rounded-2xl border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold">سجل الوارد والصرف والتحويل لهذا الصنف</h3>
          </div>
          <InventoryMovementsTable
            movements={movements}
            isLoading={isLoadingMovements}
            error={resolvedMovementsError}
            onRetry={onRetryMovements}
            page={movementsPage}
            pageSize={movementsPageSize}
            total={movementsTotal}
            onPageChange={onMovementsPageChange}
          />
        </section>
      )}
    </div>
  );
}
