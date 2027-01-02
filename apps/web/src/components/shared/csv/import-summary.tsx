"use client";

import React, { useState } from "react";
import { CheckCircle2, AlertTriangle, XCircle, ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export interface ImportErrorRow {
  row: number;
  address: string;
  reason: string;
}

export interface ImportSummaryLabels {
  inserted: string;
  skipped: string;
  failed: string;
  totalLabel: string;
  toggleErrors: (count: number) => string;
  rowHeader: string;
  valueHeader: string;
  reasonHeader: string;
}

const DEFAULT_LABELS: ImportSummaryLabels = {
  inserted: "Imported",
  skipped: "Skipped",
  failed: "Failed",
  totalLabel: "Total rows evaluated:",
  toggleErrors: (count) => `View ${count} Failed Row Details`,
  rowHeader: "Row",
  valueHeader: "Value",
  reasonHeader: "Reason",
};

export interface ImportSummaryTestIds {
  root?: string;
  inserted?: string;
  skipped?: string;
  failed?: string;
  total?: string;
  errorsTable?: string;
}

export interface ImportSummaryProps {
  inserted?: number;
  skipped?: number;
  errors?: ImportErrorRow[];
  total?: number;
  showTotalWhenUndefined?: boolean;
  dir?: "ltr" | "ltr" | "rtl";
  defaultExpanded?: boolean;
  labels?: Partial<ImportSummaryLabels>;
  testIds?: ImportSummaryTestIds;
  className?: string;
}

export function ImportSummary({
  inserted = 0,
  skipped = 0,
  errors = [],
  total: totalProp,
  showTotalWhenUndefined = true,
  dir,
  defaultExpanded = false,
  labels: labelsOverride,
  testIds,
  className,
}: ImportSummaryProps) {
  const [showErrorDetails, setShowErrorDetails] = useState(defaultExpanded);
  const hasExplicitTotal = typeof totalProp === "number" && Number.isFinite(totalProp);
  const total = hasExplicitTotal ? totalProp : inserted + skipped + errors.length;
  const shouldShowTotal = hasExplicitTotal || showTotalWhenUndefined;
  const labels = { ...DEFAULT_LABELS, ...labelsOverride };
  const isRtl = dir === "rtl";

  return (
    <div
      dir={dir}
      className={cn("space-y-4 w-full", className)}
      data-testid={testIds?.root ?? "import-summary"}
    >
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3 text-center">
        {/* Inserted */}
        <div
          className="flex flex-col items-center justify-center p-3 rounded-xl border bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-400"
          data-testid={testIds?.inserted ?? "summary-stat-inserted"}
        >
          <div className="flex items-center gap-1.5 text-xs font-medium">
            <CheckCircle2 className="size-3.5" />
            <span>{labels.inserted}</span>
          </div>
          <span className="text-xl font-bold mt-0.5">{inserted}</span>
        </div>

        {/* Skipped */}
        <div
          className="flex flex-col items-center justify-center p-3 rounded-xl border bg-amber-500/10 border-amber-500/20 text-amber-700 dark:text-amber-400"
          data-testid={testIds?.skipped ?? "summary-stat-skipped"}
        >
          <div className="flex items-center gap-1.5 text-xs font-medium">
            <AlertTriangle className="size-3.5" />
            <span>{labels.skipped}</span>
          </div>
          <span className="text-xl font-bold mt-0.5">{skipped}</span>
        </div>

        {/* Failed */}
        <div
          className={cn(
            "flex flex-col items-center justify-center p-3 rounded-xl border text-muted-foreground",
            errors.length > 0
              ? "bg-destructive/10 border-destructive/20 text-destructive"
              : "bg-muted/40 border-border"
          )}
          data-testid={testIds?.failed ?? "summary-stat-failed"}
        >
          <div className="flex items-center gap-1.5 text-xs font-medium">
            <XCircle className="size-3.5" />
            <span>{labels.failed}</span>
          </div>
          <span className="text-xl font-bold mt-0.5">{errors.length}</span>
        </div>
      </div>

      {shouldShowTotal && (
        <p className="text-xs text-muted-foreground text-center" data-testid={testIds?.total}>
          {labels.totalLabel} <span className="font-semibold text-foreground">{total}</span>
        </p>
      )}

      {/* Row-level errors accordion / details */}
      {errors.length > 0 && (
        <div
          className="border rounded-xl overflow-hidden text-xs"
          data-testid="import-errors-container"
        >
          <Button
            type="button"
            variant="ghost"
            onClick={() => setShowErrorDetails((prev) => !prev)}
            className={cn(
              "flex items-center justify-between w-full h-auto rounded-none p-3 text-xs font-medium bg-muted/30 hover:bg-muted/50",
              isRtl ? "text-right" : "text-left"
            )}
            data-testid="toggle-error-details-btn"
          >
            <span className="text-destructive font-semibold">
              {labels.toggleErrors(errors.length)}
            </span>
            {showErrorDetails ? (
              <ChevronUp className="size-4 text-muted-foreground" />
            ) : (
              <ChevronDown className="size-4 text-muted-foreground" />
            )}
          </Button>

          {showErrorDetails && (
            <div className="max-h-60 overflow-y-auto divide-y">
              <table
                className={cn("w-full border-collapse", isRtl ? "text-right" : "text-left")}
                data-testid={testIds?.errorsTable}
              >
                <thead className="bg-muted/50 text-muted-foreground font-medium sticky top-0">
                  <tr>
                    <th className="py-2 px-3 w-16">{labels.rowHeader}</th>
                    <th className="py-2 px-3">{labels.valueHeader}</th>
                    <th className="py-2 px-3">{labels.reasonHeader}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {errors.map((err, index) => (
                    <tr key={`${err.row}-${err.address}-${index}`} className="hover:bg-muted/20">
                      <td className="py-1.5 px-3 font-mono text-muted-foreground">#{err.row}</td>
                      <td className="py-1.5 px-3 font-mono font-medium truncate max-w-[140px] dir-ltr">
                        {err.address || "—"}
                      </td>
                      <td className="py-1.5 px-3 text-destructive/90">{err.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
