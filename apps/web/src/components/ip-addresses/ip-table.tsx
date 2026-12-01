"use client";

import React from "react";
import {
  Globe,
  Lock,
  Unlock,
  Archive,
  RotateCcw,
  History,
  FileEdit,
  Loader2,
  Clock,
} from "lucide-react";
import { IpStatus } from "@alfahd/types";
import { Button } from "@/components/ui/button";
import {
  IpOperationalStatusBadge,
  IpArchivedStatusBadge,
} from "./ip-status-badge";
import type { IpAddressRow } from "./types";

export interface IpTableProps {
  items: IpAddressRow[];
  isLoading?: boolean;
  canManage?: boolean;
  onReserve?: (row: IpAddressRow) => void;
  onRelease?: (row: IpAddressRow) => void;
  onArchive?: (row: IpAddressRow) => void;
  onUnarchive?: (row: IpAddressRow) => void;
  onEditNotes?: (row: IpAddressRow) => void;
  onViewHistory?: (row: IpAddressRow) => void;
  onViewDetails?: (row: IpAddressRow) => void;
}

export function IpTable({
  items,
  isLoading = false,
  canManage = false,
  onReserve,
  onRelease,
  onArchive,
  onUnarchive,
  onEditNotes,
  onViewHistory,
  onViewDetails,
}: IpTableProps) {
  if (isLoading) {
    return (
      <div
        className="flex min-h-[300px] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-card p-8 text-center"
        data-testid="ip-table-loading"
      >
        <Loader2 className="size-8 animate-spin text-teal-600 dark:text-teal-400" />
        <p className="text-sm text-muted-foreground">جاري تحميل بيانات عناوين IP...</p>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div
        className="flex min-h-[300px] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-card p-8 text-center"
        data-testid="ip-table-empty"
      >
        <div className="flex size-12 items-center justify-center rounded-full bg-muted">
          <Globe className="size-6 text-muted-foreground" />
        </div>
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-foreground">لا توجد عناوين IP مطابقة</h3>
          <p className="text-sm text-muted-foreground">
            لم يتم العثور على أي عناوين IP تطابق معايير البحث أو التصفية المحددة.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs"
      data-testid="ip-table"
    >
      <div className="overflow-x-auto">
        <table className="w-full text-right text-sm">
          <thead className="border-b border-border bg-muted/40 text-xs font-semibold uppercase text-muted-foreground">
            <tr>
              <th className="px-5 py-4 text-right">عنوان IPv4</th>
              <th className="px-5 py-4 text-center">الحالة التشغيلية</th>
              <th className="px-5 py-4 text-center">حالة الأرشفة</th>
              <th className="px-5 py-4 text-right">الملاحظات</th>
              <th className="px-5 py-4 text-right">تاريخ الإضافة</th>
              {canManage && <th className="px-5 py-4 text-center">الإجراءات</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {items.map((row) => {
              const isReserved = row.status === IpStatus.RESERVED;
              const isFree = row.status === IpStatus.FREE;
              const isArchived = row.isArchived;

              return (
                <tr
                  key={row.id}
                  className="transition-colors hover:bg-muted/30"
                  data-testid={`ip-row-${row.id}`}
                >
                  {/* IP Address */}
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-2">
                      <Globe className="size-4 text-muted-foreground shrink-0" />
                      {onViewDetails ? (
                        <Button
                          type="button"
                          variant="link"
                          size="xs"
                          onClick={() => onViewDetails(row)}
                          className="h-auto p-0 font-mono font-medium text-foreground dir-ltr text-left hover:text-teal-600"
                          aria-label={`عرض تفاصيل ${row.address}`}
                          data-testid={`detail-btn-${row.id}`}
                        >
                          <span data-testid={`ip-address-${row.id}`}>{row.address}</span>
                        </Button>
                      ) : (
                        <span
                          className="font-mono font-medium text-foreground dir-ltr text-left"
                          data-testid={`ip-address-${row.id}`}
                        >
                          {row.address}
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Operational Status Badge */}
                  <td className="px-5 py-4 text-center">
                    <IpOperationalStatusBadge
                      status={row.status}
                      testId={
                        isFree
                          ? `ip-status-free-${row.id}`
                          : `ip-status-reserved-${row.id}`
                      }
                    />
                  </td>

                  {/* Archive Badge */}
                  <td className="px-5 py-4 text-center">
                    <IpArchivedStatusBadge
                      isArchived={isArchived}
                      testId={
                        isArchived
                          ? `ip-archived-badge-${row.id}`
                          : `ip-active-badge-${row.id}`
                      }
                    />
                  </td>

                  {/* Notes */}
                  <td
                    className="px-5 py-4 text-muted-foreground max-w-[220px] truncate"
                    title={row.notes ?? ""}
                  >
                    {row.notes ? row.notes : <span className="text-muted-foreground/50">—</span>}
                  </td>

                  {/* Date */}
                  <td className="px-5 py-4 text-xs text-muted-foreground whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <Clock className="size-3.5" />
                      <span>{new Date(row.createdAt).toLocaleDateString("ar-EG")}</span>
                    </div>
                  </td>

                  {/* Admin Actions */}
                  {canManage && (
                    <td className="px-5 py-4 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {/* Reserve Action (when FREE and !isArchived) */}
                        {isFree && !isArchived && (
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => onReserve?.(row)}
                            className="gap-1 border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 hover:text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-900/40"
                            title="حجز العنوان"
                            data-testid={`reserve-btn-${row.id}`}
                          >
                            <Lock className="size-3.5" />
                            حجز
                          </Button>
                        )}

                        {/* Release Action (when RESERVED and !isArchived) */}
                        {isReserved && !isArchived && (
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => onRelease?.(row)}
                            className="gap-1 border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 hover:text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-900/40"
                            title="تحرير العنوان"
                            data-testid={`release-btn-${row.id}`}
                          >
                            <Unlock className="size-3.5" />
                            تحرير
                          </Button>
                        )}

                        {/* Archive Action (when !isArchived) */}
                        {!isArchived && (
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => onArchive?.(row)}
                            disabled={isReserved}
                            className="gap-1 border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                            title={
                              isReserved
                                ? "لا يمكن أرشفة عنوان محجوز. حرره أولاً."
                                : "أرشفة العنوان"
                            }
                            data-testid={`archive-btn-${row.id}`}
                          >
                            <Archive className="size-3.5" />
                            أرشفة
                          </Button>
                        )}

                        {/* Unarchive Action (when isArchived) */}
                        {isArchived && (
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => onUnarchive?.(row)}
                            className="gap-1 border-teal-200 bg-teal-50 text-teal-700 hover:bg-teal-100 hover:text-teal-800 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-300 dark:hover:bg-teal-900/40"
                            title="إلغاء الأرشفة"
                            data-testid={`unarchive-btn-${row.id}`}
                          >
                            <RotateCcw className="size-3.5" />
                            إلغاء الأرشفة
                          </Button>
                        )}

                        {/* Edit Notes */}
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-xs"
                          onClick={() => onEditNotes?.(row)}
                          className="size-7 text-muted-foreground hover:text-foreground"
                          title="تعديل الملاحظات"
                          aria-label="تعديل الملاحظات"
                          data-testid={`edit-notes-btn-${row.id}`}
                        >
                          <FileEdit className="size-3.5" />
                        </Button>

                        {/* View History */}
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-xs"
                          onClick={() => onViewHistory?.(row)}
                          className="size-7 text-muted-foreground hover:text-foreground"
                          title="عرض سجل العمليات"
                          aria-label="عرض سجل العمليات"
                          data-testid={`history-btn-${row.id}`}
                        >
                          <History className="size-3.5" />
                        </Button>
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
