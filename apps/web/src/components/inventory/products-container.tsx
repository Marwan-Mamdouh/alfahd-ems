"use client";

import { useMemo, useState } from "react";
import {
  Archive,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
} from "lucide-react";

import { useAuthStore } from "@/core/auth/auth.store";
import { getProductCapabilities } from "@/core/permissions/permissions";
import {
  useProducts,
  useProduct,
  useCreateProduct,
  useUpdateProduct,
  useDeleteProduct,
  useReactivateProduct,
  extractErrorMessage,
} from "@/core/query/use-products";
import type { CreateProductDto, UpdateProductDto } from "@/core/api/types";

import { InventoryItemsTable } from "./inventory-items-table";
import { InventoryItemForm } from "./inventory-item-form";
import { ProductDeactivateDialog } from "./product-deactivate-dialog";
import type { InventoryItemFormValues, InventoryItemRow } from "./types";

type ProductsViewMode = "list" | "create" | "edit" | "detail";

const PAGE_SIZE = 20;

function toProductPayload(values: InventoryItemFormValues): CreateProductDto {
  return {
    name: values.name,
    sku: values.sku,
    model: values.model,
    category: values.category,
    description: values.description ? values.description : null,
    lowStockThreshold: Number(values.lowStockThreshold),
  };
}

