import { api, unwrap } from "@/core/api/axios-instance";
import { ENDPOINTS } from "@/core/api/endpoints";
import { normalizePaginatedResponse } from "@/core/api/pagination";
import type {
  ProductDto,
  CreateProductDto,
  UpdateProductDto,
  QueryProductsDto,
  PaginatedResult,
} from "@/core/api/types";

/**
 * Fetch paginated products catalog with optional search, category, and low stock filters.
 */
export async function fetchProducts(
  params?: QueryProductsDto
): Promise<PaginatedResult<ProductDto>> {
  const response = await api.get<{ data: { items: ProductDto[]; total: number } }>(
    ENDPOINTS.products.list,
    { params }
  );
  const data = unwrap(response);
  const page =
    params?.offset !== undefined && params?.limit
      ? Math.floor(params.offset / params.limit) + 1
      : 1;
  const pageSize = params?.limit ?? 20;
  return normalizePaginatedResponse<ProductDto>(data, page, pageSize);
}

/**
 * Fetch every product page for selectors and historical label resolution.
 * The API caps `limit` at 100, so callers needing the full catalog page explicitly.
 */
export async function fetchAllProducts(options?: {
  activeOnly?: boolean;
}): Promise<ProductDto[]> {
  const pageSize = 100;
  const products: ProductDto[] = [];
  let offset = 0;

  for (;;) {
    const page = await fetchProducts({
      limit: pageSize,
      offset,
      ...(options?.activeOnly ? { activeOnly: true } : {}),
    });
    products.push(...page.items);
    offset += pageSize;
    if (page.items.length < pageSize || offset >= page.total) break;
  }

  return products;
}

/**
 * Fetch a single product by ID.
 */
export async function fetchProductById(id: string): Promise<ProductDto> {
  const response = await api.get<{ data: ProductDto }>(
    ENDPOINTS.products.byId(id)
  );
  return unwrap(response);
}

/**
 * Create a new product in the catalog (ADMIN, WAREHOUSE_STAFF).
 * Normalizes SKU to uppercase before submission.
 */
export async function createProduct(
  dto: CreateProductDto
): Promise<ProductDto> {
  const payload: CreateProductDto = {
    ...dto,
    sku: dto.sku.trim().toUpperCase(),
  };
  const response = await api.post<{ data: ProductDto }>(
    ENDPOINTS.products.create,
    payload
  );
  return unwrap(response);
}

/**
 * Update an existing product (ADMIN, WAREHOUSE_STAFF).
 */
export async function updateProduct(
  id: string,
  dto: UpdateProductDto
): Promise<ProductDto> {
  const payload: UpdateProductDto = {
    ...dto,
    ...(dto.sku ? { sku: dto.sku.trim().toUpperCase() } : {}),
  };
  const response = await api.patch<{ data: ProductDto }>(
    ENDPOINTS.products.update(id),
    payload
  );
  return unwrap(response);
}

/**
 * Deactivate a product (soft deactivation, ADMIN only).
 * Physical hard deletion is never performed.
 */
export async function deleteProduct(id: string): Promise<void> {
  await api.delete(ENDPOINTS.products.byId(id));
}

/**
 * Reactivate a deactivated product (ADMIN only).
 */
export async function reactivateProduct(id: string): Promise<void> {
  await api.post(ENDPOINTS.products.reactivate(id));
}


