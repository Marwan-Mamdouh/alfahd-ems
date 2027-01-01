import { describe, expect, it, vi, beforeEach } from "vitest";

const { apiMock } = vi.hoisted(() => ({
  apiMock: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

vi.mock("@/core/api/axios-instance", () => ({
  api: apiMock,
  unwrap: <T>(res: { data: { data: T } }) => res.data.data,
}));

import { createCustomer, getCustomerById, listCustomers, updateCustomer } from "../customers";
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
} from "../tickets";
import { getLiveTechnicians, getTicketRoute } from "../tracking";

describe("Phase 3 API clients (customers, tickets, tracking)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("wires customer CRUD endpoints and unwraps data envelopes", async () => {
    apiMock.get.mockResolvedValueOnce({ data: { data: { items: [], total: 0 } } });
    expect(await listCustomers({ search: "Ali", page: 1, limit: 20 })).toEqual({
      items: [],
      total: 0,
    });
    expect(apiMock.get).toHaveBeenCalledWith("/customers", {
      params: { search: "Ali", page: 1, limit: 20 },
    });

    apiMock.get.mockResolvedValueOnce({ data: { data: { id: "c1" } } });
    expect(await getCustomerById("c1")).toEqual({ id: "c1" });
    expect(apiMock.get).toHaveBeenCalledWith("/customers/c1");

    apiMock.post.mockResolvedValueOnce({ data: { data: { id: "c2" } } });
    expect(await createCustomer({ name: "A", phone: "010", address: "Cairo" })).toEqual({
      id: "c2",
    });
    expect(apiMock.post).toHaveBeenCalledWith("/customers", {
      name: "A",
      phone: "010",
      address: "Cairo",
    });

    apiMock.patch.mockResolvedValueOnce({ data: { data: { id: "c2", name: "B" } } });
    expect(await updateCustomer("c2", { name: "B" })).toEqual({ id: "c2", name: "B" });
    expect(apiMock.patch).toHaveBeenCalledWith("/customers/c2", { name: "B" });
  });

  it("wires ticket lifecycle and multipart photo upload endpoints", async () => {
    apiMock.get.mockResolvedValueOnce({ data: { data: { items: [], total: 0 } } });
    await listTickets({ page: 1, limit: 20 });
    expect(apiMock.get).toHaveBeenCalledWith("/tickets", { params: { page: 1, limit: 20 } });

    apiMock.get.mockResolvedValueOnce({ data: { data: { id: "t1" } } });
    await getTicketById("t1");
    expect(apiMock.get).toHaveBeenCalledWith("/tickets/t1");

    apiMock.post.mockResolvedValueOnce({ data: { data: { id: "t1" } } });
    await createTicket({ customerId: "c1", type: "INSTALLATION", description: "Install" });
    expect(apiMock.post).toHaveBeenCalledWith("/tickets", {
      customerId: "c1",
      type: "INSTALLATION",
      description: "Install",
    });

    apiMock.post.mockResolvedValueOnce({ data: { data: { id: "t1" } } });
    await assignTicket("t1", { technicianId: "tech-1" });
    expect(apiMock.post).toHaveBeenCalledWith("/tickets/t1/assign", { technicianId: "tech-1" });

    apiMock.post.mockResolvedValueOnce({ data: { data: { id: "t1" } } });
    await unassignTicket("t1");
    expect(apiMock.post).toHaveBeenCalledWith("/tickets/t1/unassign");

    apiMock.post.mockResolvedValueOnce({ data: { data: { id: "t1" } } });
    await startTicket("t1");
    expect(apiMock.post).toHaveBeenCalledWith("/tickets/t1/start");

    apiMock.post.mockResolvedValueOnce({
      data: { data: { ticketId: "t1", alreadyAllocated: false } },
    });
    await allocateTicketIp("t1");
    expect(apiMock.post).toHaveBeenCalledWith("/tickets/t1/allocate-ip");

    apiMock.post.mockResolvedValueOnce({ data: { data: { id: "p1", ticketId: "t1" } } });
    const file = new File(["img"], "proof.png", { type: "image/png" });
    await uploadTicketPhoto("t1", file);
    expect(apiMock.post).toHaveBeenCalledWith("/tickets/t1/photos", expect.any(FormData));

    apiMock.post.mockResolvedValueOnce({ data: { data: { id: "t1" } } });
    await completeTicket("t1", { routerId: "r1" });
    expect(apiMock.post).toHaveBeenCalledWith("/tickets/t1/complete", { routerId: "r1" });

    apiMock.post.mockResolvedValueOnce({ data: { data: { id: "t1" } } });
    await cancelTicket("t1", { reason: "Customer cancelled" });
    expect(apiMock.post).toHaveBeenCalledWith("/tickets/t1/cancel", {
      reason: "Customer cancelled",
    });

    apiMock.post.mockResolvedValueOnce({ data: { data: { id: "t1", customerRating: 5 } } });
    await rateTicket("t1", { rating: 5, feedback: "Great" });
    expect(apiMock.post).toHaveBeenCalledWith("/tickets/t1/rating", {
      rating: 5,
      feedback: "Great",
    });
  });

  it("wires live tracking and ticket route endpoints", async () => {
    apiMock.get.mockResolvedValueOnce({ data: { data: [] } });
    expect(await getLiveTechnicians()).toEqual([]);
    expect(apiMock.get).toHaveBeenCalledWith("/tracking/live");

    apiMock.get.mockResolvedValueOnce({ data: { data: [] } });
    expect(await getTicketRoute("t1")).toEqual([]);
    expect(apiMock.get).toHaveBeenCalledWith("/tracking/tickets/t1/route");
  });
});
