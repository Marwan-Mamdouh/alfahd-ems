import { api, unwrap } from "@/core/api/axios-instance";
import { ENDPOINTS } from "@/core/api/endpoints";
import type {
  CreateCustomerDto,
  CustomerDto,
  QueryCustomersDto,
  UpdateCustomerDto,
} from "@alfahd/types";

export interface CustomerListResult {
  items: CustomerDto[];
  total: number;
  page?: number;
  limit?: number;
}

export async function listCustomers(params?: QueryCustomersDto): Promise<CustomerListResult> {
  const response = await api.get<{ data: CustomerListResult }>(ENDPOINTS.customers.list, {
    params,
  });
  return unwrap(response);
}

export async function getCustomerById(id: string): Promise<CustomerDto> {
  const response = await api.get<{ data: CustomerDto }>(ENDPOINTS.customers.byId(id));
  return unwrap(response);
}

export async function createCustomer(dto: CreateCustomerDto): Promise<CustomerDto> {
  const response = await api.post<{ data: CustomerDto }>(ENDPOINTS.customers.create, dto);
  return unwrap(response);
}

export async function updateCustomer(
  id: string,
  dto: UpdateCustomerDto
): Promise<CustomerDto> {
  const response = await api.patch<{ data: CustomerDto }>(ENDPOINTS.customers.update(id), dto);
  return unwrap(response);
}
