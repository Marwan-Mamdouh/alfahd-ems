"use client";

import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Loader2,
  Star,
  Upload,
  UserCheck,
  X,
  XCircle,
} from "lucide-react";
import { TicketStatus, UserStatus } from "@alfahd/types";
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
  ActionState,
  AssignTicketDto,
  AssignableTechnicianOption,
  CancelTicketDto,
  SubmitTicketRatingDto,
  TicketRow,
} from "@/phase3-proposal/contracts";

function DialogFeedbackBanner({
  action,
  localError,
  testId,
}: {
  action?: ActionState;
  localError: string | null;
  testId: string;
}) {
  const conflictMessage = action?.conflict?.trim() || null;
  const message = conflictMessage || action?.error?.trim() || localError;
  if (!message) return null;

  const isConflict = Boolean(conflictMessage);

  return (
    <div
      role="alert"
      data-variant={isConflict ? "conflict" : "error"}
      className={
        isConflict
          ? "flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
          : "flex items-start gap-2 rounded-xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive"
      }
      data-testid={testId}
    >
      {isConflict ? (
        <AlertTriangle
          className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
          aria-hidden="true"
        />
      ) : (
        <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      )}
      <span>
        {isConflict && <strong>تعارض في البيانات: </strong>}
        {message}
      </span>
    </div>
  );
}

// ─── Assign Technician Dialog ─────────────────────────────────────────────────

export interface TicketAssignDialogProps {
  isOpen: boolean;
  ticket: TicketRow | null;
  technicians: readonly AssignableTechnicianOption[];
  action?: ActionState;
  onClose: () => void;
  onConfirm: (input: AssignTicketDto) => Promise<void>;
}

export function TicketAssignDialog(props: TicketAssignDialogProps) {
  if (!props.isOpen || !props.ticket) return null;
  return <TicketAssignDialogBody key={props.ticket.id} {...props} ticket={props.ticket} />;
}

