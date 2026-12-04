import axios from "axios";
import { api, unwrap } from "@/core/api/axios-instance";
import { ENDPOINTS } from "@/core/api/endpoints";
import { extractErrorMessage } from "@/core/api/errors";
import type {
  JobStatusResponseDto,
  AttendanceQueryDto,
  RouterReportQueryDto,
} from "@/core/api/types";

const APPROVED_EXTERNAL_STORAGE_HOSTS = [
  "cloudinary.com",
  "storage.googleapis.com",
  "amazonaws.com",
] as const;

const SCHEME_PREFIX_RE = /^[a-zA-Z][a-zA-Z\d+\-.]*:/;

/**
 * Validate whether an external download URL points to an approved HTTPS storage provider.
 */
export function isApprovedExternalDownloadUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const hostname = parsed.hostname.toLowerCase();
    return APPROVED_EXTERNAL_STORAGE_HOSTS.some(
      (allowed) => hostname === allowed || hostname.endsWith(`.${allowed}`)
    );
  } catch {
    return false;
  }
}

/**
 * Fetch status, progress, and results of an asynchronous background job.
 */
export async function fetchJobStatus(
  jobId: string,
  signal?: AbortSignal
): Promise<JobStatusResponseDto> {
  const response = await api.get<{ data: JobStatusResponseDto }>(ENDPOINTS.jobs.status(jobId), {
    signal,
  });
  return unwrap(response);
}

/**
 * Poll status specifically through the IP import status route (`GET /ip-addresses/import/:id`).
 */
export async function fetchIpImportStatus(
  jobId: string,
  signal?: AbortSignal
): Promise<JobStatusResponseDto> {
  const response = await api.get<{ data: JobStatusResponseDto }>(
    ENDPOINTS.ipAddresses.importStatus(jobId),
    { signal }
  );
  return unwrap(response);
}

/**
 * Enqueue an asynchronous attendance report (`GET /attendance/report`).
 */
export async function enqueueAttendanceReport(
  query?: AttendanceQueryDto
): Promise<{ jobId: string }> {
  const response = await api.get<{ data: { jobId: string } }>(ENDPOINTS.attendance.report, {
    params: query,
  });
  return unwrap(response);
}

/**
 * Enqueue an asynchronous router inventory Excel export (`POST /routers/export`).
 */
export async function enqueueRouterExport(dto?: RouterReportQueryDto): Promise<{ jobId: string }> {
  const response = await api.post<{ data: { jobId: string } }>(ENDPOINTS.routers.export, dto ?? {});
  return unwrap(response);
}

/**
 * Upload a CSV file as multipart form-data to enqueue an IP address import job (`POST /ip-addresses/import`).
 */
export async function uploadIpCsvFile(file: File): Promise<{ jobId: string }> {
  return uploadCsvFile(ENDPOINTS.ipAddresses.import, file);
}

/**
 * Upload a CSV file as multipart form-data to any enqueuing endpoint.
 */
export async function uploadCsvFile(endpoint: string, file: File): Promise<{ jobId: string }> {
  const formData = new FormData();
  formData.append("file", file);

  const response = await api.post<{ data: { jobId: string } }>(endpoint, formData);
  return unwrap(response);
}

/**
 * Extract the Content-Disposition header regardless of casing or AxiosHeaders accessor.
 */
function getContentDisposition(headers: unknown): string | undefined {
  if (!headers || typeof headers !== "object") return undefined;
  if (
    "get" in headers &&
    typeof (headers as { get: (name: string) => unknown }).get === "function"
  ) {
    const val = (headers as { get: (name: string) => unknown }).get("content-disposition");
    if (typeof val === "string") return val;
  }
  const rec = headers as Record<string, unknown>;
  const val = rec["content-disposition"] ?? rec["Content-Disposition"];
  return typeof val === "string" ? val : undefined;
}

/**
 * Parses a filename from a Content-Disposition header according to RFC 6266 and RFC 5987.
 *
 * Checks in precedence order:
 * 1. RFC 5987 filename*=charset'lang'encoded-value (e.g. filename*=UTF-8''%D8%AA%D9%82%D8%B1%D9%8A%D8%B1.xlsx)
 * 2. Quoted standard filename="name.xlsx"
 * 3. Bare standard filename=name.xlsx
 *
 * If missing, invalid, or path-traversal only, falls back to `fallback`.
 */
