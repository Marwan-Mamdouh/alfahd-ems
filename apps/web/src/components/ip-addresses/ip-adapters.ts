import { IpStatus, Role } from "@alfahd/types";
import { extractErrorMessage, httpStatus } from "@/core/api/errors";
import type {
  CreateIpDto,
  IpAddressDto,
  IpHistoryDto,
  IpQueryDto,
  JobStatusResponseDto,
  UpdateIpDto,
} from "@/core/api/types";
import type {
  ActionState,
  IpCapabilities,
  IpFilter,
  IpRow,
  Job,
  Mutation,
  Page,
  Remote,
} from "@/phase2-handoff/interfaces";
import type { IpActionType } from "./types";

export const DEFAULT_IP_PAGE_SIZE = 20;

export const IPV4_REGEX =
  /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])$/;

export interface MutationLike {
  isPending: boolean;
  isError: boolean;
  error: unknown;
}

export function validateIpv4Host(address: string): string | null {
  const trimmed = address.trim();
  if (!trimmed) {
    return "عنوان IP مطلوب";
  }
  if (trimmed.includes("/")) {
    return "لا يُسمح بنطاقات CIDR، أدخل عنوان IPv4 فردي فقط (بدون /)";
  }
  if (trimmed.includes(":")) {
    return "لا يُسمح بعناوين IPv6، أدخل عنوان IPv4 صالح فقط";
  }
  if (!IPV4_REGEX.test(trimmed)) {
    return "يجب إدخال عنوان IPv4 صالح (مثال: 192.168.1.50) بحيث لا تتجاوز أي خانة 255";
  }
  return null;
}

export function deriveIpCapabilities(role?: Role | null): IpCapabilities {
  const isAdmin = role === Role.ADMIN;
  const canRead = role === Role.ADMIN || role === Role.TECHNICIAN;
  return {
    read: canRead,
    create: isAdmin,
    edit: isAdmin,
    reserve: isAdmin,
    archive: isAdmin,
    history: isAdmin,
    import: isAdmin,
  };
}

export function hasIpActionCapability(
  capabilities: IpCapabilities,
  action: IpActionType
): boolean {
  return action === "reserve" || action === "release"
    ? capabilities.reserve
    : capabilities.archive;
}

export function buildIpQueryParams(
  filter: IpFilter,
  defaultLimit = DEFAULT_IP_PAGE_SIZE
): IpQueryDto {
  const params: IpQueryDto = {
    page: Math.max(1, filter.page ?? 1),
    limit: filter.limit ?? defaultLimit,
  };
  if (filter.search?.trim()) {
    params.search = filter.search.trim();
  }
  if (filter.status) {
    params.status = filter.status;
  }
  if (filter.isArchived !== undefined) {
    params.isArchived = filter.isArchived;
  }
  return params;
}

export function applyIpFilterChange(prev: IpFilter, next: IpFilter): IpFilter {
  return {
    search: next.search,
    status: next.status,
    isArchived: next.isArchived,
    page: 1,
    limit: next.limit ?? prev.limit ?? DEFAULT_IP_PAGE_SIZE,
  };
}

export function validateAndSanitizeCreateIpDto(input: CreateIpDto): {
  dto?: CreateIpDto;
  error?: string;
  fieldErrors?: Partial<Record<keyof CreateIpDto, string>>;
} {
  const trimmedAddress = (input.address ?? "").trim();
  const valError = validateIpv4Host(trimmedAddress);
  if (valError) {
    return {
      error: valError,
      fieldErrors: { address: valError },
    };
  }
  const trimmedNotes = input.notes?.trim();
  return {
    dto: {
      address: trimmedAddress,
      ...(trimmedNotes ? { notes: trimmedNotes } : {}),
    },
  };
}

export function sanitizeUpdateIpNotesDto(notes: string): UpdateIpDto {
  return { notes: notes.trim() };
}

export function validateIpLifecycleTransition(
  ip: Pick<IpAddressDto, "status" | "isArchived"> | null | undefined,
  action: IpActionType
): string | null {
  if (!ip) {
    return null;
  }
  if (action === "archive" && ip.status === IpStatus.RESERVED) {
    return "لا يمكن أرشفة عنوان IP محجوز. يرجى تحريره أولاً.";
  }
  if (action === "reserve" && ip.isArchived) {
    return "لا يمكن حجز عنوان IP مؤرشف. يرجى إلغاء أرشفته أولاً.";
  }
  if (action === "reserve" && ip.status === IpStatus.RESERVED) {
    return "عنوان IP محجوز بالفعل.";
  }
  if (action === "release" && ip.status === IpStatus.FREE) {
    return "عنوان IP متاح بالفعل (FREE).";
  }
  return null;
}

