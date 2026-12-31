import { api, unwrap } from "@/core/api/axios-instance";
import { ENDPOINTS } from "@/core/api/endpoints";
import type {
  AllocateTicketIpResponseDto,
  AssignTicketDto,
  CancelTicketDto,
  CompleteTicketDto,
  CreateTicketDto,
  QueryTicketsDto,
  SubmitTicketRatingDto,
  TicketDto,
  TicketPhotoDto,
} from "@alfahd/types";

export interface TicketListResult {
  items: TicketDto[];
  total: number;
  page?: number;
  limit?: number;
}

export async function listTickets(params?: QueryTicketsDto): Promise<TicketListResult> {
  const response = await api.get<{ data: TicketListResult }>(ENDPOINTS.tickets.list, { params });
  return unwrap(response);
}

export async function getTicketById(id: string): Promise<TicketDto> {
  const response = await api.get<{ data: TicketDto }>(ENDPOINTS.tickets.byId(id));
  return unwrap(response);
}

export async function createTicket(dto: CreateTicketDto): Promise<TicketDto> {
  const response = await api.post<{ data: TicketDto }>(ENDPOINTS.tickets.create, dto);
  return unwrap(response);
}

export async function assignTicket(id: string, dto: AssignTicketDto): Promise<TicketDto> {
  const response = await api.post<{ data: TicketDto }>(ENDPOINTS.tickets.assign(id), dto);
  return unwrap(response);
}

export async function unassignTicket(id: string): Promise<TicketDto> {
  const response = await api.post<{ data: TicketDto }>(ENDPOINTS.tickets.unassign(id));
  return unwrap(response);
}

export async function startTicket(id: string): Promise<TicketDto> {
  const response = await api.post<{ data: TicketDto }>(ENDPOINTS.tickets.start(id));
  return unwrap(response);
}

export async function allocateTicketIp(id: string): Promise<AllocateTicketIpResponseDto> {
  const response = await api.post<{ data: AllocateTicketIpResponseDto }>(
    ENDPOINTS.tickets.allocateIp(id)
  );
  return unwrap(response);
}

export async function uploadTicketPhoto(id: string, file: File): Promise<TicketPhotoDto> {
  const formData = new FormData();
  formData.append("file", file);
  const response = await api.post<{ data: TicketPhotoDto }>(ENDPOINTS.tickets.photos(id), formData);
  return unwrap(response);
}

export async function completeTicket(id: string, dto: CompleteTicketDto): Promise<TicketDto> {
  const response = await api.post<{ data: TicketDto }>(ENDPOINTS.tickets.complete(id), dto);
  return unwrap(response);
}

export async function cancelTicket(id: string, dto: CancelTicketDto): Promise<TicketDto> {
  const response = await api.post<{ data: TicketDto }>(ENDPOINTS.tickets.cancel(id), dto);
  return unwrap(response);
}

export async function rateTicket(id: string, dto: SubmitTicketRatingDto): Promise<TicketDto> {
  const response = await api.post<{ data: TicketDto }>(ENDPOINTS.tickets.rating(id), dto);
  return unwrap(response);
}
