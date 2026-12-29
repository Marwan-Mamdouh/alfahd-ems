"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AlertCircle, Loader2, UserCheck, X } from "lucide-react";
import { UserStatus } from "@alfahd/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import type {
  AssignmentSuggestionItem,
  OverrideSuggestionInput,
  TechnicianOperationRow,
} from "@/phase3-proposal/contracts";

export interface SuggestionOverrideDialogProps {
  isOpen: boolean;
  suggestion: AssignmentSuggestionItem | null;
  technicians: readonly TechnicianOperationRow[];
  isSubmitting?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onSubmit: (input: OverrideSuggestionInput) => Promise<void>;
}

function SuggestionOverrideDialogBody({
  suggestion,
  technicians,
  isSubmitting = false,
  errorMessage = null,
  onClose,
  onBusyChange,
  onSubmit,
}: Omit<SuggestionOverrideDialogProps, "isOpen" | "suggestion"> & {
  suggestion: AssignmentSuggestionItem;
  onBusyChange: (busy: boolean) => void;
}) {
  const activeTechnicians = technicians.filter((t) => t.status === UserStatus.ACTIVE);
  const [technicianId, setTechnicianId] = useState<string>("");
  const [overrideReason, setOverrideReason] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localPending, setLocalPending] = useState(false);
  const submittingRef = useRef(false);

  const busy = isSubmitting || localPending;
  const activeError = validationError ?? localError ?? errorMessage;

  useEffect(() => {
    onBusyChange(busy);
    return () => onBusyChange(false);
  }, [busy, onBusyChange]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy || submittingRef.current) return;

    if (!technicianId || !activeTechnicians.some((t) => t.id === technicianId)) {
      setValidationError("يرجى اختيار فني نشط متاح لتجاوز المقترح.");
      return;
    }

    if (technicianId === suggestion.suggestedTechnicianId) {
      setValidationError(
        "لا يمكن تجاوز المقترح بنفس الفني المقترح حالياً؛ يرجى اختيار فني آخر أو استخدام زر «تأكيد»."
      );
      return;
    }

    const trimmedReason = overrideReason.trim();
    if (!trimmedReason) {
      setValidationError("سبب التجاوز إلزامي ولا يمكن تركه فارغاً أو مسافات فقط.");
      return;
    }

    try {
      submittingRef.current = true;
      setLocalPending(true);
      setValidationError(null);
      setLocalError(null);
      await onSubmit({
        suggestionId: suggestion.id,
        overrideTechnicianId: technicianId,
        overrideReason: trimmedReason,
      });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "تعذر تنفيذ تجاوز المقترح.");
    } finally {
      submittingRef.current = false;
      setLocalPending(false);
    }
  };

  const ticketLabel =
    suggestion.ticketNumber ?? suggestion.ticket?.ticketNumber ?? suggestion.ticketId;

  return (
    <DialogContent
      dir="rtl"
      className="max-w-md rounded-2xl"
      data-testid="suggestion-override-dialog"
    >
      <DialogHeader className="text-start sm:text-start">
        <DialogTitle>تعديل وتجاوز مقترح التعيين</DialogTitle>
        <DialogDescription>
          اختيار فني بديل للتذكرة{" "}
          <span dir="ltr" className="font-mono font-semibold text-foreground">
            {ticketLabel}
          </span>{" "}
          مع توثيق سبب التجاوز الإلزامي (ADR 0001).
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {activeError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive"
            data-testid="suggestion-override-error"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{activeError}</span>
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="override-technician-select">الفني البديل *</Label>
          <select
            id="override-technician-select"
            value={technicianId}
            disabled={busy}
            onChange={(e) => {
              setTechnicianId(e.target.value);
              setValidationError(null);
              setLocalError(null);
            }}
            className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm outline-none focus:border-teal-500"
            data-testid="suggestion-override-tech-select"
          >
            <option value="">
              {activeTechnicians.length === 0 ? "لا يوجد فنيون نشطون" : "اختر الفني..."}
            </option>
            {activeTechnicians.map((tech) => (
              <option key={tech.id} value={tech.id}>
                {tech.name}
                {tech.assignedWarehouseName ? ` (${tech.assignedWarehouseName})` : ""}
                {tech.id === suggestion.suggestedTechnicianId ? " — المقترح حالياً" : ""}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-muted-foreground">
            لاختيار نفس الفني المقترح حالياً، استخدم زر «تأكيد» بدلاً من التجاوز.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="override-reason-input">سبب التجاوز *</Label>
          <textarea
            id="override-reason-input"
            rows={3}
            disabled={busy}
            value={overrideReason}
            aria-invalid={Boolean(validationError)}
            onChange={(e) => {
              setOverrideReason(e.target.value);
              setValidationError(null);
              setLocalError(null);
            }}
            placeholder="مثال: الفني الأقرب مشغول بحالة طارئة أو العميل طلب فني محدد..."
            className="w-full rounded-xl border border-input bg-background p-3 text-sm outline-none focus:border-teal-500 disabled:opacity-60"
            data-testid="suggestion-override-reason-input"
          />
        </div>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            <X className="me-1.5 size-4" aria-hidden="true" />
            إلغاء
          </Button>
          <Button
            type="submit"
            disabled={busy || activeTechnicians.length === 0}
            className="bg-teal-600 text-white hover:bg-teal-700"
            data-testid="suggestion-override-submit-btn"
          >
            {busy ? (
              <Loader2 className="me-1.5 size-4 animate-spin" aria-hidden="true" />
            ) : (
              <UserCheck className="me-1.5 size-4" aria-hidden="true" />
            )}
            {busy ? "جارٍ الاعتماد..." : "تأكيد التجاوز"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

export function SuggestionOverrideDialog({
  isOpen,
  suggestion,
  ...rest
}: SuggestionOverrideDialogProps) {
  const bodyBusyRef = useRef(false);
  const handleBusyChange = useCallback((nextBusy: boolean) => {
    bodyBusyRef.current = nextBusy;
  }, []);

  if (!isOpen || !suggestion) return null;

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open, eventDetails) => {
        if (!open) {
          if (rest.isSubmitting || bodyBusyRef.current) {
            eventDetails?.cancel();
            return;
          }
          rest.onClose();
        }
      }}
    >
      <SuggestionOverrideDialogBody
        key={`${suggestion.id}-${suggestion.suggestedTechnicianId}`}
        suggestion={suggestion}
        onBusyChange={handleBusyChange}
        {...rest}
      />
    </Dialog>
  );
}