function toAuthorizedRemote<T>(options: {
  authorized: boolean;
  unauthorizedMessage: string;
  isLoading: boolean;
  isError: boolean;
  error: string | null;
  fallbackMessage: string;
  value: T | null;
  retry: () => void;
}): Remote<T> {
  if (!options.authorized) {
    return {
      kind: "error",
      message: options.unauthorizedMessage,
      retry: options.retry,
    };
  }
  if (options.isLoading) {
    return { kind: "loading" };
  }
  if (options.isError) {
    return {
      kind: "error",
      message: options.error ?? options.fallbackMessage,
      retry: options.retry,
    };
  }
  if (options.value === null) {
    return { kind: "empty" };
  }
  return { kind: "ready", value: options.value };
}

export function toIpListRemote(options: {
  canRead: boolean;
  unauthorizedMessage?: string;
  isLoading: boolean;
  isError: boolean;
  error: string | null;
  fallbackMessage: string;
  items: readonly IpRow[];
  total: number;
  page: number;
  pageSize: number;
  retry: () => void;
}): Remote<Page<IpRow>> {
  const isEmpty = options.items.length === 0 && options.total === 0 && options.page <= 1;
  return toAuthorizedRemote<Page<IpRow>>({
    authorized: options.canRead,
    unauthorizedMessage: options.unauthorizedMessage ?? "غير مصرح بعرض عناوين IP",
    isLoading: options.isLoading,
    isError: options.isError,
    error: options.error,
    fallbackMessage: options.fallbackMessage,
    value: isEmpty
      ? null
      : {
          items: options.items,
          total: options.total,
          page: options.page,
          pageSize: options.pageSize,
        },
    retry: options.retry,
  });
}

export function toIpDetailRemote(options: {
  canRead: boolean;
  isLoading: boolean;
  isError: boolean;
  error: string | null;
  fallbackMessage: string;
  ip: IpRow | null;
  retry: () => void;
}): Remote<IpRow> {
  return toAuthorizedRemote<IpRow>({
    authorized: options.canRead,
    unauthorizedMessage: "غير مصرح بعرض تفاصيل عنوان IP",
    isLoading: options.isLoading,
    isError: options.isError,
    error: options.error,
    fallbackMessage: options.fallbackMessage,
    value: options.ip,
    retry: options.retry,
  });
}

export function toIpHistoryRemote(options: {
  canViewHistory: boolean;
  isLoading: boolean;
  isError: boolean;
  error: string | null;
  fallbackMessage: string;
  history: readonly IpHistoryDto[];
  retry: () => void;
}): Remote<readonly IpHistoryDto[]> {
  return toAuthorizedRemote<readonly IpHistoryDto[]>({
    authorized: options.canViewHistory,
    unauthorizedMessage: "غير مصرح بعرض سجل عمليات عنوان IP",
    isLoading: options.isLoading,
    isError: options.isError,
    error: options.error,
    fallbackMessage: options.fallbackMessage,
    value: options.history.length === 0 ? null : options.history,
    retry: options.retry,
  });
}

export function toIpActionState(
  mutation: MutationLike,
  fallbackMessage: string,
  validationError?: string | null
): ActionState {
  if (validationError) {
    return { pending: false, error: validationError, conflict: null };
  }
  if (!mutation.isError) {
    return { pending: mutation.isPending, error: null, conflict: null };
  }
  const message = extractErrorMessage(mutation.error, fallbackMessage);
  const status = httpStatus(mutation.error);
  return {
    pending: mutation.isPending,
    error: message,
    conflict: status === 409 ? message : null,
  };
}

export function toIpMutationState<T>(
  mutation: MutationLike,
  fallbackMessage: string,
  validationError?: {
    message: string;
    fieldErrors?: Partial<Record<keyof T, string>>;
  } | null
): Mutation<T> {
  if (validationError) {
    return {
      pending: false,
      error: validationError.message,
      fieldErrors: validationError.fieldErrors ?? {},
      conflict: null,
    };
  }
  return {
    ...toIpActionState(mutation, fallbackMessage),
    fieldErrors: {},
  };
}

export function toIpImportJobState(options: {
  jobId: string | null;
  job: JobStatusResponseDto | null | undefined;
  isSubmitting: boolean;
  isPolling: boolean;
  isCompleted: boolean;
  isFailed: boolean;
  isTimedOut: boolean;
  error: string | null;
}): Job {
  if (options.isSubmitting) {
    return { kind: "submitting" };
  }
  if (options.error || options.isFailed || options.isTimedOut) {
    return {
      kind: "error",
      message: options.error ?? options.job?.error ?? "فشل استيراد ملف عناوين IP.",
    };
  }
  if (options.job) {
    const { id, status, error, inserted, skipped, errors, result } = options.job;
    const jobWithoutUrl = { id, status, error, inserted, skipped, errors, result };
    if (options.isCompleted && options.job.status === "COMPLETED") {
      return { kind: "complete", job: jobWithoutUrl };
    }
    return { kind: "polling", job: jobWithoutUrl };
  }
  if (options.isPolling && options.jobId) {
    return {
      kind: "polling",
      job: { id: options.jobId, status: "QUEUED", error: null },
    };
  }
  return { kind: "idle" };
}
