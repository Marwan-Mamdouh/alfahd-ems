"use client";

import { useRef, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Clock, Loader2, Save, ShieldAlert } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type {
  ActionState,
  DispatchSettingsCapabilities,
  MorningBatchSettings,
  Remote,
  UpdateMorningBatchSettingsInput,
} from "@/phase3-proposal/contracts";

export const DISPATCH_TIMEZONE = "Africa/Cairo";
export const CRON_TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const WEEKDAY_OPTIONS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 0, label: "الأحد" },
  { value: 1, label: "الإثنين" },
  { value: 2, label: "الثلاثاء" },
  { value: 3, label: "الأربعاء" },
  { value: 4, label: "الخميس" },
  { value: 5, label: "الجمعة" },
  { value: 6, label: "السبت" },
];

export const MIN_DAILY_CAP = 1;
export const MAX_DAILY_CAP = 100;
export const MIN_LOAD_PENALTY_KM = 0;
export const MAX_LOAD_PENALTY_KM = 100;

export function validateMorningBatchSettingsForm(values: {
  enabled: boolean;
  cronTime: string;
  weekdays: readonly number[];
  dailyCapText: string;
  loadPenaltyKmText: string;
  reason: string;
}): Partial<Record<"cronTime" | "weekdays" | "dailyCap" | "loadPenaltyKm" | "reason", string>> {
  const errors: Partial<
    Record<"cronTime" | "weekdays" | "dailyCap" | "loadPenaltyKm" | "reason", string>
  > = {};

  if (!CRON_TIME_PATTERN.test(values.cronTime.trim())) {
    errors.cronTime = "صيغة الوقت يجب أن تكون HH:mm بنظام 24 ساعة (مثل 08:00).";
  }

  const validWeekdays = values.weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  if (values.enabled && validWeekdays.length === 0) {
    errors.weekdays = "يجب اختيار يوم عمل واحد على الأقل عند تفعيل الجدولة.";
  }

  const cap = Number(values.dailyCapText);
  if (
    !values.dailyCapText.trim() ||
    !Number.isInteger(cap) ||
    cap < MIN_DAILY_CAP ||
    cap > MAX_DAILY_CAP
  ) {
    errors.dailyCap = `الحد اليومي للتذاكر يجب أن يكون عدداً صحيحاً بين ${MIN_DAILY_CAP} و ${MAX_DAILY_CAP}.`;
  }

  const penalty = Number(values.loadPenaltyKmText);
  if (
    !values.loadPenaltyKmText.trim() ||
    !Number.isFinite(penalty) ||
    penalty < MIN_LOAD_PENALTY_KM ||
    penalty > MAX_LOAD_PENALTY_KM
  ) {
    errors.loadPenaltyKm = `معامل الحمل (كم) يجب أن يكون رقماً بين ${MIN_LOAD_PENALTY_KM} و ${MAX_LOAD_PENALTY_KM}.`;
  }

  if (!values.reason.trim()) {
    errors.reason = "سبب تعديل الإعدادات إلزامي لتوثيق سجل التدقيق.";
  }

  return errors;
}

export interface MorningBatchSettingsPanelProps {
  data: Remote<MorningBatchSettings>;
  capabilities?: Partial<DispatchSettingsCapabilities>;
  saveAction?: ActionState;
  saveSuccessMessage?: string | null;
  onSave?: (input: UpdateMorningBatchSettingsInput) => Promise<void>;
}