export function parseContentDispositionFilename(
  header?: string | null,
  fallback = "report.xlsx"
): string {
  if (!header || typeof header !== "string") {
    return fallback;
  }

  // 1. RFC 5987 filename*=charset'lang'encoded-value
  const rfc5987Match = header.match(/filename\*\s*=\s*([^';]+)''([^;\s]+)/i);
  if (rfc5987Match && rfc5987Match[2]) {
    try {
      const decoded = decodeURIComponent(rfc5987Match[2].trim());
      const sanitized = decoded.replace(/^.*[\\/]/, "").trim();
      if (sanitized) return sanitized;
    } catch {
      // Decode failure, fall through to standard filename
    }
  }

  // 2. Quoted filename="..."
  const quotedMatch = header.match(/filename\s*=\s*"([^"]+)"/i);
  if (quotedMatch && quotedMatch[1]) {
    const sanitized = quotedMatch[1].replace(/^.*[\\/]/, "").trim();
    if (sanitized) return sanitized;
  }

  // 3. Unquoted filename=...
  const unquotedMatch = header.match(/filename\s*=\s*([^;\s]+)/i);
  if (unquotedMatch && unquotedMatch[1]) {
    const cleaned = unquotedMatch[1]
      .replace(/["']/g, "")
      .replace(/^.*[\\/]/, "")
      .trim();
    if (cleaned) return cleaned;
  }

  return fallback;
}

async function parseBlobErrorMessage(data: unknown): Promise<string | null> {
  if (!data || typeof data !== "object") return null;

  if (typeof (data as Blob).text === "function") {
    try {
      const raw = await (data as Blob).text();
      if (!raw) return null;
      const parsed = JSON.parse(raw) as {
        message?: unknown;
        error?: { message?: unknown };
      };
      const candidate = parsed?.error?.message ?? parsed?.message;
      if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
      if (Array.isArray(candidate) && candidate.length > 0) {
        return candidate.map(String).join(", ");
      }
    } catch {
      return null;
    }
  }

  const record = data as { message?: unknown; error?: { message?: unknown } };
  const candidate = record?.error?.message ?? record?.message;
  if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  if (Array.isArray(candidate) && candidate.length > 0) {
    return candidate.map(String).join(", ");
  }
  return null;
}

async function normalizeDownloadError(err: unknown): Promise<Error> {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status;
    if (status === 401) {
      return new Error("Unauthorized: Your session has expired. Please sign in again.");
    }
    if (status === 403) {
      return new Error(
        "Forbidden: Only administrators or the report owner can download this file."
      );
    }
    if (status === 404 || status === 410) {
      return new Error("Report file not found or has expired. Please generate a new report.");
    }
    const parsedMessage = await parseBlobErrorMessage(err.response?.data);
    if (parsedMessage) {
      return new Error(parsedMessage);
    }
    return new Error(extractErrorMessage(err, "Failed to download report file"));
  }

  if (err instanceof Error) {
    return err;
  }

  return new Error("Failed to download report file");
}

/**
 * Download a binary Excel report generated by a completed job.
 * Handles both API-relative local report downloads (`/jobs/:id/download`) with bearer auth
 * and approved external provider URLs (pre-signed S3 / Cloudinary / GCS) without sending bearer tokens to external origins.
 *
 * Automatically parses `Content-Disposition` for the server-sent filename with `fallbackFilename`
 * ("report.xlsx" by default) as fallback when the header is absent or generic.
 */
export async function downloadReportFile(
  downloadUrlOrJobId: string,
  fallbackFilename = "report.xlsx"
): Promise<void> {
  let blob: Blob;
  let rawContentDisposition: string | undefined;

  const hasScheme = SCHEME_PREFIX_RE.test(downloadUrlOrJobId);

  if (hasScheme) {
    if (!isApprovedExternalDownloadUrl(downloadUrlOrJobId)) {
      throw new Error("Blocked download from unapproved external origin");
    }

    try {
      // External approved provider URLs (pre-signed). Do NOT send bearer tokens or credentials.
      const res = await axios.get<Blob>(downloadUrlOrJobId, {
        responseType: "blob",
        withCredentials: false,
      });
      blob = res.data;
      rawContentDisposition = getContentDisposition(res.headers);
    } catch (err) {
      throw await normalizeDownloadError(err);
    }
  } else {
    // API-relative endpoint (/jobs/:id/download or raw jobId)
    const targetUrl = downloadUrlOrJobId.startsWith("/jobs/")
      ? downloadUrlOrJobId
      : ENDPOINTS.jobs.download(downloadUrlOrJobId);

    try {
      const res = await api.get<Blob>(targetUrl, {
        responseType: "blob",
      });
      blob = res.data;
      rawContentDisposition = getContentDisposition(res.headers);
    } catch (err) {
      throw await normalizeDownloadError(err);
    }
  }

  if (!blob || (typeof blob.size === "number" && blob.size === 0)) {
    throw new Error("Downloaded report file is empty.");
  }

  if (
    typeof blob.type === "string" &&
    (blob.type.startsWith("text/html") || blob.type.startsWith("application/json"))
  ) {
    throw new Error("Unexpected non-Excel response received while downloading report.");
  }

  const parsedFilename = parseContentDispositionFilename(rawContentDisposition, fallbackFilename);
  const filename =
    parsedFilename === "report.xlsx" && fallbackFilename !== "report.xlsx"
      ? fallbackFilename
      : parsedFilename;

  if (typeof window !== "undefined" && typeof document !== "undefined") {
    const objectUrl = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(objectUrl);
  }
}
