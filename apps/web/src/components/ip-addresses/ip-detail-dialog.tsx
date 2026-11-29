"use client";

import React from "react";
import { Globe, Loader2, ShieldAlert, User, Clock, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IpDialogShell } from "./ip-dialog-shell";
import {
  IpOperationalStatusBadge,
  IpArchivedStatusBadge,
} from "./ip-status-badge";
import type { IpAddressRow } from "./types";

export interface IpDetailDialogProps {
  isOpen: boolean;
  onClose: () => void;
  ip: IpAddressRow | null;
  isLoading?: boolean;
  isError?: boolean;
  error?: string | null;
}

export function IpDetailDialog({
  isOpen,
  onClose,
  ip,
  isLoading = false,
  isError = false,
  error = null,
}: IpDetailDialogProps) {
  return (
    <IpDialogShell
      isOpen={isOpen}
      onClose={onClose}
      titleId="ip-detail-title"
      title={
        <span className="flex items-center gap-2">
          <span>تفاصيل عنوان IP:</span>
          <span className="font-mono text-sm dir-ltr">{ip?.address ?? ""}</span>
        </span>
      }
      subtitle="عرض البيانات التفصيلية وحالة التخصيص والملاحظات الكاملة للعنوان."
      icon={<Globe className="h-5 w-5" />}
      maxWidthClassName="max-w-lg"
      scrollBody
      testId="ip-detail-dialog"
      closeButtonTestId="ip-detail-close-btn"
      footer={
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onClose}
          className="h-9 px-4 text-xs"
          data-testid="ip-detail-footer-close-btn"
        >
          إغلاق
        </Button>
      }
    >
      {isLoading && !ip && (
        <div
          className="flex flex-col items-center justify-center py-10 gap-3 text-muted-foreground"
          data-testid="ip-detail-loading"
        >
          <Loader2 className="size-6 animate-spin text-teal-600" />
          <p className="text-xs">جاري تحميل تفاصيل العنوان...</p>
        </div>
      )}

      {isError && (
        <div
          className="flex items-center gap-2 rounded-xl border border-destructive/20 bg-destructive/10 p-3 text-xs text-destructive"
          data-testid="ip-detail-error"
        >
          <ShieldAlert className="size-4 shrink-0" />
          <span>{error || "تعذر تحميل تفاصيل العنوان"}</span>
        </div>
      )}

      {ip && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-border bg-muted/20 p-3 space-y-1.5">
              <span className="text-[11px] text-muted-foreground block">الحالة التشغيلية</span>
              <IpOperationalStatusBadge status={ip.status} />
            </div>

            <div className="rounded-xl border border-border bg-muted/20 p-3 space-y-1.5">
              <span className="text-[11px] text-muted-foreground block">حالة الأرشفة</span>
              <IpArchivedStatusBadge isArchived={ip.isArchived} />
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground flex items-center gap-1.5">
                <User className="size-3.5" />
                <span>معرف العميل المخصص:</span>
              </span>
              <span className="font-mono font-medium text-foreground dir-ltr">
                {ip.customerId ?? "غير مخصص"}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground flex items-center gap-1.5">
                <Clock className="size-3.5" />
                <span>تاريخ الإنشاء:</span>
              </span>
              <span className="text-foreground">
                {new Date(ip.createdAt).toLocaleString("ar-EG")}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground flex items-center gap-1.5">
                <Clock className="size-3.5" />
                <span>آخر تحديث:</span>
              </span>
              <span className="text-foreground">
                {new Date(ip.updatedAt).toLocaleString("ar-EG")}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-1.5">
            <span className="font-medium text-foreground flex items-center gap-1.5">
              <FileText className="size-3.5 text-muted-foreground" />
              <span>الملاحظات</span>
            </span>
            <p
              className="text-muted-foreground leading-relaxed whitespace-pre-wrap wrap-break-word"
              data-testid="ip-detail-notes"
            >
              {ip.notes?.trim() ? ip.notes : "لا توجد ملاحظات مسجلة لهذا العنوان."}
            </p>
          </div>
        </div>
      )}
    </IpDialogShell>
  );
}