function MorningBatchSettingsForm({
  initialSettings,
  canEdit,
  saveAction,
  saveSuccessMessage,
  onSave,
}: {
  initialSettings: MorningBatchSettings;
  canEdit: boolean;
  saveAction?: ActionState;
  saveSuccessMessage?: string | null;
  onSave?: (input: UpdateMorningBatchSettingsInput) => Promise<void>;
}) {
  const [enabled, setEnabled] = useState(initialSettings.enabled);
  const [cronTime, setCronTime] = useState(initialSettings.cronTime);
  const [weekdays, setWeekdays] = useState<number[]>(() =>
    Array.from(new Set(initialSettings.weekdays)).sort((a, b) => a - b)
  );
  const [dailyCapText, setDailyCapText] = useState(String(initialSettings.dailyCap));
  const [loadPenaltyKmText, setLoadPenaltyKmText] = useState(String(initialSettings.loadPenaltyKm));
  const [reason, setReason] = useState("");
  const [fieldErrors, setFieldErrors] = useState<
    ReturnType<typeof validateMorningBatchSettingsForm>
  >({});
  const [localPending, setLocalPending] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const busy = Boolean(saveAction?.pending) || localPending;
  const activeError = localError ?? saveAction?.conflict ?? saveAction?.error;

  const toggleWeekday = (day: number) => {
    if (!canEdit || busy) return;
    setWeekdays((prev) => {
      const next = prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day];
      return next.sort((a, b) => a - b);
    });
    setFieldErrors((prev) => ({ ...prev, weekdays: undefined }));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!canEdit || !onSave || busy || submittingRef.current) return;

    const errors = validateMorningBatchSettingsForm({
      enabled,
      cronTime,
      weekdays,
      dailyCapText,
      loadPenaltyKmText,
      reason,
    });
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    try {
      submittingRef.current = true;
      setLocalPending(true);
      setLocalError(null);
      setFieldErrors({});
      await onSave({
        enabled,
        cronTime: cronTime.trim(),
        weekdays: [...weekdays].sort((a, b) => a - b),
        dailyCap: Number(dailyCapText),
        loadPenaltyKm: Number(loadPenaltyKmText),
        reason: reason.trim(),
      });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "تعذر حفظ إعدادات التوزيع الصباحي.");
    } finally {
      submittingRef.current = false;
      setLocalPending(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="rounded-2xl border border-border bg-card p-6 shadow-xs space-y-5"
      data-testid="dispatch-settings-form"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-foreground">إعدادات جدولة التوزيع الصباحي</h2>
          <p className="text-xs text-muted-foreground">
            المنطقة الزمنية المعتمدة للتشغيل:{" "}
            <span
              dir="ltr"
              className="rounded bg-muted px-1.5 py-0.5 font-mono font-semibold text-foreground"
              data-testid="dispatch-settings-timezone"
            >
              {DISPATCH_TIMEZONE}
            </span>
          </p>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-foreground">
          <input
            type="checkbox"
            checked={enabled}
            disabled={!canEdit || busy}
            onChange={(e) => setEnabled(e.target.checked)}
            className="size-4 accent-teal-600"
            data-testid="dispatch-settings-enabled"
          />
          <span>تفعيل التشغيل المجدول التلقائي</span>
        </label>
      </div>

      {activeError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive"
          data-testid="dispatch-settings-error"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{activeError}</span>
        </div>
      )}

      {saveSuccessMessage && !activeError && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
          data-testid="dispatch-settings-success"
        >
          <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <span>{saveSuccessMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="dispatch-cron-time">وقت التشغيل (HH:mm) *</Label>
          <div className="relative">
            <Clock
              className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="dispatch-cron-time"
              type="text"
              dir="ltr"
              value={cronTime}
              disabled={!canEdit || busy}
              aria-invalid={Boolean(fieldErrors.cronTime)}
              onChange={(e) => {
                setCronTime(e.target.value);
                setFieldErrors((prev) => ({ ...prev, cronTime: undefined }));
              }}
              placeholder="08:00"
              className="h-10 rounded-xl pe-4 ps-10 font-mono text-sm"
              data-testid="dispatch-settings-cron-time"
            />
          </div>
          {fieldErrors.cronTime && (
            <p className="text-xs text-destructive" data-testid="dispatch-settings-cron-error">
              {fieldErrors.cronTime}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="dispatch-daily-cap">الحد اليومي للفني (dailyCap) *</Label>
          <Input
            id="dispatch-daily-cap"
            type="number"
            min={MIN_DAILY_CAP}
            max={MAX_DAILY_CAP}
            step={1}
            dir="ltr"
            value={dailyCapText}
            disabled={!canEdit || busy}
            aria-invalid={Boolean(fieldErrors.dailyCap)}
            onChange={(e) => {
              setDailyCapText(e.target.value);
              setFieldErrors((prev) => ({ ...prev, dailyCap: undefined }));
            }}
            className="h-10 rounded-xl font-mono text-sm"
            data-testid="dispatch-settings-daily-cap"
          />
          {fieldErrors.dailyCap && (
            <p className="text-xs text-destructive" data-testid="dispatch-settings-cap-error">
              {fieldErrors.dailyCap}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="dispatch-load-penalty">معامل الحمل / كم (loadPenaltyKm) *</Label>
          <Input
            id="dispatch-load-penalty"
            type="number"
            min={MIN_LOAD_PENALTY_KM}
            max={MAX_LOAD_PENALTY_KM}
            step={0.5}
            dir="ltr"
            value={loadPenaltyKmText}
            disabled={!canEdit || busy}
            aria-invalid={Boolean(fieldErrors.loadPenaltyKm)}
            onChange={(e) => {
              setLoadPenaltyKmText(e.target.value);
              setFieldErrors((prev) => ({ ...prev, loadPenaltyKm: undefined }));
            }}
            className="h-10 rounded-xl font-mono text-sm"
            data-testid="dispatch-settings-load-penalty"
          />
          {fieldErrors.loadPenaltyKm && (
            <p className="text-xs text-destructive" data-testid="dispatch-settings-penalty-error">
              {fieldErrors.loadPenaltyKm}
            </p>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <Label>أيام العمل النشطة *</Label>
        <div className="flex flex-wrap gap-2" role="group" aria-label="أيام العمل النشطة">
          {WEEKDAY_OPTIONS.map((day) => {
            const active = weekdays.includes(day.value);
            return (
              <button
                key={day.value}
                type="button"
                aria-pressed={active}
                disabled={!canEdit || busy}
                onClick={() => toggleWeekday(day.value)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "border-teal-600 bg-teal-600 text-white"
                    : "border-input bg-background text-foreground hover:bg-muted"
                } disabled:opacity-60`}
                data-testid={`dispatch-weekday-${day.value}`}
              >
                {day.label}
              </button>
            );
          })}
        </div>
        {fieldErrors.weekdays && (
          <p className="text-xs text-destructive" data-testid="dispatch-settings-weekdays-error">
            {fieldErrors.weekdays}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="dispatch-settings-reason">سبب التعديل (سجل التدقيق) *</Label>
        <textarea
          id="dispatch-settings-reason"
          rows={2}
          disabled={!canEdit || busy}
          value={reason}
          aria-invalid={Boolean(fieldErrors.reason)}
          onChange={(e) => {
            setReason(e.target.value);
            setFieldErrors((prev) => ({ ...prev, reason: undefined }));
          }}
          placeholder="مثال: تعديل وقت الدفعة الصباحية ليتوافق مع بداية وردية الشتاء..."
          className="w-full rounded-xl border border-input bg-background p-3 text-sm outline-none focus:border-teal-500 disabled:opacity-60"
          data-testid="dispatch-settings-reason"
        />
        {fieldErrors.reason && (
          <p className="text-xs text-destructive" data-testid="dispatch-settings-reason-error">
            {fieldErrors.reason}
          </p>
        )}
      </div>

      <div className="flex items-center justify-end border-t pt-4">
        <Button
          type="submit"
          disabled={!canEdit || busy}
          className="bg-teal-600 text-white hover:bg-teal-700"
          data-testid="dispatch-settings-submit-btn"
        >
          {busy ? (
            <Loader2 className="me-1.5 size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="me-1.5 size-4" aria-hidden="true" />
          )}
          {busy ? "جارٍ الحفظ..." : "حفظ إعدادات الجدولة"}
        </Button>
      </div>
    </form>
  );
}

export function MorningBatchSettingsPanel({
  data,
  capabilities,
  saveAction,
  saveSuccessMessage = null,
  onSave,
}: MorningBatchSettingsPanelProps) {
  // Fail-closed: only explicitly authorized ADMIN viewers may access settings
  if (capabilities?.view !== true) {
    return (
      <div
        role="alert"
        dir="rtl"
        className="flex items-start gap-2.5 rounded-2xl border border-destructive/25 bg-destructive/10 p-4 text-xs text-destructive"
        data-testid="dispatch-settings-forbidden"
      >
        <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-bold">غير مصرح بالوصول إلى إعدادات جدولة التوزيع الصباحي</p>
          <p className="mt-0.5">تعديل وعرض إعدادات الجدولة متاح حصرياً لدور مدير النظام (ADMIN).</p>
        </div>
      </div>
    );
  }

  if (data.kind === "loading") {
    return <LoadingState label="جارٍ تحميل إعدادات التوزيع الصباحي..." />;
  }
  if (data.kind === "error") {
    return <ErrorState message={data.message} onRetry={data.retry} />;
  }
  if (data.kind === "empty") {
    return (
      <EmptyState
        title="لا توجد إعدادات محفوظة"
        description="تعذر العثور على إعدادات التوزيع الصباحي في النظام."
      />
    );
  }

  const canEdit = capabilities?.edit === true && Boolean(onSave);
  const settingsKey = `${data.value.enabled}-${data.value.cronTime}-${data.value.dailyCap}-${data.value.loadPenaltyKm}-${data.value.weekdays.join(",")}`;

  return (
    <div dir="rtl" data-testid="dispatch-settings-panel">
      <MorningBatchSettingsForm
        key={settingsKey}
        initialSettings={data.value}
        canEdit={canEdit}
        saveAction={saveAction}
        saveSuccessMessage={saveSuccessMessage}
        onSave={onSave}
      />
    </div>
  );
}
