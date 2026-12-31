"use client";

import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AssignTicketDto,
  CancelTicketDto,
  CompleteTicketDto,
  CreateTicketDto,
  QueryTicketsDto,
  SubmitTicketRatingDto,
} from "@alfahd/types";
import {
  allocateTicketIp,
  assignTicket,
  cancelTicket,
  completeTicket,
  createTicket,
  getTicketById,
  listTickets,
  rateTicket,
  startTicket,
  unassignTicket,
  uploadTicketPhoto,
} from "@/core/api/tickets";
import { queryKeys } from "@/core/query/query-keys";

export { extractErrorMessage } from "@/core/api/errors";

export interface UseTicketQueryOptions {
  enabled?: boolean;
}

export function useTickets(params?: QueryTicketsDto, options?: UseTicketQueryOptions) {
  return useQuery({
    queryKey: queryKeys.tickets.list(params),
    queryFn: () => listTickets(params),
    enabled: options?.enabled ?? true,
    staleTime: 15_000,
  });
}

export function useTicket(id?: string, options?: UseTicketQueryOptions) {
  return useQuery({
    queryKey: queryKeys.tickets.detail(id ?? ""),
    queryFn: id ? () => getTicketById(id) : skipToken,
    enabled: (options?.enabled ?? true) && Boolean(id),
    staleTime: 15_000,
  });
}

export function useCreateTicket() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: CreateTicketDto) => createTicket(dto),
    onSuccess: async (ticket) => {
      queryClient.setQueryData(queryKeys.tickets.detail(ticket.id), ticket);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.tickets.lists() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dispatch.batches() }),
      ]);
    },
  });
}

export function useAssignTicket() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: AssignTicketDto }) => assignTicket(id, dto),
    onSuccess: async (ticket) => {
      queryClient.setQueryData(queryKeys.tickets.detail(ticket.id), ticket);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.tickets.lists() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dispatch.batches() }),
      ]);
    },
  });
}

export function useUnassignTicket() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => unassignTicket(id),
    onSuccess: async (ticket) => {
      queryClient.setQueryData(queryKeys.tickets.detail(ticket.id), ticket);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.tickets.lists() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dispatch.batches() }),
      ]);
    },
  });
}

export function useStartTicket() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => startTicket(id),
    onSuccess: async (ticket) => {
      queryClient.setQueryData(queryKeys.tickets.detail(ticket.id), ticket);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.tickets.lists() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dispatch.batches() }),
      ]);
    },
  });
}

export function useAllocateTicketIp() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => allocateTicketIp(id),
    onSuccess: async (result) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.tickets.detail(result.ticketId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.tickets.lists() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.ipAddresses.lists() }),
      ]);
    },
  });
}

export function useUploadTicketPhoto() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, file }: { id: string; file: File }) => uploadTicketPhoto(id, file),
    onSuccess: async (photo) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.tickets.detail(photo.ticketId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.tickets.lists() }),
      ]);
    },
  });
}

export function useCompleteTicket() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: CompleteTicketDto }) => completeTicket(id, dto),
    onSuccess: async (ticket) => {
      queryClient.setQueryData(queryKeys.tickets.detail(ticket.id), ticket);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.tickets.lists() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dispatch.batches() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.routers.lists() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.ipAddresses.lists() }),
      ]);
    },
  });
}

export function useCancelTicket() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: CancelTicketDto }) => cancelTicket(id, dto),
    onSuccess: async (ticket) => {
      queryClient.setQueryData(queryKeys.tickets.detail(ticket.id), ticket);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.tickets.lists() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dispatch.batches() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.ipAddresses.lists() }),
      ]);
    },
  });
}

export function useRateTicket() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: SubmitTicketRatingDto }) => rateTicket(id, dto),
    onSuccess: async (ticket) => {
      queryClient.setQueryData(queryKeys.tickets.detail(ticket.id), ticket);
      await queryClient.invalidateQueries({ queryKey: queryKeys.tickets.lists() });
    },
  });
}
