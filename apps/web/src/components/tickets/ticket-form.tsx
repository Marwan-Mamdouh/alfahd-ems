"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, Loader2, Save, X } from "lucide-react";
import { CustomerStatus, TicketPriority, TicketType } from "@alfahd/types";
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
import type { CreateTicketFormValues, CustomerStubRow } from "@/phase3-proposal/contracts";
import { ticketPriorityLabel, ticketTypeLabel } from "./ticket-badges";

export interface TicketFormProps {
  isOpen: boolean;
  customers: readonly CustomerStubRow[];
  mode?: "create" | "edit";
  initialValues?: Partial<CreateTicketFormValues>;
  isSubmitting?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onSubmit: (values: CreateTicketFormValues) => Promise<void>;
}

const SELECT_CLASS =
  "h-10 w-full rounded-xl border border-input bg-background px-3 text-sm text-foreground outline-none transition-colors focus:border-teal-500 focus:ring-2 focus:ring-teal-500/15 disabled:opacity-60";

const TICKET_TYPE_VALUES: readonly TicketType[] = [
  TicketType.INSTALLATION,
  TicketType.TECHNICAL_ISSUE,
  TicketType.COMPLAINT,
  TicketType.MAINTENANCE,
];

const TICKET_PRIORITY_VALUES: readonly TicketPriority[] = [
  TicketPriority.LOW,
  TicketPriority.MEDIUM,
  TicketPriority.HIGH,
  TicketPriority.URGENT,
];

export const DEFAULT_PRIORITY_BY_TICKET_TYPE: Record<TicketType, TicketPriority> = {
  [TicketType.INSTALLATION]: TicketPriority.MEDIUM,
  [TicketType.TECHNICAL_ISSUE]: TicketPriority.HIGH,
  [TicketType.COMPLAINT]: TicketPriority.MEDIUM,
  [TicketType.MAINTENANCE]: TicketPriority.HIGH,
};

export function getDefaultTicketPriority(type: TicketType): TicketPriority {
  return DEFAULT_PRIORITY_BY_TICKET_TYPE[type];
}

export function validateCreateTicketForm(
  values: CreateTicketFormValues
): Partial<Record<keyof CreateTicketFormValues, string>> {
  const errors: Partial<Record<keyof CreateTicketFormValues, string>> = {};

  if (!values.customerId.trim()) {
    errors.customerId = "يرجى اختيار العميل المستفيد من التذكرة.";
  }

  const trimmedDescription = values.description.trim();
  if (!trimmedDescription) {
    errors.description = "وصف التذكرة مطلوب.";
  } else if (trimmedDescription.length < 10) {
    errors.description = "يرجى كتابة وصف واضح لا يقل عن 10 أحرف.";
  } else if (trimmedDescription.length > 2000) {
    errors.description = "الوصف طويل جداً (الحد الأقصى 2000 حرف).";
  }

  return errors;
}

