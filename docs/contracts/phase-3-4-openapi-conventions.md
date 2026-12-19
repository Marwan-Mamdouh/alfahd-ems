# Phase 3 & 4 OpenAPI Conventions

Starting with Phase 3 and Phase 4 endpoints, the NestJS Swagger document generated from controller and DTO decorators is the source of truth for OpenAPI contract snapshots.

- **Phase 2 snapshot remains frozen**: Do **not** modify `docs/contracts/phase-2-openapi.json`, `docs/contracts/generate-phase-2-openapi.mjs`, or `docs/contracts/phase-2-openapi.test.mjs`.
- **Phase 3/4 snapshot generator**: Run `pnpm --filter @alfahd/api build` followed by `pnpm --filter @alfahd/api openapi:generate` (optional `--out <path>`, default `docs/contracts/nest-openapi.snapshot.json`).
- **Shared config**: Both `apps/api/src/main.ts` and the snapshot generator call `createSwaggerDocumentConfig()` in `apps/api/src/swagger/swagger-config.ts`.
- **Deterministic output**: The generator deep-sorts object keys via `sortObjectKeysDeep()` so diffs are stable across runs and platforms.

## Controller Conventions

Annotate every Phase 3/4 endpoint explicitly so the generated OpenAPI document captures auth requirements, intent, envelope structure, and error statuses:

- **`@ApiBearerAuth()`**: Apply on every protected controller or handler (omit only for `@Public()` routes such as login/refresh/password reset).
- **`@ApiOperation({ summary, description })`**: Give every route a concise `summary` and a `description` explaining behavioral rules, side effects, or edge cases.
- **`@ApiResponse({ status, description })`**: Document relevant error responses (`400`, `401`, `403`, `404`, `409`, etc.) and non-200 success codes (e.g., `201`, `202`).
- **Success envelope (`{ data: ... }`)**: Because `ResponseInterceptor` wraps JSON responses in `{ data }`, use `@ApiExtraModels(ResponseDto)` with `@ApiOkResponse` (or `@ApiCreatedResponse`) referencing `getSchemaPath(ResponseDto)`.

```ts
@Get()
@Roles(Role.ADMIN)
@ApiBearerAuth()
@ApiOperation({
  summary: 'List attendance records and contextual totals',
  description:
    'Employee history uses employee_id without a department filter. Empty results return an empty items array; totals ignore status and pagination.',
})
@ApiExtraModels(AttendanceListResponseDto)
@ApiOkResponse({
  schema: {
    type: 'object',
    required: ['data'],
    properties: { data: { $ref: getSchemaPath(AttendanceListResponseDto) } },
  },
})
@ApiResponse({ status: 400, description: 'Invalid filters or date range' })
@ApiResponse({ status: 401, description: 'Authentication required' })
@ApiResponse({ status: 403, description: 'ADMIN role required' })
@ApiResponse({ status: 404, description: 'Employee does not exist' })
list(@Query() query: AttendanceListRequestDto): Promise<AttendanceListResponseDto> {
  return this.attendanceService.list(query);
}
```

Reference implementation: `apps/api/src/attendance/attendance.controller.ts`.

## DTO Conventions

Because this API builds with SWC (and does **not** rely on the Nest Swagger CLI plugin), every request and response DTO property must carry explicit decorators:

- **Required properties**: `@ApiProperty(...)`
- **Optional properties**: `@ApiPropertyOptional(...)`
- **Nullable unions (`T | null`)**: TypeScript's `emitDecoratorMetadata` emits `Object` for union types like `string | null` or `number | null`. Always pass `type` and `nullable: true` explicitly:

```ts
@ApiProperty({ type: String, format: 'date-time', nullable: true })
checkOutAt!: string | null;

@ApiProperty({ type: Number, nullable: true })
hoursWorked!: number | null;

@ApiProperty({ type: String, enum: [...DEPARTMENTS, null], nullable: true })
department!: Department | null;
```

- **Enums**: Pass the shared constant tuple from `@alfahd/types` (e.g., `enum: ATTENDANCE_STATUSES`, or `enum: [...DEPARTMENTS, null]` when nullable).
- **Dates, timestamps, and IDs**: Declare `format: 'date'`, `format: 'date-time'`, or `format: 'uuid'` explicitly.
- **Integers and bounds**: Declare `type: 'integer'`, plus `minimum`, `maximum`, and `default` where applicable on query/body DTOs.

## Paginated Response DTOs

Model paginated list responses as explicit DTO classes with typed array items and pagination metadata (do not return untyped records or inline anonymous objects):

```ts
export class ExampleListResponseDto {
  @ApiProperty({ type: [ExampleListItemResponseDto] })
  items!: ExampleListItemResponseDto[];

  @ApiProperty({ type: 'integer' })
  page!: number;

  @ApiProperty({ type: 'integer' })
  pageSize!: number;

  @ApiProperty({ type: 'integer', description: 'Count after all filters, before pagination' })
  filteredTotal!: number;
}
```

Reference implementation: `apps/api/src/attendance/dto/attendance-list.dto.ts`.
