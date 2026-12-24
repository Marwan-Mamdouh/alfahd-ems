"use client";

import {
  Building2,
  CheckCircle2,
  Clock,
  Compass,
  Layers,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import type {
  AssignmentBatchStatus,
  AssignmentSuggestionScoreDetailsDto,
  AssignmentSuggestionStatus,
} from "@/phase3-proposal/contracts";

const SUGGESTION_STATUS_META: Record<
  AssignmentSuggestionStatus,
  { label: string; className: string }
> = {
  PROPOSED: {
    label: "مقترح (PROPOSED)",
    className:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
  },
  CONFIRMED: {
    label: "مؤكد (CONFIRMED)",
    className:
      "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
  },
  REJECTED: {
    label: "مرفوض (REJECTED)",
    className:
      "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300",
  },
  SUPERSEDED: {
    label: "مُلغى بتعيين مباشر (SUPERSEDED)",
    className:
      "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
  },
};

const BATCH_STATUS_META: Record<AssignmentBatchStatus, { label: string; className: string }> = {
  DRAFT: {
    label: "مسودة بانتظار المراجعة (DRAFT)",
    className:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
  },
  PARTIAL: {
    label: "مراجعة جزئية (PARTIAL)",
    className:
      "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300",
  },
  COMPLETED: {
    label: "مكتملة ومؤكدة (COMPLETED)",
    className:
      "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
  },
};

export function SuggestionStatusBadge({ status }: { status: AssignmentSuggestionStatus }) {
  const meta = SUGGESTION_STATUS_META[status];
  const Icon =
    status === "CONFIRMED"
      ? CheckCircle2
      : status === "REJECTED"
        ? XCircle
        : status === "SUPERSEDED"
          ? ShieldAlert
          : Clock;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.className}`}
      data-testid={`suggestion-status-${status.toLowerCase()}`}
    >
      <Icon className="size-3" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}

export function BatchStatusBadge({ status }: { status: AssignmentBatchStatus }) {
  const meta = BATCH_STATUS_META[status];
  const Icon = status === "COMPLETED" ? CheckCircle2 : status === "PARTIAL" ? Layers : Clock;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.className}`}
      data-testid={`batch-status-${status.toLowerCase()}`}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}

export function formatDistanceKm(distanceKm: number | null | undefined): string {
  if (distanceKm === null || distanceKm === undefined || !Number.isFinite(distanceKm)) {
    return "غير متاحة";
  }
  return `${distanceKm.toFixed(1)} كم`;
}

export function SuggestionScoreDetails({
  scoreDetails,
  testId,
}: {
  scoreDetails: AssignmentSuggestionScoreDetailsDto;
  testId?: string;
}) {
  return (
    <div
      className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground"
      data-testid={testId ?? "suggestion-score-details"}
    >
      <span className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 px-2 py-0.5 font-medium text-foreground">
        تركيبات الشهر: <strong>{scoreDetails.monthlyInstalls}</strong>
      </span>
      <span className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 px-2 py-0.5 font-medium text-foreground">
        الحمل النشط: <strong>{scoreDetails.activeLoad}</strong>
      </span>
      <span className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 px-2 py-0.5 font-medium text-foreground">
        <Compass className="size-3 text-teal-600" aria-hidden="true" />
        <span>المسافة: {formatDistanceKm(scoreDetails.distanceKm)}</span>
      </span>
      {scoreDetails.warehouseFallback && (
        <span
          className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
          data-testid="score-warehouse-fallback-badge"
        >
          <Building2 className="size-3" aria-hidden="true" />
          <span>مرجع المخزن (بديل)</span>
        </span>
      )}
    </div>
  );
}
