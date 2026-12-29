"use client";

import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  ConfirmAssignmentBatchDto,
  DecideAssignmentSuggestionDto,
  QueryAssignmentBatchesDto,
  UpdateMorningBatchSettingsDto,
} from "@alfahd/types";
import {
  confirmAssignmentBatch,
  decideAssignmentSuggestion,
  getAssignmentBatchById,
  getMorningBatchSettings,
  listAssignmentBatches,
  previewTechnicianRedistribution,
  runMorningBatch,
  updateMorningBatchSettings,
} from "@/core/api/dispatch";
import { queryKeys } from "@/core/query/query-keys";

export { extractErrorMessage } from "@/core/api/errors";

export interface UseDispatchQueryOptions {
  enabled?: boolean;
}

export function useMorningBatchSettings(options?: UseDispatchQueryOptions) {
  return useQuery({
    queryKey: queryKeys.dispatch.settings(),
    queryFn: getMorningBatchSettings,
    enabled: options?.enabled ?? true,
    staleTime: 30_000,
  });
}

export function useUpdateMorningBatchSettings() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: UpdateMorningBatchSettingsDto) => updateMorningBatchSettings(dto),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.dispatch.settings() });
    },
  });
}

export function useAssignmentBatches(
  params?: QueryAssignmentBatchesDto,
  options?: UseDispatchQueryOptions
) {
  return useQuery({
    queryKey: queryKeys.dispatch.batchList(params),
    queryFn: () => listAssignmentBatches(params),
    enabled: options?.enabled ?? true,
    staleTime: 15_000,
  });
}

export function useAssignmentBatch(id?: string, options?: UseDispatchQueryOptions) {
  return useQuery({
    queryKey: queryKeys.dispatch.batchDetail(id ?? ""),
    queryFn: id ? () => getAssignmentBatchById(id) : skipToken,
    enabled: (options?.enabled ?? true) && Boolean(id),
    staleTime: 15_000,
  });
}

export function useRunMorningBatch() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => runMorningBatch(),
    onSuccess: async (batch) => {
      queryClient.setQueryData(queryKeys.dispatch.batchDetail(batch.id), batch);
      await queryClient.invalidateQueries({ queryKey: queryKeys.dispatch.batchLists() });
    },
  });
}

export function useConfirmAssignmentBatch() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: ConfirmAssignmentBatchDto }) =>
      confirmAssignmentBatch(id, dto),
    onSuccess: async (batch) => {
      queryClient.setQueryData(queryKeys.dispatch.batchDetail(batch.id), batch);
      await queryClient.invalidateQueries({ queryKey: queryKeys.dispatch.batchLists() });
    },
  });
}

export function useDecideAssignmentSuggestion() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: DecideAssignmentSuggestionDto }) =>
      decideAssignmentSuggestion(id, dto),
    onSuccess: async (suggestion) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.dispatch.batchLists() }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.dispatch.batchDetail(suggestion.batchId),
        }),
      ]);
    },
  });
}

export function usePreviewTechnicianRedistribution() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (technicianId: string) => previewTechnicianRedistribution(technicianId),
    onSuccess: async (preview) => {
      queryClient.setQueryData(queryKeys.dispatch.batchDetail(preview.batch.id), preview.batch);
      await queryClient.invalidateQueries({ queryKey: queryKeys.dispatch.batchLists() });
    },
  });
}