export function ProductsContainer() {
  const user = useAuthStore((s) => s.user);
  const capabilities = useMemo(
    () => getProductCapabilities(user?.role ?? null),
    [user?.role]
  );
  const canCreate = capabilities.create;
  const canEdit = capabilities.edit;
  const canDeactivate = capabilities.deactivate;
  const canReactivate = capabilities.reactivate;

  const [viewMode, setViewMode] = useState<ProductsViewMode>("list");
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [deactivatingItem, setDeactivatingItem] = useState<InventoryItemRow | null>(null);
  const [reactivateError, setReactivateError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [isLowStock, setIsLowStock] = useState(false);
  const [activeOnly, setActiveOnly] = useState(true);
  const [page, setPage] = useState(1);

  const queryParams = useMemo(
    () => ({
      search: search.trim() || undefined,
      category: category.trim() || undefined,
      isLowStock: isLowStock || undefined,
      activeOnly: activeOnly || undefined,
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    }),
    [search, category, isLowStock, activeOnly, page]
  );

  const {
    products: rawProducts,
    total,
    isLoading,
    isPlaceholderData,
    error: productsError,
    refetch,
  } = useProducts(queryParams);

  const {
    product: detailProduct,
    isLoading: isDetailLoading,
    error: detailError,
    refetch: refetchDetail,
  } = useProduct(selectedProductId ?? undefined, {
    enabled: Boolean(selectedProductId) && (viewMode === "detail" || viewMode === "edit"),
  });

  const createMutation = useCreateProduct();
  const updateMutation = useUpdateProduct();
  const deleteMutation = useDeleteProduct();
  const reactivateMutation = useReactivateProduct();

  const items: InventoryItemRow[] = useMemo(
    () =>
      rawProducts.map((p) => ({
        id: p.id,
        name: p.name,
        sku: p.sku,
        model: p.model,
        category: p.category,
        description: p.description,
        lowStockThreshold: p.lowStockThreshold,
        isSerialized: p.isSerialized,
        isActive: p.isActive,
      })),
    [rawProducts]
  );

  const selectedListRow = useMemo(
    () => items.find((item) => item.id === selectedProductId) ?? null,
    [items, selectedProductId]
  );

  const activeProduct = detailProduct
    ? {
        id: detailProduct.id,
        name: detailProduct.name,
        sku: detailProduct.sku,
        model: detailProduct.model,
        category: detailProduct.category,
        description: detailProduct.description,
        lowStockThreshold: detailProduct.lowStockThreshold,
        isSerialized: detailProduct.isSerialized,
        isActive: detailProduct.isActive,
        totalStock: detailProduct.totalStock,
        isLowStock: detailProduct.isLowStock,
      }
    : selectedListRow
      ? {
          ...selectedListRow,
          totalStock: undefined,
          isLowStock: undefined,
        }
      : null;

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function handleSearchChange(value: string) {
    setSearch(value);
    setPage(1);
  }

  function handleCategoryChange(value: string) {
    setCategory(value);
    setPage(1);
  }

  function handleLowStockChange(checked: boolean) {
    setIsLowStock(checked);
    setPage(1);
  }

  function handleActiveOnlyChange(checked: boolean) {
    setActiveOnly(checked);
    setPage(1);
  }

  function handleBackToList() {
    setSelectedProductId(null);
    setReactivateError(null);
    setViewMode("list");
  }

  async function handleDeactivateConfirm(item: InventoryItemRow) {
    try {
      await deleteMutation.mutateAsync(item.id);
    } catch (err) {
      throw new Error(extractErrorMessage(err, "تعذر تعطيل الصنف."));
    }
  }

  async function handleReactivate(id: string) {
    setReactivateError(null);
    try {
      await reactivateMutation.mutateAsync(id);
    } catch (err) {
      setReactivateError(extractErrorMessage(err, "تعذر إعادة تفعيل الصنف."));
    }
  }

  async function handleCreateSubmit(values: InventoryItemFormValues) {
    const dto = toProductPayload(values);
    try {
      await createMutation.mutateAsync(dto);
      handleBackToList();
    } catch (err) {
      throw new Error(extractErrorMessage(err, "تعذر إنشاء الصنف."));
    }
  }

  async function handleUpdateSubmit(values: InventoryItemFormValues) {
    if (!selectedProductId) return;
    const dto: UpdateProductDto = toProductPayload(values);
    try {
      await updateMutation.mutateAsync({ id: selectedProductId, dto });
      handleBackToList();
    } catch (err) {
      throw new Error(extractErrorMessage(err, "تعذر تحديث بيانات الصنف."));
    }
  }

  return (
    <div className="space-y-6" dir="rtl">
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-l from-teal-700 via-teal-600 to-teal-500 p-6 text-white shadow-sm">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/15">
              <Package className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">كتالوج الأصناف والمنتجات</h1>
              <p className="mt-1 text-sm text-white/80">
                استعراض وإدارة أصناف الشبكات والمعدات وحدود إعادة الطلب
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void refetch();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-xs font-medium transition-colors hover:bg-white/20"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              تحديث
            </button>
            <span className="rounded-full bg-white/15 px-4 py-2 text-sm font-semibold">
              {total.toLocaleString("ar-EG")} صنف
            </span>
          </div>
        </div>
      </div>

      {viewMode === "list" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card p-4 shadow-sm">
            <div className="flex flex-1 flex-wrap items-center gap-3">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  aria-label="البحث في الأصناف"
                  value={search}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  placeholder="ابحث بالاسم أو SKU أو الموديل..."
                  className="h-10 w-full rounded-lg border border-input bg-background pe-3 ps-9 text-sm outline-none focus:border-teal-500"
                />
              </div>

              <input
                type="text"
                aria-label="تصفية بالتصنيف"
                value={category}
                onChange={(e) => handleCategoryChange(e.target.value)}
                placeholder="التصنيف..."
                className="h-10 w-44 rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-teal-500"
              />

              <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={isLowStock}
                  onChange={(e) => handleLowStockChange(e.target.checked)}
                  className="h-4 w-4 rounded border-input accent-teal-600"
                />
                المخزون المنخفض فقط
              </label>

              <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={activeOnly}
                  onChange={(e) => handleActiveOnlyChange(e.target.checked)}
                  className="h-4 w-4 rounded border-input accent-teal-600"
                />
                الأصناف النشطة فقط
              </label>
            </div>

            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  setSelectedProductId(null);
                  setViewMode("create");
                }}
                className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg bg-teal-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-700"
              >
                <Plus className="h-4 w-4" />
                إضافة صنف جديد
              </button>
            )}
          </div>

          <section className="rounded-2xl border bg-card p-5 shadow-sm">
            <InventoryItemsTable
              items={items}
              isLoading={isLoading}
              error={productsError ? new Error(productsError) : null}
              onRetry={() => {
                void refetch();
              }}
              onItemClick={(item) => {
                setReactivateError(null);
                setSelectedProductId(item.id);
                setViewMode("detail");
              }}
              onDeactivate={canDeactivate ? (item) => setDeactivatingItem(item) : undefined}
              canDeactivate={canDeactivate}
            />

            {total > 0 && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm">
                <span className="text-muted-foreground">
                  صفحة {page} من {totalPages} (الإجمالي: {total})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1 || isPlaceholderData}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex h-9 items-center gap-1 rounded-lg border px-3 text-xs font-medium hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ChevronRight className="h-4 w-4" />
                    السابق
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages || isPlaceholderData}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex h-9 items-center gap-1 rounded-lg border px-3 text-xs font-medium hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    التالي
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {viewMode === "create" && canCreate && (
        <section className="rounded-2xl border bg-card p-6 shadow-sm">
          <InventoryItemForm
            key="create"
            item={null}
            onSubmit={handleCreateSubmit}
            onCancel={handleBackToList}
            isSubmitting={createMutation.isPending}
          />
        </section>
      )}

      {viewMode === "edit" && canEdit && activeProduct && (
        <section className="rounded-2xl border bg-card p-6 shadow-sm">
          <InventoryItemForm
            key={activeProduct.id}
            item={activeProduct}
            onSubmit={handleUpdateSubmit}
            onCancel={handleBackToList}
            isSubmitting={updateMutation.isPending}
          />
        </section>
      )}

      {viewMode === "detail" && (
        <section className="space-y-5 rounded-2xl border bg-card p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
            <button
              type="button"
              onClick={handleBackToList}
              className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-muted"
            >
              <ArrowRight className="h-4 w-4" />
              العودة للقائمة
            </button>

            <div className="flex flex-wrap items-center gap-2">
              {canEdit && activeProduct && (
                <button
                  type="button"
                  onClick={() => setViewMode("edit")}
                  className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
                >
                  <Pencil className="h-4 w-4" />
                  تعديل الصنف
                </button>
              )}

              {canDeactivate && activeProduct && activeProduct.isActive !== false && (
                <button
                  type="button"
                  onClick={() => setDeactivatingItem(activeProduct)}
                  className="inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-900/50"
                >
                  <Archive className="h-4 w-4" />
                  تعطيل الصنف
                </button>
              )}

              {canReactivate && activeProduct && activeProduct.isActive === false && (
                <button
                  type="button"
                  disabled={reactivateMutation.isPending}
                  onClick={() => {
                    void handleReactivate(activeProduct.id);
                  }}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RotateCcw className="h-4 w-4" />
                  {reactivateMutation.isPending ? "جاري إعادة التفعيل..." : "إعادة تفعيل الصنف"}
                </button>
              )}
            </div>
          </div>

          {reactivateError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              {reactivateError}
            </div>
          )}

          {detailError && (
            <div
              role="alert"
              className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              <span>{detailError}</span>
              <button
                type="button"
                onClick={() => {
                  void refetchDetail();
                }}
                className="rounded border border-red-300 px-2.5 py-1 text-xs font-medium hover:bg-red-100"
              >
                إعادة المحاولة
              </button>
            </div>
          )}

          {isDetailLoading && !activeProduct ? (
            <p className="text-sm text-muted-foreground">جاري تحميل بيانات الصنف...</p>
          ) : activeProduct ? (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-bold text-foreground">{activeProduct.name}</h2>
                <p className="mt-1 text-sm text-muted-foreground" dir="ltr">
                  {activeProduct.sku}
                </p>
              </div>

              <dl className="grid grid-cols-1 gap-4 rounded-xl border bg-muted/20 p-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <dt className="text-xs text-muted-foreground">الموديل</dt>
                  <dd className="mt-1 text-sm font-medium">{activeProduct.model}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">التصنيف</dt>
                  <dd className="mt-1 text-sm font-medium">{activeProduct.category}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">حد انخفاض المخزون</dt>
                  <dd className="mt-1 text-sm font-medium">
                    {activeProduct.lowStockThreshold ?? 0}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">إجمالي المخزون</dt>
                  <dd className="mt-1 flex items-center gap-2 text-sm font-medium">
                    <span>
                      {activeProduct.totalStock !== undefined ? activeProduct.totalStock : "—"}
                    </span>
                    {activeProduct.isLowStock && (
                      <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                        مخزون منخفض
                      </span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">الحالة</dt>
                  <dd className="mt-1 text-sm font-medium">
                    {activeProduct.isActive !== false ? "نشط" : "معطّل / مؤرشف"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">تتبع تسلسلي</dt>
                  <dd className="mt-1 text-sm font-medium">
                    {activeProduct.isSerialized ? "نعم" : "لا"}
                  </dd>
                </div>
              </dl>

              {activeProduct.description && (
                <div>
                  <h3 className="text-sm font-semibold text-foreground">الوصف</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{activeProduct.description}</p>
                </div>
              )}
            </div>
          ) : null}
        </section>
      )}
      {deactivatingItem && (
        <ProductDeactivateDialog
          item={deactivatingItem}
          isOpen={Boolean(deactivatingItem)}
          onClose={() => setDeactivatingItem(null)}
          onConfirm={handleDeactivateConfirm}
          isSubmitting={deleteMutation.isPending}
        />
      )}
    </div>
  );
}
