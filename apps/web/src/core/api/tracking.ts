import { api, unwrap } from "@/core/api/axios-instance";
import { ENDPOINTS } from "@/core/api/endpoints";
import type { LiveTechnicianLocationDto, TicketRoutePointDto } from "@alfahd/types";

export async function getLiveTechnicians(): Promise<LiveTechnicianLocationDto[]> {
  const response = await api.get<{ data: LiveTechnicianLocationDto[] }>(ENDPOINTS.tracking.live);
  return unwrap(response);
}

export async function getTicketRoute(ticketId: string): Promise<TicketRoutePointDto[]> {
  const response = await api.get<{ data: TicketRoutePointDto[] }>(
    ENDPOINTS.tracking.ticketRoute(ticketId)
  );
  return unwrap(response);
}
