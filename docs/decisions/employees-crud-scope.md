# Employees CRUD & Photo Scope Decisions (#70)

**Status:** Approved by @Marwan-Mamdouh on 2026-11-28 (for `#70`).

| # | Area | Approved scope / limitation | Follow-up |
| --- | --- | --- | --- |
| 1 | Profile photo upload & `photoUrl` | `capabilities.uploadPhoto` is `false`, `onPhoto` is a no-op, `createdPhotoRetry` is `null`, and `mapEmployeeToRow` returns `photoUrl: null` in `#70`. | Deferred to `#73` (A8), which owns photo upload, retry-after-create, and public URL resolution. |
| 2 | Clearing optional fields (`UpdateEmployeeDto`) | `UpdateEmployeeDto`, `UpdateEmployeeRequestDto`, and `UsersService.updateEmployee` accept and persist `null` for `phone` and `assignedWarehouseId` (technician warehouse assignment rule remains enforced). | Covered by API unit + e2e tests and web adapter tests. |
| 3 | `hireDate` immutability on edit | `hireDate` is creation-only: removed from `UpdateEmployeeDto`, `UpdateEmployeeRequestDto`, `UsersService.updateEmployee`, and stripped by web `sanitizeUpdateEmployeeDto`. | M2a e2e spec updated to verify `PATCH /employees/:id` leaves `hireDate` unchanged. |
| 4 | Production `EmployeesPresenter` adapter & warehouse lookup | `apps/web/src/app/(dashboard)/employees/page.tsx` wires `<EmployeesContainer Presenter={EmployeesPresenter} />` adapting the frozen F1 `EmployeeProps` interface over existing `EmployeeFilters`/`EmployeeTable`/`EmployeeForm`, backed by `useEmployeesController`'s warehouse lookup. | Replace `EmployeesPresenter` with the standalone F1 presenter when shipped. |
| 5 | Additive UI props/styling in UI-owned components | `@Marwan-Mamdouh` approved these changes under the accountable-owner authority for `#70`: additive optional props (`externalError`, controlled `values`/`onValuesChange`, `onEmployeeDetails`), `ON_LEAVE` labels/styling and shared label helpers. The components remain prop-driven and contain no API/query logic. UI owner `@bahaashahin`'s separate sign-off was not obtained; the owner-level authorization is recorded here instead. | Obtain UI-lane review before merge if the team requires per-lane sign-off. |
