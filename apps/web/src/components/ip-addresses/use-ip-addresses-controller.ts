"use client";

import { useCallback, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Role } from "@alfahd/types";
import { useAuthStore } from "@/core/auth/auth.store";
import { queryKeys } from "@/core/query/query-keys";
import {
  useArchiveIpAddress,
  useCreateIpAddress,
  useIpAddress,
  useIpAddresses,
  useIpHistory,
  useReleaseIpAddress,
  useReserveIpAddress,
  useUnarchiveIpAddress,
  useUpdateIpAddress,
} from "@/core/query/use-ip-addresses";
import { useIpImport } from "@/core/query/use-report-jobs";
import type { CreateIpDto, JobStatusResponseDto } from "@/core/api/types";
import type {
  ActionState,
  IpFilter,
  IpForm,
  IpHistoryProps,
  IpProps,
  IpRow,
  Page,
  Remote,
} from "@/phase2-handoff/interfaces";
import {
  DEFAULT_IP_PAGE_SIZE,
  applyIpFilterChange,
  buildIpQueryParams,
  deriveIpCapabilities,
  hasIpActionCapability,
  sanitizeUpdateIpNotesDto,
  toIpActionState,
  toIpDetailRemote,
  toIpHistoryRemote,
  toIpImportJobState,
  toIpListRemote,
  toIpMutationState,
  validateAndSanitizeCreateIpDto,
  validateIpLifecycleTransition,
} from "./ip-adapters";
import type { IpActionType } from "./types";

export interface IpContainerExtras {
  detail: Remote<IpRow>;
  history: IpHistoryProps;
  importJobStatus: JobStatusResponseDto["status"] | null;
  isImportTimedOut: boolean;
  onRetryImportPolling: () => void;
  onResetImport: () => void;
  onOpenDetail: (id: string) => void;
  onCloseDetail: () => void;
  onOpenHistory: (id: string) => void;
  onCloseHistory: () => void;
  onClearErrors: () => void;
}

export interface UseIpAddressesControllerResult extends IpProps, IpContainerExtras {}

/**
 * Container-owned controller for ADMIN-only IP audit history (`GET /ip-addresses/:id/history`).
 * Guarantees non-ADMIN roles never dispatch history requests.
 */
export function useIpHistoryController(ipId?: string): IpHistoryProps {
  const userRole = useAuthStore((s) => s.user?.role);
  const canView = userRole === Role.ADMIN;

  const historyQuery = useIpHistory(ipId, {
    enabled: canView && Boolean(ipId),
  });

  const data = useMemo(
    () =>
      toIpHistoryRemote({
        canViewHistory: canView,
        isLoading: canView && Boolean(ipId) && historyQuery.isLoading,
        isError: historyQuery.isError,
        error: historyQuery.error,
        fallbackMessage: "تعذر تحميل سجل عمليات عنوان IP",
        history: historyQuery.history,
        retry: () => void historyQuery.refetch(),
      }),
    [canView, historyQuery, ipId]
  );

  return {
    ipId: ipId ?? "",
    canView,
    data,
  };
}

/**
 * Primary IPv4 pool controller owning list/detail/history queries, RBAC action gating,
 * IPv4 host validation, lifecycle conflict guards, and CSV import polling.
 */
