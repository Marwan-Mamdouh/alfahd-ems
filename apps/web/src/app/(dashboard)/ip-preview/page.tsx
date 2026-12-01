"use client";

import React, { useState, useMemo } from "react";
import {
  Globe,
  Plus,
  UploadCloud,
  Search,
  Filter,
  CheckCircle2,
  Lock,
  Archive,
  Layers,
  AlertCircle,
  X,
  ChevronRight,
  ChevronLeft,
  ShieldAlert,
} from "lucide-react";
import { RoleGuard } from "@/core/auth/guards";
import { useAuthStore } from "@/core/auth/auth.store";
import { Role, IpStatus, type IpQueryDto } from "@alfahd/types";
import {
  useIpAddresses,
  useIpAddress,
  useIpHistory,
  useCreateIpAddress,
  useUpdateIpAddress,
  useReserveIpAddress,
  useReleaseIpAddress,
  useArchiveIpAddress,
  useUnarchiveIpAddress,
  extractErrorMessage,
} from "@/core/query/use-ip-addresses";
import { useIpImport } from "@/core/query/use-report-jobs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IpTable } from "@/components/ip-addresses/ip-table";
import { IpForm } from "@/components/ip-addresses/ip-form";
import { IpHistoryDialog } from "@/components/ip-addresses/ip-history-dialog";
import { IpDetailDialog } from "@/components/ip-addresses/ip-detail-dialog";
import { IpImportDialog } from "@/components/ip-addresses/ip-import-dialog";
import { IpActionDialog } from "@/components/ip-addresses/ip-action-dialog";
import type {
  IpAddressRow,
  IpStatusFilter,
  IpArchivedFilter,
  IpActionType,
} from "@/components/ip-addresses/types";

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

