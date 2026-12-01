"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Filter,
  Globe,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  UploadCloud,
  X,
} from "lucide-react";
import { IpStatus } from "@alfahd/types";
import type { IpProps } from "@/phase2-handoff/interfaces";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IpActionDialog } from "./ip-action-dialog";
import { hasIpActionCapability } from "./ip-adapters";
import { IpDetailDialog } from "./ip-detail-dialog";
import { IpForm } from "./ip-form";
import { IpHistoryDialog } from "./ip-history-dialog";
import { IpImportDialog } from "./ip-import-dialog";
import { IpTable } from "./ip-table";
import type { IpContainerExtras } from "./use-ip-addresses-controller";
import type {
  IpActionType,
  IpAddressRow,
  IpArchivedFilter,
  IpStatusFilter,
} from "./types";

export type IpAddressesPresenterProps = IpProps &
  Partial<IpContainerExtras> & {
    pageTestId?: string;
  };

const STATUS_FILTER_OPTIONS: ReadonlyArray<{
  value: IpStatusFilter;
  label: string;
  activeClass: string;
  testId: string;
}> = [
  {
    value: "all",
    label: "الكل",
    activeClass: "bg-background text-foreground shadow-xs hover:bg-background",
    testId: "filter-status-all",
  },
  {
    value: IpStatus.FREE,
    label: "المتاح (FREE)",
    activeClass:
      "bg-background text-emerald-700 dark:text-emerald-300 shadow-xs hover:bg-background",
    testId: "filter-status-free",
  },
  {
    value: IpStatus.RESERVED,
    label: "المحجوز (RESERVED)",
    activeClass:
      "bg-background text-amber-700 dark:text-amber-300 shadow-xs hover:bg-background",
    testId: "filter-status-reserved",
  },
];

const ARCHIVED_FILTER_OPTIONS: ReadonlyArray<{
  value: IpArchivedFilter;
  label: string;
  activeClass: string;
  testId: string;
}> = [
  {
    value: "active",
    label: "النشطة فقط",
    activeClass:
      "bg-background text-teal-700 dark:text-teal-300 shadow-xs hover:bg-background",
    testId: "filter-archived-active",
  },
  {
    value: "archived",
    label: "المؤرشفة فقط",
    activeClass:
      "bg-background text-slate-700 dark:text-slate-300 shadow-xs hover:bg-background",
    testId: "filter-archived-only",
  },
  {
    value: "all",
    label: "الجميع",
    activeClass: "bg-background text-foreground shadow-xs hover:bg-background",
    testId: "filter-archived-all",
  },
];

const ACTION_SUCCESS_MESSAGES: Record<IpActionType, (address: string) => string> = {
  reserve: (address) => `تم حجز العنوان بنجاح: ${address}`,
  release: (address) => `تم تحرير العنوان وإعادته للمتاح: ${address}`,
  archive: (address) => `تم أرشفة العنوان بنجاح: ${address}`,
  unarchive: (address) => `تم إلغاء أرشفة العنوان واستعادته للمتاح: ${address}`,
};