export function useIpAddressesController(): UseIpAddressesControllerResult {
  const queryClient = useQueryClient();
  const userRole = useAuthStore((s) => s.user?.role);
  const capabilities = useMemo(() => deriveIpCapabilities(userRole), [userRole]);

  const [filter, setFilter] = useState<IpFilter>({
    page: 1,
    limit: DEFAULT_IP_PAGE_SIZE,
    isArchived: false,
  });
  const [detailIpId, setDetailIpId] = useState<string | null>(null);
  const [historyIpId, setHistoryIpId] = useState<string | null>(null);

  const [createValidation, setCreateValidation] = useState<{
    message: string;
    fieldErrors?: Partial<Record<keyof CreateIpDto, string>>;
  } | null>(null);
  const [actionValidation, setActionValidation] = useState<Partial<Record<IpActionType, string>>>(
    {}
  );
  const [isImportSubmitting, setIsImportSubmitting] = useState(false);

  const queryParams = useMemo(
    () => buildIpQueryParams(filter, DEFAULT_IP_PAGE_SIZE),
    [filter]
  );

  const ipsQuery = useIpAddresses(queryParams, { enabled: capabilities.read });
  const detailQuery = useIpAddress(detailIpId ?? undefined, {
    enabled: capabilities.read && Boolean(detailIpId),
  });
  const history = useIpHistoryController(historyIpId ?? undefined);

  const createMutation = useCreateIpAddress();
  const updateMutation = useUpdateIpAddress();
  const reserveMutation = useReserveIpAddress();
  const releaseMutation = useReleaseIpAddress();
  const archiveMutation = useArchiveIpAddress();
  const unarchiveMutation = useUnarchiveIpAddress();

  const handleImportSuccess = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.ipAddresses.all });
  }, [queryClient]);

  const ipImport = useIpImport({
    onSuccess: handleImportSuccess,
  });

  const data: Remote<Page<IpRow>> = useMemo(
    () =>
      toIpListRemote({
        canRead: capabilities.read,
        isLoading: capabilities.read && ipsQuery.isLoading,
        isError: ipsQuery.isError,
        error: ipsQuery.error,
        fallbackMessage: "تعذر تحميل قائمة عناوين IP",
        items: ipsQuery.ipAddresses,
        total: ipsQuery.total,
        page: ipsQuery.page,
        pageSize: ipsQuery.pageSize,
        retry: () => void ipsQuery.refetch(),
      }),
    [capabilities.read, ipsQuery]
  );

  const detail: Remote<IpRow> = useMemo(
    () =>
      toIpDetailRemote({
        canRead: capabilities.read,
        isLoading: capabilities.read && Boolean(detailIpId) && detailQuery.isLoading,
        isError: detailQuery.isError,
        error: detailQuery.error,
        fallbackMessage: "تعذر تحميل تفاصيل عنوان IP",
        ip: detailQuery.ipAddress,
        retry: () => void detailQuery.refetch(),
      }),
    [capabilities.read, detailIpId, detailQuery]
  );

  const onFilterChange = useCallback((nextFilter: IpFilter) => {
    setFilter((prev) => applyIpFilterChange(prev, nextFilter));
  }, []);

  const onPageChange = useCallback((page: number) => {
    setFilter((prev) => ({ ...prev, page: Math.max(1, page) }));
  }, []);

  const onCreate = useCallback(
    async (value: IpForm) => {
      if (!capabilities.create) {
        const msg = "غير مصرح بتسجيل عناوين IP";
        setCreateValidation({ message: msg });
        throw new Error(msg);
      }
      const validation = validateAndSanitizeCreateIpDto(value);
      if (validation.error || !validation.dto) {
        const message = validation.error ?? "عنوان IPv4 غير صالح";
        setCreateValidation({ message, fieldErrors: validation.fieldErrors });
        throw new Error(message);
      }
      setCreateValidation(null);
      await createMutation.mutateAsync(validation.dto);
    },
    [capabilities.create, createMutation]
  );

  const onEdit = useCallback(
    async (id: string, notes: string) => {
      if (!capabilities.edit) {
        throw new Error("غير مصرح بتعديل ملاحظات عناوين IP");
      }
      await updateMutation.mutateAsync({
        id,
        dto: sanitizeUpdateIpNotesDto(notes),
      });
    },
    [capabilities.edit, updateMutation]
  );

  const onAction = useCallback(
    async (id: string, action: IpActionType, reason?: string) => {
      if (!hasIpActionCapability(capabilities, action)) {
        const msg = "غير مصرح بتنفيذ هذا الإجراء على عنوان IP";
        setActionValidation((prev) => ({ ...prev, [action]: msg }));
        throw new Error(msg);
      }

      const knownIp =
        ipsQuery.ipAddresses.find((item) => item.id === id) ??
        (detailQuery.ipAddress?.id === id ? detailQuery.ipAddress : null);

      const transitionError = validateIpLifecycleTransition(knownIp, action);
      if (transitionError) {
        setActionValidation((prev) => ({ ...prev, [action]: transitionError }));
        throw new Error(transitionError);
      }

      setActionValidation((prev) => ({ ...prev, [action]: undefined }));

      switch (action) {
        case "reserve":
          await reserveMutation.mutateAsync({ id, reason });
          break;
        case "release":
          await releaseMutation.mutateAsync({ id, reason });
          break;
        case "archive":
          await archiveMutation.mutateAsync({ id, reason });
          break;
        case "unarchive":
          await unarchiveMutation.mutateAsync({ id, reason });
          break;
      }
    },
    [
      archiveMutation,
      capabilities,
      detailQuery.ipAddress,
      ipsQuery.ipAddresses,
      releaseMutation,
      reserveMutation,
      unarchiveMutation,
    ]
  );

  const onImport = useCallback(
    async (file: File) => {
      if (!capabilities.import) {
        throw new Error("غير مصرح باستيراد ملفات عناوين IP");
      }
      setIsImportSubmitting(true);
      try {
        await ipImport.importFile(file);
      } finally {
        setIsImportSubmitting(false);
      }
    },
    [capabilities.import, ipImport]
  );

  const onRetryImportPolling = useCallback(() => {
    ipImport.retryPolling();
  }, [ipImport]);

  const onResetImport = useCallback(() => {
    ipImport.reset();
  }, [ipImport]);

  const onOpenDetail = useCallback((id: string) => {
    setDetailIpId(id);
  }, []);

  const onCloseDetail = useCallback(() => {
    setDetailIpId(null);
  }, []);

  const onOpenHistory = useCallback(
    (id: string) => {
      if (!capabilities.history) return;
      setHistoryIpId(id);
    },
    [capabilities.history]
  );

  const onCloseHistory = useCallback(() => {
    setHistoryIpId(null);
  }, []);

  const onClearErrors = useCallback(() => {
    createMutation.reset();
    updateMutation.reset();
    reserveMutation.reset();
    releaseMutation.reset();
    archiveMutation.reset();
    unarchiveMutation.reset();
    setCreateValidation(null);
    setActionValidation({});
  }, [
    archiveMutation,
    createMutation,
    releaseMutation,
    reserveMutation,
    unarchiveMutation,
    updateMutation,
  ]);

  const job = useMemo(
    () =>
      toIpImportJobState({
        jobId: ipImport.jobId,
        job: ipImport.job,
        isSubmitting: isImportSubmitting,
        isPolling: ipImport.isImporting && !isImportSubmitting,
        isCompleted: ipImport.isCompleted,
        isFailed: ipImport.isFailed,
        isTimedOut: ipImport.isTimedOut,
        error: ipImport.error,
      }),
    [
      ipImport.error,
      ipImport.isCompleted,
      ipImport.isFailed,
      ipImport.isImporting,
      ipImport.isTimedOut,
      ipImport.job,
      ipImport.jobId,
      isImportSubmitting,
    ]
  );

  const importAction: ActionState = useMemo(
    () => ({
      pending: isImportSubmitting || ipImport.isImporting,
      error: ipImport.error,
      conflict: null,
    }),
    [ipImport.error, ipImport.isImporting, isImportSubmitting]
  );

  const actions = useMemo(
    () => ({
      create: toIpMutationState<IpForm>(
        {
          isPending: createMutation.isPending,
          isError: createMutation.isError,
          error: createMutation.error,
        },
        "تعذر تسجيل عنوان IP",
        createValidation
      ),
      edit: toIpMutationState<{ notes: string }>(
        {
          isPending: updateMutation.isPending,
          isError: updateMutation.isError,
          error: updateMutation.error,
        },
        "تعذر تحديث ملاحظات عنوان IP"
      ),
      reserve: toIpActionState(
        {
          isPending: reserveMutation.isPending,
          isError: reserveMutation.isError,
          error: reserveMutation.error,
        },
        "تعذر حجز عنوان IP",
        actionValidation.reserve
      ),
      release: toIpActionState(
        {
          isPending: releaseMutation.isPending,
          isError: releaseMutation.isError,
          error: releaseMutation.error,
        },
        "تعذر تحرير عنوان IP",
        actionValidation.release
      ),
      archive: toIpActionState(
        {
          isPending: archiveMutation.isPending,
          isError: archiveMutation.isError,
          error: archiveMutation.error,
        },
        "تعذر أرشفة عنوان IP",
        actionValidation.archive
      ),
      unarchive: toIpActionState(
        {
          isPending: unarchiveMutation.isPending,
          isError: unarchiveMutation.isError,
          error: unarchiveMutation.error,
        },
        "تعذر إلغاء أرشفة عنوان IP",
        actionValidation.unarchive
      ),
      import: importAction,
    }),
    [
      actionValidation.archive,
      actionValidation.release,
      actionValidation.reserve,
      actionValidation.unarchive,
      archiveMutation.error,
      archiveMutation.isError,
      archiveMutation.isPending,
      createMutation.error,
      createMutation.isError,
      createMutation.isPending,
      createValidation,
      importAction,
      releaseMutation.error,
      releaseMutation.isError,
      releaseMutation.isPending,
      reserveMutation.error,
      reserveMutation.isError,
      reserveMutation.isPending,
      unarchiveMutation.error,
      unarchiveMutation.isError,
      unarchiveMutation.isPending,
      updateMutation.error,
      updateMutation.isError,
      updateMutation.isPending,
    ]
  );

  return {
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
    importJobStatus: ipImport.status,
    isImportTimedOut: ipImport.isTimedOut,
    onRetryImportPolling,
    onResetImport,
    onOpenDetail,
    onCloseDetail,
    onOpenHistory,
    onCloseHistory,
    onClearErrors,
  };
}
