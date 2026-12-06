"use client";

import { useMemo, useState } from "react";
import { CalendarCheck, Download } from "lucide-react";
import type { Department } from "@alfahd/types";
import type { AttendanceListItemDto } from "@/core/api/types";
import type { AttendanceProps } from "@/phase2-handoff/interfaces";
import { TablePagination } from "@/components/shared/data-table/pagination";
import { Button } from "@/components/ui/button";
import { mapAttendanceItemToTableRow } from "./attendance-adapters";
import { AttendanceExportDialog } from "./attendance-export-dialog";
import { AttendanceFilters } from "./attendance-filters";
import { AttendanceOverrideDialog } from "./attendance-override-dialog";
import { AttendanceTable } from "./attendance-table";
import { AttendanceTotalsCards } from "./attendance-totals-cards";
import { EmployeeAttendanceHistory } from "./employee-attendance-history";
import type { AttendanceContainerExtras } from "./use-attendance-controller";

export type AttendancePresenterProps = AttendanceProps & Partial<AttendanceContainerExtras>;

export function AttendancePresenter(props: AttendancePresenterProps) {
  const {
    data,
    filter,
    capabilities,
    onFilterChange,
    onPageChange,
    job,
    override,
    exportAction,
    onOverride,
    onExport,
  } = props;

  const isFetching = props.isFetching ?? false;
  const selectedEmployee = props.selectedEmployee ?? null;
  const employeeHistory = props.employeeHistory;
  const employeesLookup = props.employeesLookup;
  const onSelectEmployee = props.onSelectEmployee ?? (() => {});
  const onExportWithFilter =
    props.onExportWithFilter ?? (async () => onExport());
  const onResetExport = props.onResetExport ?? (() => {});
  const onClearOverrideError = props.onClearOverrideError ?? (() => {});

  const [editingRecord, setEditingRecord] = useState<AttendanceListItemDto | null>(null);
  const [exportOpen, setExportOpen] = useState<boolean>(false);

  const pageData = data.kind === "ready" ? data.value : null;

  const dtoById = useMemo(() => {
    const map = new Map<string, AttendanceListItemDto>();
    if (pageData) {
      for (const item of pageData.page.items) {
        map.set(item.id, item);
      }
    }
    return map;
  }, [pageData]);

  const tableRows = useMemo(
    () => (pageData ? pageData.page.items.map(mapAttendanceItemToTableRow) : []),
    [pageData]
  );

  const employeeOptions = useMemo(
    () =>
      employeesLookup?.kind === "ready"
        ? employeesLookup.value.map((emp) => ({ id: emp.id, name: emp.name }))
        : [],
    [employeesLookup]
  );

  const totals = pageData?.totals ?? null;
  const totalPages = pageData
    ? Math.max(1, Math.ceil(pageData.page.total / pageData.page.pageSize))
    : 1;

  if (!capabilities.view) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700"
        dir="rtl"
      >
        غير مصرح بعرض سجلات الحضور والانصراف.
      </div>
    );
  }

  return (
    <div className="space-y-6" dir="rtl">
      {/* Header */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-l from-teal-700 via-teal-600 to-teal-500 p-6 text-white shadow-sm">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/15">
              <CalendarCheck className="h-6 w-6" />
            </div>

            <div>
              <h1 className="text-2xl font-bold">إدارة الحضور والانصراف</h1>
              <p className="mt-1 text-sm text-white/80">
                متابعة سجلات الحضور، إحصائيات الالتزام، والتعديلات الإدارية
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="rounded-full bg-white/15 px-4 py-2 text-sm font-semibold">
              {totals !== null ? totals.total.toLocaleString("ar-EG") : "—"} سجل
            </div>

            {capabilities.export && (
              <Button
                type="button"
                onClick={() => {
                  onResetExport();
                  setExportOpen(true);
                }}
                className="bg-white text-teal-700 hover:bg-teal-50"
              >
                <Download className="h-4 w-4" />
                تصدير تقرير الحضور
              </Button>
            )}
          </div>
        </div>
      </div>

      {selectedEmployee && employeeHistory ? (
        <EmployeeAttendanceHistory
          {...employeeHistory}
          employeeName={selectedEmployee.name}
          department={selectedEmployee.department}
          onBack={() => onSelectEmployee(null)}
        />
      ) : (
        <>
          {/* Summary cards: strictly derived from server totals across all matching pages */}
          <AttendanceTotalsCards
            totals={totals}
            isLoading={data.kind === "loading"}
          />

          {/* Records & filters */}
          <section className="space-y-5 rounded-2xl border bg-card p-5 shadow-sm">
            <div>
              <h2 className="text-lg font-semibold text-foreground">سجلات الحضور والانصراف</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                استخدم الفلاتر للبحث، واضغط على أي سجل لعرض السجل التاريخي للموظف.
              </p>
            </div>

            <AttendanceFilters
              employees={employeeOptions}
              value={filter}
              disabled={data.kind === "loading"}
              onChange={onFilterChange}
              onReset={() => onFilterChange({})}
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                عدد السجلات المطابقة: {totals !== null ? totals.total.toLocaleString("ar-EG") : "—"}
              </p>
              <p className="text-xs text-muted-foreground">
                اضغط على الصف لعرض سجل الموظف
              </p>
            </div>

            <AttendanceTable
              records={tableRows}
              isLoading={data.kind === "loading"}
              error={data.kind === "error" ? new Error(data.message) : null}
              onRetry={data.kind === "error" ? data.retry : undefined}
              onRecordClick={(row) => {
                const dto = dtoById.get(row.id);
                onSelectEmployee({
                  id: dto?.userId ?? row.employeeId,
                  name: dto?.employeeName ?? row.employeeName,
                  department: (dto?.department ?? null) as Department | null,
                });
              }}
              onHistoryClick={(row) => {
                const dto = dtoById.get(row.id);
                onSelectEmployee({
                  id: dto?.userId ?? row.employeeId,
                  name: dto?.employeeName ?? row.employeeName,
                  department: (dto?.department ?? null) as Department | null,
                });
              }}
              canOverride={capabilities.override}
              onOverrideClick={(row) => {
                const dto = dtoById.get(row.id);
                if (dto) {
                  onClearOverrideError();
                  setEditingRecord(dto);
                }
              }}
            />

            {pageData && (
              <TablePagination
                page={pageData.page.page}
                totalPages={totalPages}
                total={pageData.page.total}
                onPageChange={onPageChange}
              />
            )}

            {isFetching && (
              <p className="text-center text-xs text-muted-foreground">جارٍ التحديث...</p>
            )}
          </section>
        </>
      )}

      <AttendanceOverrideDialog
        open={Boolean(editingRecord)}
        record={editingRecord}
        mutation={override}
        onSubmit={onOverride}
        onClose={() => setEditingRecord(null)}
        onClearError={onClearOverrideError}
      />

      <AttendanceExportDialog
        open={exportOpen}
        initialFilter={filter}
        job={job}
        pending={exportAction.pending}
        error={exportAction.error}
        onStartExport={onExportWithFilter}
        onReset={onResetExport}
        onClose={() => setExportOpen(false)}
      />
    </div>
  );
}