export function IpAddressesPresenter(props: IpAddressesPresenterProps) {
  const {
    data,
    filter,
    capabilities,
    onFilterChange,
    onPageChange,
    job,
    actions,
    onCreate,
    onEdit,
    onAction,
    onImport,
    detail,
    history,
    isImportTimedOut = false,
    onRetryImportPolling,
    onResetImport,
    onOpenDetail,
    onCloseDetail,
    onOpenHistory,
    onCloseHistory,
    onClearErrors,
    pageTestId = "ip-management-page",
  } = props;

  const canManage =
    capabilities.create ||
    capabilities.edit ||
    capabilities.reserve ||
    capabilities.archive ||
    capabilities.history;
  const isTechnicianReadOnly =
    capabilities.read &&
    !capabilities.create &&
    !capabilities.edit &&
    !capabilities.reserve &&
    !capabilities.archive &&
    !capabilities.history &&
    !capabilities.import;

  const [notification, setNotification] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<"create" | "editNotes">("create");
  const [selectedIp, setSelectedIp] = useState<IpAddressRow | null>(null);

  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [detailIp, setDetailIp] = useState<IpAddressRow | null>(null);

  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [historyIp, setHistoryIp] = useState<IpAddressRow | null>(null);

  const [isImportOpen, setIsImportOpen] = useState(false);

  const [actionDialog, setActionDialog] = useState<{
    isOpen: boolean;
    action: IpActionType | null;
    ip: IpAddressRow | null;
  }>({
    isOpen: false,
    action: null,
    ip: null,
  });

  const pageData = data.kind === "ready" ? data.value : null;
  const rows = useMemo<IpAddressRow[]>(
    () => (pageData ? [...pageData.items] : []),
    [pageData]
  );

  const totalCount = pageData?.total ?? 0;
  const pageSize = pageData?.pageSize ?? filter.limit ?? 20;
  const currentPage = pageData?.page ?? filter.page ?? 1;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  const stats = useMemo(() => {
    const freeActive = rows.filter(
      (ip) => ip.status === IpStatus.FREE && !ip.isArchived
    ).length;
    const reserved = rows.filter((ip) => ip.status === IpStatus.RESERVED).length;
    const archived = rows.filter((ip) => ip.isArchived).length;
    return { total: totalCount, freeActive, reserved, archived };
  }, [rows, totalCount]);

  const statusFilter: IpStatusFilter = filter.status ?? "all";
  const archivedFilter: IpArchivedFilter =
    filter.isArchived === undefined ? "all" : filter.isArchived ? "archived" : "active";

  const handleOpenCreate = () => {
    if (!capabilities.create) return;
    onClearErrors?.();
    setFormMode("create");
    setSelectedIp(null);
    setIsFormOpen(true);
  };

  const handleOpenEditNotes = (row: IpAddressRow) => {
    if (!capabilities.edit) return;
    onClearErrors?.();
    setFormMode("editNotes");
    setSelectedIp(row);
    setIsFormOpen(true);
  };

  const handleFormSubmit = async (values: { address: string; notes?: string }) => {
    if (formMode === "create") {
      await onCreate({
        address: values.address,
        notes: values.notes,
      });
      setNotification({
        type: "success",
        message: `تم تسجيل عنوان IPv4 بنجاح: ${values.address}`,
      });
    } else if (formMode === "editNotes" && selectedIp) {
      await onEdit(selectedIp.id, values.notes ?? "");
      setNotification({
        type: "success",
        message: `تم تحديث ملاحظات العنوان: ${selectedIp.address}`,
      });
    }
  };

  const openActionDialog = (action: IpActionType, row: IpAddressRow) => {
    if (!hasIpActionCapability(capabilities, action)) return;
    onClearErrors?.();
    setActionDialog({
      isOpen: true,
      action,
      ip: row,
    });
  };

  const handleConfirmAction = async (reason?: string) => {
    if (!actionDialog.action || !actionDialog.ip) return;
    const { action, ip } = actionDialog;
    try {
      await onAction(ip.id, action, reason);
      setNotification({
        type: "success",
        message: ACTION_SUCCESS_MESSAGES[action](ip.address),
      });
      setActionDialog({ isOpen: false, action: null, ip: null });
    } catch {
      // Error surfaced via controller-supplied activeActionState
    }
  };

  const handleViewDetails = (row: IpAddressRow) => {
    setDetailIp(row);
    setIsDetailOpen(true);
    onOpenDetail?.(row.id);
  };

  const handleCloseDetails = () => {
    setIsDetailOpen(false);
    setDetailIp(null);
    onCloseDetail?.();
  };

  const handleViewHistory = (row: IpAddressRow) => {
    if (!capabilities.history) return;
    setHistoryIp(row);
    setIsHistoryOpen(true);
    onOpenHistory?.(row.id);
  };

  const handleCloseHistory = () => {
    setIsHistoryOpen(false);
    setHistoryIp(null);
    onCloseHistory?.();
  };

  const activeFormError =
    formMode === "create"
      ? actions.create.conflict ?? actions.create.error
      : actions.edit.conflict ?? actions.edit.error;

  const activeActionState = actionDialog.action ? actions[actionDialog.action] : null;
  const activeActionError =
    activeActionState?.conflict ?? activeActionState?.error ?? null;

  const resolvedDetailIp = detail?.kind === "ready" ? detail.value : detailIp;
  const isDetailLoading = detail?.kind === "loading";
  const isDetailError = detail?.kind === "error";
  const detailError = detail?.kind === "error" ? detail.message : null;

  const historyEntries =
    history?.data.kind === "ready" ? [...history.data.value] : [];
  const isHistoryLoading = history?.data.kind === "loading";
  const isHistoryError = history?.data.kind === "error";
  const historyError = history?.data.kind === "error" ? history.data.message : null;

  const resolvedImportJobStatus =
    props.importJobStatus !== undefined
      ? props.importJobStatus
      : job.kind === "complete"
        ? "COMPLETED"
        : job.kind === "polling"
          ? job.job.status
          : job.kind === "error" && !isImportTimedOut
            ? "FAILED"
            : null;

  const importResult =
    job.kind === "complete"
      ? job.job.result ?? {
          inserted: job.job.inserted,
          skipped: job.job.skipped,
          errors: job.job.errors,
        }
      : null;

  const importErrorMessage =
    job.kind === "error" ? job.message : actions.import.error;

  return (
    <div className="space-y-6" data-testid={pageTestId}>
      {/* Top Banner / Role Notice */}
      {isTechnicianReadOnly && (
        <div
          className="flex items-center gap-2.5 rounded-xl border border-blue-500/20 bg-blue-500/10 p-3.5 text-xs text-blue-800 dark:text-blue-300"
          data-testid="ip-technician-notice"
        >
          <ShieldAlert className="size-4 shrink-0" />
          <span>
            أنت مسجل بصلاحية <strong>فني (TECHNICIAN)</strong>: يمكنك استعراض العناوين
            وحالاتها التشغيلية بصفة قراءة فقط، وتقتصر صلاحيات الحجز والتحرير والأرشفة وسجل
            التدقيق على الإدارة.
          </span>
        </div>
      )}

      {/* Notification Toast Banner */}
      {notification && (
        <div
          className={`flex items-center justify-between rounded-xl border p-3.5 text-xs ${
            notification.type === "success"
              ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
              : "border-destructive/20 bg-destructive/10 text-destructive"
          }`}
          data-testid="ip-page-notification"
        >
          <div className="flex items-center gap-2">
            {notification.type === "success" ? (
              <CheckCircle2 className="size-4 shrink-0" />
            ) : (
              <AlertCircle className="size-4 shrink-0" />
            )}
            <span className="font-medium">{notification.message}</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={() => setNotification(null)}
            aria-label="إغلاق التنبيه"
          >
            <X className="size-4" />
          </Button>
        </div>
      )}

      {/* Header & Main Actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex size-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
              <Globe className="size-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-foreground">
                إدارة عناوين IP (IP Management)
              </h1>
              <p className="text-xs text-muted-foreground">
                السجل المركزي الموحد لإدارة عناوين IPv4، تتبع الحالات التشغيلية، وعمليات
                الأرشفة.
              </p>
            </div>
          </div>
        </div>

        {(capabilities.import || capabilities.create) && (
          <div className="flex items-center gap-2.5 flex-wrap">
            {capabilities.import && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsImportOpen(true)}
                className="h-10 px-4 rounded-xl text-xs font-semibold shadow-xs"
                data-testid="ip-import-open-btn"
              >
                <UploadCloud className="size-4 text-teal-600 dark:text-teal-400" />
                <span>استيراد ملف CSV</span>
              </Button>
            )}

            {capabilities.create && (
              <Button
                type="button"
                onClick={handleOpenCreate}
                className="h-10 px-4 rounded-xl bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 shadow-xs"
                data-testid="ip-create-open-btn"
              >
                <Plus className="size-4" />
                <span>تسجيل عنوان IP جديد</span>
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Statistics Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>إجمالي العناوين المطابقة</span>
            <Layers className="size-4" />
          </div>
          <p className="text-2xl font-bold text-foreground mt-2" data-testid="ip-stat-total">
            {stats.total}
          </p>
          <p className="text-[11px] text-muted-foreground mt-1">
            في قاعدة البيانات (حسب الفلتر)
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 text-xs">
            <span>المتاحة في الصفحة الحالية</span>
            <CheckCircle2 className="size-4" />
          </div>
          <p className="text-2xl font-bold text-foreground mt-2">{stats.freeActive}</p>
          <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1">
            من أصل {rows.length} في الصفحة الحالية
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-amber-600 dark:text-amber-400 text-xs">
            <span>المحجوزة في الصفحة الحالية</span>
            <Lock className="size-4" />
          </div>
          <p className="text-2xl font-bold text-foreground mt-2">{stats.reserved}</p>
          <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1">
            من أصل {rows.length} في الصفحة الحالية
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs">
            <span>المؤرشفة في الصفحة الحالية</span>
            <Archive className="size-4" />
          </div>
          <p className="text-2xl font-bold text-foreground mt-2">{stats.archived}</p>
          <p className="text-[11px] text-muted-foreground mt-1">
            من أصل {rows.length} في الصفحة الحالية
          </p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="rounded-2xl border border-border bg-card p-4 shadow-xs space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
            <Input
              type="text"
              value={filter.search ?? ""}
              onChange={(e) =>
                onFilterChange({
                  ...filter,
                  search: e.target.value || undefined,
                })
              }
              placeholder="البحث بالعنوان (مثال: 192.168.1.1) أو بالملاحظات..."
              className="h-10 rounded-xl pr-10 pl-4 text-xs font-medium"
              data-testid="ip-search-input"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-muted-foreground font-medium shrink-0 flex items-center gap-1">
              <Filter className="size-3.5" />
              <span>الحالة:</span>
            </span>

            <div className="inline-flex rounded-xl border border-border p-1 bg-muted/40 text-xs">
              {STATUS_FILTER_OPTIONS.map((opt) => (
                <Button
                  key={opt.value}
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() =>
                    onFilterChange({
                      ...filter,
                      status: opt.value === "all" ? undefined : opt.value,
                    })
                  }
                  className={`h-7 px-3 rounded-lg font-medium ${
                    statusFilter === opt.value
                      ? opt.activeClass
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                  data-testid={opt.testId}
                >
                  {opt.label}
                </Button>
              ))}
            </div>

            <div className="inline-flex rounded-xl border border-border p-1 bg-muted/40 text-xs ms-2">
              {ARCHIVED_FILTER_OPTIONS.map((opt) => (
                <Button
                  key={opt.value}
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() =>
                    onFilterChange({
                      ...filter,
                      isArchived:
                        opt.value === "all" ? undefined : opt.value === "archived",
                    })
                  }
                  className={`h-7 px-3 rounded-lg font-medium ${
                    archivedFilter === opt.value
                      ? opt.activeClass
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                  data-testid={opt.testId}
                >
                  {opt.label}
                </Button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Error State */}
      {data.kind === "error" && (
        <div
          role="alert"
          className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-destructive/20 bg-destructive/5 p-8 text-center"
          data-testid="ip-error-state"
        >
          <AlertCircle className="size-8 text-destructive" />
          <p className="text-sm font-medium text-destructive">{data.message}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={data.retry}
            data-testid="ip-retry-btn"
          >
            <RefreshCw className="size-3.5" />
            <span>إعادة المحاولة</span>
          </Button>
        </div>
      )}

      {/* Main Table */}
      {data.kind !== "error" && (
        <IpTable
          items={rows}
          isLoading={data.kind === "loading"}
          canManage={canManage}
          onReserve={
            capabilities.reserve
              ? (row) => openActionDialog("reserve", row)
              : undefined
          }
          onRelease={
            capabilities.reserve
              ? (row) => openActionDialog("release", row)
              : undefined
          }
          onArchive={
            capabilities.archive
              ? (row) => openActionDialog("archive", row)
              : undefined
          }
          onUnarchive={
            capabilities.archive
              ? (row) => openActionDialog("unarchive", row)
              : undefined
          }
          onEditNotes={capabilities.edit ? handleOpenEditNotes : undefined}
          onViewHistory={capabilities.history ? handleViewHistory : undefined}
          onViewDetails={handleViewDetails}
        />
      )}

      {/* Pagination Controls */}
      {data.kind === "ready" && (totalCount > pageSize || currentPage > 1) && (
        <div
          className="flex items-center justify-between text-xs text-muted-foreground pt-2"
          data-testid="ip-pagination"
        >
          <span>
            عرض الصفحة <strong>{currentPage}</strong> من <strong>{totalPages}</strong>{" "}
            (إجمالي {totalCount} عنوان)
          </span>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={currentPage <= 1}
              onClick={() => onPageChange(Math.max(1, currentPage - 1))}
              className="h-8 px-3 text-xs"
              data-testid="ip-prev-page-btn"
            >
              <ChevronRight className="size-3.5" />
              <span>السابق</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={currentPage >= totalPages}
              onClick={() => onPageChange(currentPage + 1)}
              className="h-8 px-3 text-xs"
              data-testid="ip-next-page-btn"
            >
              <span>التالي</span>
              <ChevronLeft className="size-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* Create / Edit Notes Dialog */}
      {(capabilities.create || capabilities.edit) && (
        <IpForm
          key={`${formMode}-${selectedIp?.id ?? "new"}-${isFormOpen ? "open" : "closed"}`}
          isOpen={isFormOpen}
          onClose={() => {
            setIsFormOpen(false);
            onClearErrors?.();
          }}
          onSubmit={handleFormSubmit}
          mode={formMode}
          initialValues={
            selectedIp
              ? { address: selectedIp.address, notes: selectedIp.notes ?? "" }
              : undefined
          }
          isSubmitting={
            formMode === "create" ? actions.create.pending : actions.edit.pending
          }
          errorMessage={activeFormError}
        />
      )}

      {/* Action Confirmation Dialog (Reserve / Release / Archive / Unarchive) */}
      {(capabilities.reserve || capabilities.archive) && (
        <IpActionDialog
          key={`${actionDialog.action ?? "none"}-${actionDialog.ip?.id ?? "none"}-${actionDialog.isOpen ? "open" : "closed"}`}
          isOpen={actionDialog.isOpen}
          onClose={() => {
            setActionDialog({
              isOpen: false,
              action: null,
              ip: null,
            });
            onClearErrors?.();
          }}
          onConfirm={handleConfirmAction}
          action={actionDialog.action}
          ip={actionDialog.ip}
          isSubmitting={activeActionState?.pending ?? false}
          errorMessage={activeActionError}
        />
      )}

      {/* Read-only IP Detail Dialog (ADMIN & TECHNICIAN) */}
      <IpDetailDialog
        isOpen={isDetailOpen}
        onClose={handleCloseDetails}
        ip={resolvedDetailIp}
        isLoading={isDetailLoading}
        isError={isDetailError}
        error={detailError}
      />

      {/* Audit History Dialog (Admin Only) */}
      {capabilities.history && (
        <IpHistoryDialog
          isOpen={isHistoryOpen}
          onClose={handleCloseHistory}
          ipAddress={historyIp?.address}
          history={historyEntries}
          isLoading={isHistoryLoading}
          isError={isHistoryError}
          error={historyError}
        />
      )}

      {/* CSV Import Dialog (Admin Only) */}
      {capabilities.import && (
        <IpImportDialog
          isOpen={isImportOpen}
          onClose={() => setIsImportOpen(false)}
          onImport={onImport}
          jobStatus={resolvedImportJobStatus}
          isSubmitting={job.kind === "submitting"}
          isTimedOut={isImportTimedOut}
          errorMessage={importErrorMessage}
          result={importResult}
          onRetryPolling={onRetryImportPolling}
          onReset={onResetImport}
        />
      )}
    </div>
  );
}