function TicketAssignDialogBody({
  isOpen,
  ticket,
  technicians,
  action,
  onClose,
  onConfirm,
}: Omit<TicketAssignDialogProps, "ticket"> & { ticket: TicketRow }) {
  const eligibleTechnicians = technicians.filter((t) => t.status === UserStatus.ACTIVE);
  const [technicianId, setTechnicianId] = useState<string>(ticket.assignedTechnician?.id ?? "");
  const [reason, setReason] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [localPending, setLocalPending] = useState(false);

  const busy = Boolean(action?.pending) || localPending;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    if (!technicianId || !eligibleTechnicians.some((t) => t.id === technicianId)) {
      setValidationError("يرجى اختيار فني نشط متاح للتعيين (يُستثنى الفنيون في إجازة).");
      return;
    }

    try {
      setLocalPending(true);
      setValidationError(null);
      await onConfirm({
        technicianId,
        reason: reason.trim() || undefined,
      });
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : "تعذر تعيين الفني.");
    } finally {
      setLocalPending(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent dir="rtl" className="max-w-md rounded-2xl" data-testid="ticket-assign-dialog">
        <DialogHeader className="text-start sm:text-start">
          <DialogTitle>تعيين فني للتذكرة</DialogTitle>
          <DialogDescription>
            التذكرة{" "}
            <span dir="ltr" className="font-mono font-semibold text-foreground">
              {ticket.ticketNumber}
            </span>{" "}
            — يُعرض الفنيون بحالة نشط فقط.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <DialogFeedbackBanner
            action={action}
            localError={validationError}
            testId="ticket-assign-error"
          />

          <div className="space-y-1.5">
            <Label htmlFor="assign-ticket-tech">الفني *</Label>
            <select
              id="assign-ticket-tech"
              value={technicianId}
              disabled={busy}
              onChange={(e) => {
                setTechnicianId(e.target.value);
                setValidationError(null);
              }}
              className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm outline-none focus:border-teal-500"
              data-testid="ticket-assign-select"
            >
              <option value="">
                {eligibleTechnicians.length === 0 ? "لا يوجد فنيون نشطون" : "اختر الفني..."}
              </option>
              {eligibleTechnicians.map((tech) => (
                <option key={tech.id} value={tech.id}>
                  {tech.name}
                  {tech.assignedWarehouseName ? ` (${tech.assignedWarehouseName})` : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="assign-ticket-reason">سبب أو ملاحظات التعيين (اختياري)</Label>
            <textarea
              id="assign-ticket-reason"
              rows={2}
              disabled={busy}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-xl border border-input bg-background p-3 text-sm outline-none focus:border-teal-500"
              placeholder="سبب التعيين أو إعادة التعيين..."
              data-testid="ticket-assign-reason-input"
            />
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              <X className="me-1.5 size-4" aria-hidden="true" />
              إلغاء
            </Button>
            <Button
              type="submit"
              disabled={busy || eligibleTechnicians.length === 0}
              className="bg-teal-600 text-white hover:bg-teal-700"
              data-testid="ticket-assign-submit-btn"
            >
              {busy ? (
                <Loader2 className="me-1.5 size-4 animate-spin" aria-hidden="true" />
              ) : (
                <UserCheck className="me-1.5 size-4" aria-hidden="true" />
              )}
              {busy ? "جارٍ التعيين..." : "تأكيد التعيين"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Cancel Ticket Dialog ─────────────────────────────────────────────────────

export interface TicketCancelDialogProps {
  isOpen: boolean;
  ticket: TicketRow | null;
  action?: ActionState;
  onClose: () => void;
  onConfirm: (input: CancelTicketDto) => Promise<void>;
}

export function TicketCancelDialog(props: TicketCancelDialogProps) {
  if (!props.isOpen || !props.ticket) return null;
  return <TicketCancelDialogBody key={props.ticket.id} {...props} ticket={props.ticket} />;
}

function TicketCancelDialogBody({
  isOpen,
  ticket,
  action,
  onClose,
  onConfirm,
}: Omit<TicketCancelDialogProps, "ticket"> & { ticket: TicketRow }) {
  const [reason, setReason] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [localPending, setLocalPending] = useState(false);

  const busy = Boolean(action?.pending) || localPending;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const trimmed = reason.trim();
    if (!trimmed) {
      setValidationError("سبب الإلغاء إلزامي ولا يمكن أن يكون فارغاً.");
      return;
    }

    try {
      setLocalPending(true);
      setValidationError(null);
      await onConfirm({ reason: trimmed });
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : "تعذر إلغاء التذكرة.");
    } finally {
      setLocalPending(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent dir="rtl" className="max-w-md rounded-2xl" data-testid="ticket-cancel-dialog">
        <DialogHeader className="text-start sm:text-start">
          <DialogTitle>إلغاء التذكرة</DialogTitle>
          <DialogDescription>
            سيتم تسجيل سبب الإلغاء في سجل الحالات للتذكرة{" "}
            <span dir="ltr" className="font-mono font-semibold text-foreground">
              {ticket.ticketNumber}
            </span>
            .
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <DialogFeedbackBanner
            action={action}
            localError={validationError}
            testId="ticket-cancel-error"
          />

          {ticket.assignedIp && (
            <div
              className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200"
              data-testid="ticket-cancel-ip-warning"
            >
              تنبيه: إلغاء هذه التذكرة يحرر عنوان IP المحجوز ({ticket.assignedIp.address}) فقط
              ويعيده إلى حالة متاح.
              {ticket.assignedRouter
                ? ` يبقى جهاز الراوتر (${ticket.assignedRouter.serialNumber}) في عهدة الفني.`
                : " الأجهزة تبقى في عهدة الفني."}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="cancel-ticket-reason">سبب الإلغاء *</Label>
            <textarea
              id="cancel-ticket-reason"
              rows={3}
              disabled={busy}
              value={reason}
              aria-invalid={Boolean(validationError)}
              onChange={(e) => {
                setReason(e.target.value);
                setValidationError(null);
              }}
              placeholder="مثال: طلب العميل إلغاء التركيب أو تعذر الوصول..."
              className="w-full rounded-xl border border-input bg-background p-3 text-sm outline-none focus:border-teal-500"
              data-testid="ticket-cancel-reason-input"
            />
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              تراجع
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={busy}
              data-testid="ticket-cancel-submit-btn"
            >
              {busy ? (
                <Loader2 className="me-1.5 size-4 animate-spin" aria-hidden="true" />
              ) : (
                <XCircle className="me-1.5 size-4" aria-hidden="true" />
              )}
              {busy ? "جارٍ الإلغاء..." : "تأكيد إلغاء التذكرة"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── CS Satisfaction Rating Dialog ────────────────────────────────────────────

export interface TicketRatingDialogProps {
  isOpen: boolean;
  ticket: TicketRow | null;
  action?: ActionState;
  onClose: () => void;
  onConfirm: (input: SubmitTicketRatingDto) => Promise<void>;
}

export function TicketRatingDialog(props: TicketRatingDialogProps) {
  if (!props.isOpen || !props.ticket) return null;
  return <TicketRatingDialogBody key={props.ticket.id} {...props} ticket={props.ticket} />;
}

function TicketRatingDialogBody({
  isOpen,
  ticket,
  action,
  onClose,
  onConfirm,
}: Omit<TicketRatingDialogProps, "ticket"> & { ticket: TicketRow }) {
  const [rating, setRating] = useState<number>(ticket.customerRating ?? 0);
  const [feedback, setFeedback] = useState(ticket.ratingFeedback ?? "");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [localPending, setLocalPending] = useState(false);

  const busy = Boolean(action?.pending) || localPending;
  const isEligible = ticket.status === TicketStatus.COMPLETED;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    if (!isEligible) {
      setValidationError("لا يمكن تقييم تذكرة غير مكتملة.");
      return;
    }
    if (rating < 1 || rating > 5) {
      setValidationError("يرجى اختيار تقييم من 1 إلى 5 نجوم.");
      return;
    }

    try {
      setLocalPending(true);
      setValidationError(null);
      await onConfirm({
        rating,
        feedback: feedback.trim() || undefined,
      });
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : "تعذر حفظ التقييم.");
    } finally {
      setLocalPending(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent dir="rtl" className="max-w-md rounded-2xl" data-testid="ticket-rating-dialog">
        <DialogHeader className="text-start sm:text-start">
          <DialogTitle>تقييم رضا العميل</DialogTitle>
          <DialogDescription>
            تسجيل تقييم خدمة العملاء (1–5 نجوم) بعد إغلاق التذكرة{" "}
            <span dir="ltr" className="font-mono font-semibold text-foreground">
              {ticket.ticketNumber}
            </span>
            .
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <DialogFeedbackBanner
            action={action}
            localError={validationError}
            testId="ticket-rating-error"
          />

          <div className="space-y-2">
            <Label>التقييم *</Label>
            <div
              role="radiogroup"
              aria-label="تقييم رضا العميل من 1 إلى 5"
              className="flex items-center gap-2"
            >
              {[1, 2, 3, 4, 5].map((value) => {
                const selected = rating >= value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={rating === value}
                    aria-label={`${value} نجوم`}
                    disabled={busy}
                    onClick={() => {
                      setRating(value);
                      setValidationError(null);
                    }}
                    className={`flex size-10 items-center justify-center rounded-xl border transition-colors ${
                      selected
                        ? "border-amber-400 bg-amber-50 text-amber-500 dark:bg-amber-950/40"
                        : "border-border bg-background text-muted-foreground hover:bg-muted"
                    }`}
                    data-testid={`ticket-rating-star-${value}`}
                  >
                    <Star
                      className={`size-5 ${selected ? "fill-amber-400" : ""}`}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
              <span className="ms-2 text-xs font-medium text-muted-foreground">
                {rating > 0 ? `${rating} / 5` : "اختر التقييم"}
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="rating-feedback-input">ملاحظات العميل (اختياري)</Label>
            <textarea
              id="rating-feedback-input"
              rows={3}
              disabled={busy}
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="انطباع العميل عن سرعة الاستجابة وجودة التركيب..."
              className="w-full rounded-xl border border-input bg-background p-3 text-sm outline-none focus:border-teal-500"
              data-testid="ticket-rating-feedback-input"
            />
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              إلغاء
            </Button>
            <Button
              type="submit"
              disabled={busy || !isEligible}
              className="bg-teal-600 text-white hover:bg-teal-700"
              data-testid="ticket-rating-submit-btn"
            >
              {busy && <Loader2 className="me-1.5 size-4 animate-spin" aria-hidden="true" />}
              {busy ? "جارٍ الحفظ..." : "حفظ التقييم"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Photo Proof Upload Dialog ────────────────────────────────────────────────

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_PHOTO_TYPES = new Set(["image/jpeg", "image/png"]);

export function validateCompletionPhotoFile(file: File): string | null {
  if (!ALLOWED_PHOTO_TYPES.has(file.type)) {
    return "يُسمح فقط برفع صور بصيغة JPEG أو PNG.";
  }
  if (file.size > MAX_PHOTO_BYTES) {
    return "حجم الصورة يتجاوز الحد الأقصى المسموح به (5 ميجابايت).";
  }
  return null;
}

export interface TicketPhotoUploadDialogProps {
  isOpen: boolean;
  ticket: TicketRow | null;
  action?: ActionState;
  onClose: () => void;
  onUpload: (file: File) => Promise<void>;
}

export function TicketPhotoUploadDialog(props: TicketPhotoUploadDialogProps) {
  if (!props.isOpen || !props.ticket) return null;
  return <TicketPhotoUploadDialogBody key={props.ticket.id} {...props} ticket={props.ticket} />;
}

function TicketPhotoUploadDialogBody({
  isOpen,
  ticket,
  action,
  onClose,
  onUpload,
}: Omit<TicketPhotoUploadDialogProps, "ticket"> & { ticket: TicketRow }) {
  const [file, setFile] = useState<File | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [localPending, setLocalPending] = useState(false);

  const busy = Boolean(action?.pending) || localPending;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    if (!file) {
      setValidationError("يرجى اختيار ملف صورة أولاً.");
      return;
    }
    const err = validateCompletionPhotoFile(file);
    if (err) {
      setValidationError(err);
      return;
    }

    try {
      setLocalPending(true);
      setValidationError(null);
      await onUpload(file);
    } catch (uploadErr) {
      setValidationError(uploadErr instanceof Error ? uploadErr.message : "تعذر رفع الصورة.");
    } finally {
      setLocalPending(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent dir="rtl" className="max-w-md rounded-2xl" data-testid="ticket-photo-dialog">
        <DialogHeader className="text-start sm:text-start">
          <DialogTitle>رفع صورة إثبات التنفيذ</DialogTitle>
          <DialogDescription>
            صيغ JPEG / PNG بحد أقصى 5 ميجابايت للتذكرة{" "}
            <span dir="ltr" className="font-mono font-semibold text-foreground">
              {ticket.ticketNumber}
            </span>
            .
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <DialogFeedbackBanner
            action={action}
            localError={validationError}
            testId="ticket-photo-error"
          />

          <div className="space-y-1.5">
            <Label htmlFor="ticket-photo-file">ملف الصورة *</Label>
            <input
              id="ticket-photo-file"
              type="file"
              accept="image/jpeg,image/png"
              disabled={busy}
              onChange={(e) => {
                const chosen = e.target.files?.[0] ?? null;
                setFile(chosen);
                setValidationError(chosen ? validateCompletionPhotoFile(chosen) : null);
              }}
              className="block w-full rounded-xl border border-input bg-background p-2.5 text-xs file:me-3 file:rounded-lg file:border-0 file:bg-teal-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-teal-700"
              data-testid="ticket-photo-input"
            />
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              إلغاء
            </Button>
            <Button
              type="submit"
              disabled={busy}
              className="bg-teal-600 text-white hover:bg-teal-700"
              data-testid="ticket-photo-submit-btn"
            >
              {busy ? (
                <Loader2 className="me-1.5 size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="me-1.5 size-4" aria-hidden="true" />
              )}
              {busy ? "جارٍ الرفع..." : "رفع الصورة"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
