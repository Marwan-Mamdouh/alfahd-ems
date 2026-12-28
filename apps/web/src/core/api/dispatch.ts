import { api, unwrap } from "@/core/api/axios-instance";
import { ENDPOINTS } from "@/core/api/endpoints";
import type {
  AssignmentBatchDto,
  AssignmentSuggestionDto,
  ConfirmAssignmentBatchDto,
  DecideAssignmentSuggestionDto,
  MorningBatchSettingsDto,
  QueryAssignmentBatchesDto,
  RedistributionPreviewResponseDto,
  UpdateMorningBatchSettingsDto,
} from "@alfahd/types";

export interface AssignmentBatchListResult {
  items: AssignmentBatchDto[];
  total: number;
}

/**
 * Fetch the current morning batch dispatch schedule settings (`ADMIN`, `CS` on API; `ADMIN` UI).
 */
export async function getMorningBatchSettings(): Promise<MorningBatchSettingsDto> {
  const response = await api.get<{ data: MorningBatchSettingsDto }>(
    ENDPOINTS.dispatch.morningBatchSettings
  );
  return unwrap(response);
}

/**
 * Update morning batch schedule/settings and sync BullMQ job scheduler (`ADMIN` only).
 */
export async function updateMorningBatchSettings(
  dto: UpdateMorningBatchSettingsDto
): Promise<MorningBatchSettingsDto> {
  const response = await api.patch<{ data: MorningBatchSettingsDto }>(
    ENDPOINTS.dispatch.morningBatchSettings,
    dto
  );
  return unwrap(response);
}

/**
 * Manually trigger a morning batch suggestion run (`ADMIN`, `CS`).
 */
export async function runMorningBatch(): Promise<AssignmentBatchDto> {
  const response = await api.post<{ data: AssignmentBatchDto }>(
    ENDPOINTS.dispatch.runMorningBatch
  );
  return unwrap(response);
}

/**
 * List paginated assignment batches newest-first (`ADMIN`, `CS`).
 */
export async function listAssignmentBatches(
  params?: QueryAssignmentBatchesDto
): Promise<AssignmentBatchListResult> {
  const response = await api.get<{ data: AssignmentBatchListResult }>(
    ENDPOINTS.dispatch.batches,
    { params }
  );
  return unwrap(response);
}

/**
 * Fetch a single assignment batch with its suggestions (`ADMIN`, `CS`).
 */
export async function getAssignmentBatchById(id: string): Promise<AssignmentBatchDto> {
  const response = await api.get<{ data: AssignmentBatchDto }>(
    ENDPOINTS.dispatch.batchById(id)
  );
  return unwrap(response);
}

/**
 * Confirm, override (mandatory `overrideReason`), or reject suggestions in a batch (`ADMIN`, `CS`).
 */
export async function confirmAssignmentBatch(
  id: string,
  dto: ConfirmAssignmentBatchDto
): Promise<AssignmentBatchDto> {
  const response = await api.post<{ data: AssignmentBatchDto }>(
    ENDPOINTS.dispatch.confirmBatch(id),
    dto
  );
  return unwrap(response);
}

/**
 * Confirm, override (mandatory `overrideReason`), or reject a single suggestion (`ADMIN`, `CS`).
 */
export async function decideAssignmentSuggestion(
  id: string,
  dto: DecideAssignmentSuggestionDto
): Promise<AssignmentSuggestionDto> {
  const response = await api.post<{ data: AssignmentSuggestionDto }>(
    ENDPOINTS.dispatch.decideSuggestion(id),
    dto
  );
  return unwrap(response);
}

/**
 * Create a `REDISTRIBUTION` draft batch preview for a technician's open tickets (`ADMIN`, `CS`).
 */
export async function previewTechnicianRedistribution(
  technicianId: string
): Promise<RedistributionPreviewResponseDto> {
  const response = await api.post<{ data: RedistributionPreviewResponseDto }>(
    ENDPOINTS.dispatch.redistributePreview(technicianId)
  );
  return unwrap(response);
}