export function IpPreviewContent() {
  const user = useAuthStore((s) => s.user);
  const userRole = user?.role ?? null;
  const canManage = userRole === Role.ADMIN;
  const isTechnician = userRole === Role.TECHNICIAN;

  // Filter & Pagination State
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<IpStatusFilter>("all");
  const [archivedFilter, setArchivedFilter] = useState<IpArchivedFilter>("active");
  const [page, setPage] = useState(1);
  const pageSize = 15;

  // Notification State
  const [notification, setNotification] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Dialog States
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<"create" | "editNotes">("create");
  const [selectedIp, setSelectedIp] = useState<IpAddressRow | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [historyIp, setHistoryIp] = useState<IpAddressRow | null>(null);

  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [detailIp, setDetailIp] = useState<IpAddressRow | null>(null);

  const [isImportOpen, setIsImportOpen] = useState(false);

  // Action Dialog State (Confirmation for Reserve / Release / Archive / Unarchive)
  const [actionDialog, setActionDialog] = useState<{
    isOpen: boolean;
    action: IpActionType | null;
    ip: IpAddressRow | null;
    errorMessage: string | null;
  }>({
    isOpen: false,
    action: null,
    ip: null,
    errorMessage: null,
  });

  // Query Params
  const queryParams = useMemo<IpQueryDto>(
    () => ({
      page,
      limit: pageSize,
      search: search.trim() || undefined,
      status: statusFilter === "all" ? undefined : statusFilter,
      isArchived:
        archivedFilter === "all" ? undefined : archivedFilter === "archived",
    }),
    [page, pageSize, search, statusFilter, archivedFilter]
  );

  // Live Query
  const {
    ipAddresses: liveIpAddresses,
    total: liveTotal,
    totalPages: liveTotalPages,
    isLoading,
    refetch,
  } = useIpAddresses(queryParams);

  // Normalized Rows (truthful to live backend state)
  const rows = useMemo<IpAddressRow[]>(() => {
    return liveIpAddresses.map((ip) => ({
      id: ip.id,
      address: ip.address,
      status: ip.status,
      isArchived: ip.isArchived,
      customerId: ip.customerId,
      notes: ip.notes,
      createdAt: ip.createdAt,
      updatedAt: ip.updatedAt,
    }));
  }, [liveIpAddresses]);

  const totalCount = liveTotal;

  // Quick statistics (computed from live database totals and items)
  const stats = useMemo(() => {
    const total = liveTotal;
    const freeActive = liveIpAddresses.filter(
      (ip) => ip.status === IpStatus.FREE && !ip.isArchived
    ).length;
    const reserved = liveIpAddresses.filter(
      (ip) => ip.status === IpStatus.RESERVED
    ).length;
    const archived = liveIpAddresses.filter((ip) => ip.isArchived).length;

    return { total, freeActive, reserved, archived };
  }, [liveIpAddresses, liveTotal]);

  // Mutations
  const createMutation = useCreateIpAddress();
  const updateMutation = useUpdateIpAddress();
  const reserveMutation = useReserveIpAddress();
  const releaseMutation = useReleaseIpAddress();
  const archiveMutation = useArchiveIpAddress();
  const unarchiveMutation = useUnarchiveIpAddress();

  // CSV Import A9 polling hook (container-owned; dialog remains purely prop-driven)
  const ipImport = useIpImport({
    onSuccess: () => {
      refetch();
      setNotification({
        type: "success",
        message: "تم تحديث قائمة العناوين بعد استيراد ملف CSV بنجاح.",
      });
    },
  });

  // IP History Query (container-owned; dialog remains purely prop-driven)
  const {
    history: historyEntries,
    isLoading: isHistoryLoading,
    isError: isHistoryError,
    error: historyError,
  } = useIpHistory(historyIp?.id ?? undefined, {
    enabled: canManage && isHistoryOpen && Boolean(historyIp?.id),
  });

  // IP Detail Query (container-owned; read-only for both ADMIN and TECHNICIAN)
  const {
    ipAddress: liveDetailIp,
    isLoading: isDetailLoading,
    isError: isDetailError,
    error: detailError,
  } = useIpAddress(detailIp?.id ?? undefined, {
    enabled: isDetailOpen && Boolean(detailIp?.id),
  });

  // Lookup map keyed by IpActionType for action execution
  const actionHandlers: Record<
    IpActionType,
    {
      mutate: (args: { id: string; reason?: string }) => Promise<unknown>;
      successMessage: (address: string) => string;
    }
  > = {
    reserve: {
      mutate: (args) => reserveMutation.mutateAsync(args),
      successMessage: (address) => `تم حجز العنوان بنجاح: ${address}`,
    },
    release: {
      mutate: (args) => releaseMutation.mutateAsync(args),
      successMessage: (address) => `تم تحرير العنوان وإعادته للمتاح: ${address}`,
    },
    archive: {
      mutate: (args) => archiveMutation.mutateAsync(args),
      successMessage: (address) => `تم أرشفة العنوان بنجاح: ${address}`,
    },
    unarchive: {
      mutate: (args) => unarchiveMutation.mutateAsync(args),
      successMessage: (address) => `تم إلغاء أرشفة العنوان واستعادته للمتاح: ${address}`,
    },
  };

  // Handlers
  const handleOpenCreate = () => {
    setFormMode("create");
    setSelectedIp(null);
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleOpenEditNotes = (row: IpAddressRow) => {
    setFormMode("editNotes");
    setSelectedIp(row);
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleFormSubmit = async (values: { address: string; notes?: string }) => {
    setFormError(null);
    try {
      if (formMode === "create") {
        await createMutation.mutateAsync({
          address: values.address,
          notes: values.notes,
        });
        setNotification({
          type: "success",
          message: `تم تسجيل عنوان IPv4 بنجاح: ${values.address}`,
        });
      } else if (formMode === "editNotes" && selectedIp) {
        await updateMutation.mutateAsync({
          id: selectedIp.id,
          dto: { notes: values.notes },
        });
        setNotification({
          type: "success",
          message: `تم تحديث ملاحظات العنوان: ${selectedIp.address}`,
        });
      }
    } catch (err) {
      const msg = extractErrorMessage(err, "فشل حفظ بيانات عنوان IP");
      setFormError(msg);
      throw err;
    }
  };

  const openActionDialog = (action: IpActionType, row: IpAddressRow) => {
    setActionDialog({
      isOpen: true,
      action,
      ip: row,
      errorMessage: null,
    });
  };

  const handleConfirmAction = async (reason?: string) => {
    if (!actionDialog.action || !actionDialog.ip) return;
    const { action, ip } = actionDialog;
    const executor = actionHandlers[action];

    try {
      await executor.mutate({ id: ip.id, reason });
      setNotification({
        type: "success",
        message: executor.successMessage(ip.address),
      });
      setActionDialog({ isOpen: false, action: null, ip: null, errorMessage: null });
    } catch (err) {
      const msg = extractErrorMessage(err, "فشل تنفيذ العملية على عنوان IP");
      setActionDialog((prev) => ({ ...prev, errorMessage: msg }));
    }
  };

  const handleViewHistory = (row: IpAddressRow) => {
    if (!canManage) return;
    setHistoryIp(row);
    setIsHistoryOpen(true);
  };

  const isImportSubmitting =
    ipImport.isImporting ||
    (Boolean(ipImport.jobId) && !ipImport.status && !ipImport.error && !ipImport.isTimedOut);

  const importResult =
    ipImport.job?.result ??
    (ipImport.job
      ? {
          inserted: ipImport.job.inserted,
          skipped: ipImport.job.skipped,
          errors: ipImport.job.errors,
        }
      : null);

  return (
    <div className="space-y-6" data-testid="ip-preview-page">
      {/* Top Banner / Role Notice */}
      {isTechnician && (
        <div
          className="flex items-center gap-2.5 rounded-xl border border-blue-500/20 bg-blue-500/10 p-3.5 text-xs text-blue-800 dark:text-blue-300"
          data-testid="ip-technician-notice"
        >
          <ShieldAlert className="size-4 shrink-0" />
          <span>
            أنت مسجل بصلاحية <strong>فني (TECHNICIAN)</strong>: يمكنك استعراض العناوين وحالاتها التشغيلية بصفة قراءة فقط، وتقتصر صلاحيات الحجز والتحرير والأرشفة وسجل التدقيق على الإدارة.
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
                السجل المركزي الموحد لإدارة عناوين IPv4، تتبع الحالات التشغيلية، وعمليات الأرشفة.
              </p>
            </div>
          </div>
        </div>

        {canManage && (
          <div className="flex items-center gap-2.5 flex-wrap">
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

            <Button
              type="button"
              onClick={handleOpenCreate}
              className="h-10 px-4 rounded-xl bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 shadow-xs"
              data-testid="ip-create-open-btn"
            >
              <Plus className="size-4" />
              <span>تسجيل عنوان IP جديد</span>
            </Button>
          </div>
        )}
      </div>

      {/* Statistics Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        {/* Total */}
        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>إجمالي العناوين المطابقة</span>
            <Layers className="size-4" />
          </div>
          <p className="text-2xl font-bold text-foreground mt-2">{stats.total}</p>
          <p className="text-[11px] text-muted-foreground mt-1">
            في قاعدة البيانات (حسب الفلتر)
          </p>
        </div>

        {/* Free Pool */}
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

        {/* Reserved */}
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

        {/* Archived */}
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
          {/* Search Box */}
          <div className="relative flex-1">
            <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
            <Input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="البحث بالعنوان (مثال: 192.168.1.1) أو بالملاحظات..."
              className="h-10 rounded-xl pr-10 pl-4 text-xs font-medium"
              data-testid="ip-search-input"
            />
          </div>

          {/* Status Filter */}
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
                  onClick={() => {
                    setStatusFilter(opt.value);
                    setPage(1);
                  }}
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

            {/* Archival Filter */}
            <div className="inline-flex rounded-xl border border-border p-1 bg-muted/40 text-xs ms-2">
              {ARCHIVED_FILTER_OPTIONS.map((opt) => (
                <Button
                  key={opt.value}
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    setArchivedFilter(opt.value);
                    setPage(1);
                  }}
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

      {/* Main Table */}
      <IpTable
        items={rows}
        isLoading={isLoading}
        canManage={canManage}
        onReserve={(row) => openActionDialog("reserve", row)}
        onRelease={(row) => openActionDialog("release", row)}
        onArchive={(row) => openActionDialog("archive", row)}
        onUnarchive={(row) => openActionDialog("unarchive", row)}
        onEditNotes={handleOpenEditNotes}
        onViewHistory={handleViewHistory}
        onViewDetails={(row) => {
          setDetailIp(row);
          setIsDetailOpen(true);
        }}
      />

      {/* Pagination Controls */}
      {totalCount > pageSize && (
        <div className="flex items-center justify-between text-xs text-muted-foreground pt-2">
          <span>
            عرض الصفحة <strong>{page}</strong> من <strong>{liveTotalPages || 1}</strong> (إجمالي{" "}
            {totalCount} عنوان)
          </span>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-8 px-3 text-xs"
            >
              <ChevronRight className="size-3.5" />
              <span>السابق</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page >= (liveTotalPages || 1)}
              onClick={() => setPage((p) => p + 1)}
              className="h-8 px-3 text-xs"
            >
              <span>التالي</span>
              <ChevronLeft className="size-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* Create / Edit Notes Dialog */}
      {canManage && (
        <IpForm
          key={`${formMode}-${selectedIp?.id ?? "new"}-${isFormOpen ? "open" : "closed"}`}
          isOpen={isFormOpen}
          onClose={() => setIsFormOpen(false)}
          onSubmit={handleFormSubmit}
          mode={formMode}
          initialValues={
            selectedIp
              ? { address: selectedIp.address, notes: selectedIp.notes ?? "" }
              : undefined
          }
          isSubmitting={createMutation.isPending || updateMutation.isPending}
          errorMessage={formError}
        />
      )}

      {/* Action Confirmation Dialog (Reserve / Release / Archive / Unarchive) */}
      {canManage && (
        <IpActionDialog
          key={`${actionDialog.action ?? "none"}-${actionDialog.ip?.id ?? "none"}-${actionDialog.isOpen ? "open" : "closed"}`}
          isOpen={actionDialog.isOpen}
          onClose={() =>
            setActionDialog({ isOpen: false, action: null, ip: null, errorMessage: null })
          }
          onConfirm={handleConfirmAction}
          action={actionDialog.action}
          ip={actionDialog.ip}
          isSubmitting={
            reserveMutation.isPending ||
            releaseMutation.isPending ||
            archiveMutation.isPending ||
            unarchiveMutation.isPending
          }
          errorMessage={actionDialog.errorMessage}
        />
      )}

      {/* Read-only IP Detail Dialog (ADMIN & TECHNICIAN) */}
      <IpDetailDialog
        isOpen={isDetailOpen}
        onClose={() => {
          setIsDetailOpen(false);
          setDetailIp(null);
        }}
        ip={liveDetailIp ?? detailIp}
        isLoading={isDetailLoading}
        isError={isDetailError}
        error={detailError}
      />

      {/* Audit History Dialog (Admin Only) */}
      {canManage && (
        <IpHistoryDialog
          isOpen={isHistoryOpen}
          onClose={() => {
            setIsHistoryOpen(false);
            setHistoryIp(null);
          }}
          ipAddress={historyIp?.address}
          history={historyEntries}
          isLoading={isHistoryLoading}
          isError={isHistoryError}
          error={historyError}
        />
      )}

      {/* CSV Import Dialog (Admin Only) */}
      {canManage && (
        <IpImportDialog
          isOpen={isImportOpen}
          onClose={() => setIsImportOpen(false)}
          onImport={async (file) => {
            await ipImport.importFile(file);
          }}
          jobStatus={ipImport.status}
          isSubmitting={isImportSubmitting}
          isTimedOut={ipImport.isTimedOut}
          errorMessage={ipImport.error}
          result={importResult}
          onRetryPolling={ipImport.retryPolling}
          onReset={ipImport.reset}
        />
      )}
    </div>
  );
}

export default function IpPreviewPage() {
  return (
    <RoleGuard permission="ips.view">
      <IpPreviewContent />
    </RoleGuard>
  );
}