export function TicketForm({
  isOpen,
  customers,
  mode = "create",
  initialValues,
  isSubmitting = false,
  errorMessage = null,
  onClose,
  onSubmit,
}: TicketFormProps) {
  const activeCustomers = customers.filter((c) => c.status === CustomerStatus.ACTIVE);
  const initialType = initialValues?.type ?? TicketType.INSTALLATION;

  const [values, setValues] = useState<CreateTicketFormValues>({
    customerId: initialValues?.customerId ?? "",
    type: initialType,
    priority: initialValues?.priority ?? getDefaultTicketPriority(initialType),
    description: initialValues?.description ?? "",
  });

  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof CreateTicketFormValues, string>>
  >({});
  const [localSubmitting, setLocalSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  if (!isOpen) return null;

  const busy = isSubmitting || localSubmitting;
  const activeError = errorMessage || localError;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;

    const validationErrors = validateCreateTicketForm(values);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      return;
    }

    try {
      setLocalSubmitting(true);
      setLocalError(null);
      await onSubmit({
        customerId: values.customerId.trim(),
        type: values.type,
        priority: values.priority,
        description: values.description.trim(),
      });
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : "تعذر إنشاء التذكرة. يرجى المحاولة مجدداً."
      );
    } finally {
      setLocalSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent dir="rtl" className="max-w-lg rounded-2xl" data-testid="ticket-form-dialog">
        <DialogHeader className="text-start sm:text-start">
          <DialogTitle>إنشاء تذكرة ميدانية جديدة</DialogTitle>
          <DialogDescription>
            سجّل بيانات التذكرة المبدئية (تبدأ التذكرة بحالة قيد الانتظار PENDING وفق مسار M3a).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {activeError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive"
              data-testid="ticket-form-error"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{activeError}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="ticket-customer-id">العميل *</Label>
            <select
              id="ticket-customer-id"
              value={values.customerId}
              disabled={busy}
              aria-invalid={Boolean(fieldErrors.customerId)}
              onChange={(e) => {
                setValues((prev) => ({ ...prev, customerId: e.target.value }));
                setFieldErrors((prev) => ({ ...prev, customerId: undefined }));
              }}
              className={SELECT_CLASS}
              data-testid="ticket-customer-select"
            >
              <option value="">
                {activeCustomers.length === 0 ? "لا يوجد عملاء نشطون متاحون" : "اختر العميل..."}
              </option>
              {activeCustomers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name} — {customer.phone}
                </option>
              ))}
            </select>
            {fieldErrors.customerId && (
              <p className="text-xs text-destructive" data-testid="ticket-customer-error">
                {fieldErrors.customerId}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ticket-type-select">نوع التذكرة *</Label>
              <select
                id="ticket-type-select"
                value={values.type}
                disabled={busy}
                onChange={(e) => {
                  const nextType = e.target.value as TicketType;
                  setValues((prev) => ({
                    ...prev,
                    type: nextType,
                    priority: mode === "edit" ? prev.priority : getDefaultTicketPriority(nextType),
                  }));
                }}
                className={SELECT_CLASS}
                data-testid="ticket-type-select"
              >
                {TICKET_TYPE_VALUES.map((type) => (
                  <option key={type} value={type}>
                    {ticketTypeLabel(type)}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ticket-priority-select">الأولوية *</Label>
              <select
                id="ticket-priority-select"
                value={values.priority}
                disabled={busy}
                onChange={(e) =>
                  setValues((prev) => ({
                    ...prev,
                    priority: e.target.value as TicketPriority,
                  }))
                }
                className={SELECT_CLASS}
                data-testid="ticket-priority-select"
              >
                {TICKET_PRIORITY_VALUES.map((priority) => (
                  <option key={priority} value={priority}>
                    {ticketPriorityLabel(priority)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ticket-description-input">وصف الطلب / المشكلة *</Label>
            <textarea
              id="ticket-description-input"
              rows={4}
              disabled={busy}
              value={values.description}
              aria-invalid={Boolean(fieldErrors.description)}
              onChange={(e) => {
                setValues((prev) => ({ ...prev, description: e.target.value }));
                setFieldErrors((prev) => ({ ...prev, description: undefined }));
              }}
              placeholder="اكتب تفاصيل الموقع أو العطل أو متطلبات التركيب..."
              className="w-full resize-y rounded-xl border border-input bg-background p-3 text-sm outline-none transition-colors focus:border-teal-500 focus:ring-2 focus:ring-teal-500/15 disabled:opacity-60"
              data-testid="ticket-description-input"
            />
            {fieldErrors.description && (
              <p className="text-xs text-destructive" data-testid="ticket-description-error">
                {fieldErrors.description}
              </p>
            )}
          </div>

          {values.type === TicketType.INSTALLATION && (
            <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3 text-xs text-teal-900 dark:border-teal-900 dark:bg-teal-950/30 dark:text-teal-200">
              ملاحظة تشغيلية (M3a): يتطلب إغلاق تذكرة التركيب رفع صورة إثبات واحدة على الأقل، مع
              تحديث حالة الراوتر وعنوان IP في نفس المعاملة الذرية.
            </div>
          )}

          <DialogFooter className="gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={onClose}
              data-testid="ticket-form-cancel-btn"
            >
              <X className="me-1.5 size-4" aria-hidden="true" />
              إلغاء
            </Button>
            <Button
              type="submit"
              disabled={busy}
              className="bg-teal-600 text-white hover:bg-teal-700"
              data-testid="ticket-form-submit-btn"
            >
              {busy ? (
                <Loader2 className="me-1.5 size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="me-1.5 size-4" aria-hidden="true" />
              )}
              {busy ? "جارٍ الحفظ..." : "إنشاء التذكرة"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
