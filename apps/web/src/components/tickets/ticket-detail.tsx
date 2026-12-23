"use client";

import { useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  MapPin,
  Phone,
  PlayCircle,
  Route,
  Star,
  UserCheck,
  UserPlus,
  X,
  XCircle,
} from "lucide-react";
import { TicketStatus, TicketType } from "@alfahd/types";
import { IntradaySuggestionCard } from "@/components/morning-assignment/intraday-suggestion-card";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { TicketRouteViewer } from "@/components/tracking/ticket-route-viewer";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type {
  AssignmentSuggestionItem,
  MorningAssignmentCapabilities,
  OverrideSuggestionInput,
  Remote,
  TechnicianOperationRow,
  TicketActionsState,
  TicketCapabilities,
  TicketDetailModel,
  TicketPhotoItem,
  TicketRoutePointDto,
} from "@/phase3-proposal/contracts";
import {
  TicketPriorityBadge,
  TicketStatusBadge,
  TicketTypeBadge,
  formatTicketDate,
  isTicketAssignable,
  ticketStatusLabel,
} from "./ticket-badges";
import { TicketIpExtensionCard } from "./ticket-ip-extension-card";

const ACTION_ERROR_LABELS: Record<keyof TicketActionsState, string> = {
  assign: "تعيين الفني",
  start: "بدء التنفيذ",
  complete: "إكمال التذكرة",
  cancel: "إلغاء التذكرة",
  uploadPhoto: "رفع صورة الإثبات",
  rate: "تقييم العميل",
};

const SAFE_IMAGE_DATA_URL = /^data:image\/(?:png|jpeg|jpg|webp|svg\+xml)(?:;|,)/i;

export function isSafePhotoUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (SAFE_IMAGE_DATA_URL.test(trimmed)) return true;
  if (trimmed.startsWith("blob:")) return true;
  if (trimmed.startsWith("/")) return !trimmed.startsWith("//");
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export interface TicketDetailProps {
  data: Remote<TicketDetailModel>;
  capabilities?: Partial<TicketCapabilities>;
  actions?: TicketActionsState;
  onBack?: () => void;
  onAssign?: (ticket: TicketDetailModel) => void;
  onStart?: (ticket: TicketDetailModel) => void;
  onComplete?: (ticket: TicketDetailModel) => void;
  onCancel?: (ticket: TicketDetailModel) => void;
  onUploadPhoto?: (ticket: TicketDetailModel) => void;
  onRate?: (ticket: TicketDetailModel) => void;
  routeState?: Remote<readonly TicketRoutePointDto[]>;
  canViewRoute?: boolean;
  onOpenRouteTab?: (ticket: TicketDetailModel) => void;
  intradaySuggestion?: AssignmentSuggestionItem | null;
  intradayTechnicians?: readonly TechnicianOperationRow[];
  intradayCapabilities?: Partial<
    Pick<MorningAssignmentCapabilities, "confirmBatch" | "overrideSuggestion" | "rejectSuggestion">
  >;
  intradayActionPending?: boolean;
  intradayActionError?: string | null;
  onConfirmIntradaySuggestion?: (suggestionId: string) => Promise<void>;
  onOverrideIntradaySuggestion?: (input: OverrideSuggestionInput) => Promise<void>;
  onRejectIntradaySuggestion?: (suggestionId: string) => Promise<void>;
}

export function TicketDetail(props: TicketDetailProps) {
  if (props.data.kind === "loading") {
    return <LoadingState label="جارٍ تحميل تفاصيل التذكرة..." />;
  }

  if (props.data.kind === "error") {
    return <ErrorState message={props.data.message} onRetry={props.data.retry} />;
  }

  if (props.data.kind === "empty") {
    return (
      <EmptyState
        title="التذكرة غير موجودة"
        description="لم يتم العثور على بيانات التذكرة المطلوبة."
        action={
          props.onBack && (
            <Button type="button" variant="outline" size="sm" onClick={props.onBack}>
              العودة لقائمة التذاكر
            </Button>
          )
        }
      />
    );
  }

  return (
    <TicketDetailContent
      key={props.data.value.id}
      ticket={props.data.value}
      capabilities={props.capabilities}
      actions={props.actions}
      onBack={props.onBack}
      onAssign={props.onAssign}
      onStart={props.onStart}
      onComplete={props.onComplete}
      onCancel={props.onCancel}
      onUploadPhoto={props.onUploadPhoto}
      onRate={props.onRate}
      routeState={props.routeState}
      canViewRoute={props.canViewRoute}
      onOpenRouteTab={props.onOpenRouteTab}
      intradaySuggestion={props.intradaySuggestion}
      intradayTechnicians={props.intradayTechnicians}
      intradayCapabilities={props.intradayCapabilities}
      intradayActionPending={props.intradayActionPending}
      intradayActionError={props.intradayActionError}
      onConfirmIntradaySuggestion={props.onConfirmIntradaySuggestion}
      onOverrideIntradaySuggestion={props.onOverrideIntradaySuggestion}
      onRejectIntradaySuggestion={props.onRejectIntradaySuggestion}
    />
  );
}

interface TicketDetailContentProps extends Omit<TicketDetailProps, "data"> {
  ticket: TicketDetailModel;
}

function TicketDetailContent({
  ticket,
  capabilities,
  actions,
  onBack,
  onAssign,
  onStart,
  onComplete,
  onCancel,
  onUploadPhoto,
  onRate,
  routeState,
  canViewRoute = false,
  onOpenRouteTab,
  intradaySuggestion = null,
  intradayTechnicians = [],
  intradayCapabilities,
  intradayActionPending = false,
  intradayActionError = null,
  onConfirmIntradaySuggestion,
  onOverrideIntradaySuggestion,
  onRejectIntradaySuggestion,
}: TicketDetailContentProps) {
  const [selectedPhoto, setSelectedPhoto] = useState<TicketPhotoItem | null>(null);
  const [activeTab, setActiveTab] = useState<"overview" | "route">("overview");
  const lastPhotoTriggerRef = useRef<HTMLButtonElement | null>(null);

  const handleCloseLightbox = () => {
    setSelectedPhoto(null);
  };

  const isTerminal =
    ticket.status === TicketStatus.COMPLETED || ticket.status === TicketStatus.CANCELLED;
  const requiresInstallPhoto =
    ticket.type === TicketType.INSTALLATION && ticket.photos.length === 0;

  const canAssign =
    capabilities?.assign === true && isTicketAssignable(ticket.status) && Boolean(onAssign);
  const canStart =
    capabilities?.start === true && ticket.status === TicketStatus.ASSIGNED && Boolean(onStart);
  const canUploadPhoto =
    capabilities?.uploadPhoto === true &&
    ticket.status === TicketStatus.IN_PROGRESS &&
    Boolean(onUploadPhoto);
  const canComplete =
    capabilities?.complete === true &&
    ticket.status === TicketStatus.IN_PROGRESS &&
    Boolean(onComplete);
  const canCancel = capabilities?.cancel === true && !isTerminal && Boolean(onCancel);
  const canRate =
    capabilities?.rate === true &&
    ticket.status === TicketStatus.COMPLETED &&
    ticket.customerRating === null &&
    Boolean(onRate);

  const assignPending = Boolean(actions?.assign?.pending);
  const startPending = Boolean(actions?.start?.pending);
  const uploadPhotoPending = Boolean(actions?.uploadPhoto?.pending);
  const completePending = Boolean(actions?.complete?.pending);
  const cancelPending = Boolean(actions?.cancel?.pending);
  const ratePending = Boolean(actions?.rate?.pending);

  const actionFeedback = (Object.keys(ACTION_ERROR_LABELS) as Array<keyof TicketActionsState>)
    .map((key) => {
      const state = actions?.[key];
      const conflict = state?.conflict?.trim() || null;
      const error = conflict ? null : state?.error?.trim() || null;
      return {
        key,
        label: ACTION_ERROR_LABELS[key],
        conflict,
        error,
      };
    })
    .filter(
      (
        entry
      ): entry is {
        key: keyof TicketActionsState;
        label: string;
        conflict: string | null;
        error: string | null;
      } => Boolean(entry.conflict || entry.error)
    );

  const showRouteTab = Boolean(canViewRoute);
  const effectiveTab = showRouteTab ? activeTab : "overview";

  const selectedPhotoIndex = selectedPhoto
    ? ticket.photos.findIndex((p) => p.id === selectedPhoto.id)
    : -1;

  return (
    <div className="space-y-6" dir="rtl" data-testid="ticket-detail-view">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          {onBack && (
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={onBack}
              aria-label="العودة لقائمة التذاكر"
              data-testid="ticket-detail-back-btn"
            >
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          )}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                className="font-mono text-xl font-bold text-foreground"
                dir="ltr"
                data-testid="ticket-detail-number"
              >
                {ticket.ticketNumber}
              </h2>
              <TicketStatusBadge status={ticket.status} />
              <TicketTypeBadge type={ticket.type} />
              <TicketPriorityBadge priority={ticket.priority} />
            </div>
            <p className="text-xs text-muted-foreground">
              أُنشئت بواسطة {ticket.createdBy.name ?? "اسم غير متاح"} في{" "}
              {formatTicketDate(ticket.createdAt)}
            </p>
          </div>
        </div>

        {/* Lifecycle Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {canAssign && onAssign && (
            <Button
              type="button"
              size="sm"
              disabled={assignPending}
              onClick={() => onAssign(ticket)}
              className="bg-teal-600 text-white hover:bg-teal-700"
              data-testid="ticket-detail-assign-btn"
            >
              <UserPlus className="me-1.5 size-4" aria-hidden="true" />
              {ticket.assignedTechnician ? "إعادة تعيين فني" : "تعيين فني"}
            </Button>
          )}

          {canStart && onStart && (
            <Button
              type="button"
              size="sm"
              disabled={startPending}
              onClick={() => onStart(ticket)}
              className="bg-indigo-600 text-white hover:bg-indigo-700"
              data-testid="ticket-detail-start-btn"
            >
              <PlayCircle className="me-1.5 size-4" aria-hidden="true" />
              بدء التنفيذ (الوصول)
            </Button>
          )}

          {canUploadPhoto && onUploadPhoto && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={uploadPhotoPending}
              onClick={() => onUploadPhoto(ticket)}
              data-testid="ticket-detail-upload-photo-btn"
            >
              <Camera className="me-1.5 size-4" aria-hidden="true" />
              رفع صورة إثبات
            </Button>
          )}

          {canComplete && onComplete && (
            <Button
              type="button"
              size="sm"
              disabled={completePending || requiresInstallPhoto}
              title={
                requiresInstallPhoto
                  ? "تتطلب تذكرة التركيب صورة إثبات واحدة على الأقل قبل الإكمال"
                  : undefined
              }
              onClick={() => onComplete(ticket)}
              className="bg-emerald-600 text-white hover:bg-emerald-700"
              data-testid="ticket-detail-complete-btn"
            >
              <CheckCircle2 className="me-1.5 size-4" aria-hidden="true" />
              إكمال التذكرة
            </Button>
          )}

          {canRate && onRate && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={ratePending}
              onClick={() => onRate(ticket)}
              data-testid="ticket-detail-rate-btn"
            >
              <Star className="me-1.5 size-4 text-amber-500" aria-hidden="true" />
              تقييم العميل
            </Button>
          )}

          {canCancel && onCancel && (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={cancelPending}
              onClick={() => onCancel(ticket)}
              data-testid="ticket-detail-cancel-btn"
            >
              <XCircle className="me-1.5 size-4" aria-hidden="true" />
              إلغاء التذكرة
            </Button>
          )}
        </div>
      </div>

      {/* Per-Action Isolated Error & 409 Conflict Alerts */}
      {actionFeedback.length > 0 && (
        <div className="space-y-2" data-testid="ticket-action-errors">
          {actionFeedback.map(({ key, label, conflict, error }) =>
            conflict ? (
              <div
                key={key}
                role="alert"
                data-variant="conflict"
                className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                data-testid={`ticket-action-conflict-${key}`}
              >
                <AlertTriangle
                  className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
                  aria-hidden="true"
                />
                <span>
                  <strong>{label} (تعارض):</strong> {conflict}
                </span>
              </div>
            ) : (
              <div
                key={key}
                role="alert"
                data-variant="error"
                className="flex items-start gap-2 rounded-xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive"
                data-testid={`ticket-action-error-${key}`}
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>
                  <strong>{label}:</strong> {error}
                </span>
              </div>
            )
          )}
        </div>
      )}

      {/* Optional Route History Tab Bar (M3c — strictly permission-gated) */}
      {showRouteTab && (
        <div
          role="tablist"
          aria-label="أقسام تفاصيل التذكرة"
          className="flex flex-wrap items-center gap-2 border-b pb-3"
          data-testid="ticket-detail-tabs"
        >
          <button
            type="button"
            role="tab"
            id="ticket-tab-overview"
            aria-selected={effectiveTab === "overview"}
            onClick={() => setActiveTab("overview")}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
              effectiveTab === "overview"
                ? "bg-teal-600 text-white"
                : "border border-border bg-card text-foreground hover:bg-muted"
            }`}
            data-testid="ticket-tab-overview"
          >
            تفاصيل التذكرة
          </button>
          <button
            type="button"
            role="tab"
            id="ticket-tab-route"
            aria-selected={effectiveTab === "route"}
            onClick={() => {
              if (!showRouteTab) return;
              setActiveTab("route");
              onOpenRouteTab?.(ticket);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
              effectiveTab === "route"
                ? "bg-teal-600 text-white"
                : "border border-border bg-card text-foreground hover:bg-muted"
            }`}
            data-testid="ticket-tab-route"
          >
            <Route className="size-3.5" aria-hidden="true" />
            <span>مسار التذكرة (GPS)</span>
          </button>
        </div>
      )}

      {showRouteTab && effectiveTab === "route" ? (
        <div role="tabpanel" aria-labelledby="ticket-tab-route" data-testid="ticket-route-tabpanel">
          <TicketRouteViewer
            ticketNumber={ticket.ticketNumber}
            routeState={routeState ?? { kind: "empty" }}
            canViewRoute={showRouteTab}
          />
        </div>
      ) : (
        <>
          {/* Mandatory Installation Photo Rule Warning */}
          {ticket.status === TicketStatus.IN_PROGRESS && requiresInstallPhoto && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200"
              data-testid="ticket-install-photo-guard-banner"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
              <div>
                <p className="font-semibold">قاعدة إثبات التركيب الإلزامي</p>
                <p className="mt-0.5">
                  لا يمكن تحويل تذكرة التركيب إلى مكتملة قبل رفع صورة إثبات واحدة على الأقل.
                </p>
              </div>
            </div>
          )}

          {/* Cancellation Banner */}
          {ticket.status === TicketStatus.CANCELLED && (
            <div
              className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200"
              data-testid="ticket-cancelled-banner"
            >
              <p className="font-semibold">تم إلغاء هذه التذكرة</p>
              <p className="mt-1">
                السبب: {ticket.cancellationReason || "لم يُذكر سبب"} • بواسطة:{" "}
                {ticket.cancelledBy?.name ?? "اسم غير متاح"} ({formatTicketDate(ticket.cancelledAt)}
                )
              </p>
            </div>
          )}

          {/* Intraday Suggestion Card (M3b — PENDING tickets only) */}
          <IntradaySuggestionCard
            suggestion={intradaySuggestion}
            ticketStatus={ticket.status}
            technicians={intradayTechnicians}
            capabilities={intradayCapabilities}
            actionPending={intradayActionPending}
            actionError={intradayActionError}
            onConfirm={onConfirmIntradaySuggestion}
            onOverride={onOverrideIntradaySuggestion}
            onReject={onRejectIntradaySuggestion}
          />

          {/* Description & Key Parties */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="rounded-2xl border border-border bg-card p-5 shadow-xs lg:col-span-2 space-y-3">
              <h3 className="text-sm font-bold text-foreground">وصف التذكرة</h3>
              <p className="text-sm leading-relaxed text-foreground">{ticket.description}</p>
              <dl className="grid grid-cols-2 gap-3 border-t pt-3 text-xs sm:grid-cols-3">
                <div>
                  <dt className="text-muted-foreground">تاريخ التعيين</dt>
                  <dd className="mt-0.5 font-medium">{formatTicketDate(ticket.assignedAt)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">وقت الوصول / البدء</dt>
                  <dd className="mt-0.5 font-medium">{formatTicketDate(ticket.startedAt)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">تاريخ الإكمال</dt>
                  <dd className="mt-0.5 font-medium">{formatTicketDate(ticket.completedAt)}</dd>
                </div>
              </dl>
            </div>

            {/* Customer Stub & Technician Cards */}
            <div className="space-y-4">
              <div className="rounded-2xl border border-border bg-card p-4 shadow-xs space-y-2">
                <h3 className="text-xs font-bold text-muted-foreground">بيانات العميل</h3>
                {ticket.customer ? (
                  <>
                    <p className="text-sm font-bold text-foreground">{ticket.customer.name}</p>
                    <p
                      className="flex items-center gap-1.5 font-mono text-xs text-muted-foreground"
                      dir="ltr"
                    >
                      <Phone className="size-3.5" aria-hidden="true" />
                      <span>{ticket.customer.phone}</span>
                    </p>
                    <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                      <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                      <span>{ticket.customer.address}</span>
                    </p>
                    {ticket.customer.gpsLat !== null && ticket.customer.gpsLng !== null && (
                      <p
                        className="font-mono text-[11px] text-teal-700 dark:text-teal-400"
                        dir="ltr"
                      >
                        GPS: {ticket.customer.gpsLat.toFixed(4)},{" "}
                        {ticket.customer.gpsLng.toFixed(4)}
                      </p>
                    )}
                  </>
                ) : (
                  <p
                    className="text-xs text-muted-foreground"
                    data-testid="ticket-customer-missing"
                  >
                    اسم غير متاح
                  </p>
                )}
              </div>

              <div className="rounded-2xl border border-border bg-card p-4 shadow-xs space-y-2">
                <h3 className="text-xs font-bold text-muted-foreground">الفني المسؤول</h3>
                {ticket.assignedTechnician ? (
                  <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <UserCheck className="size-4 text-teal-600" aria-hidden="true" />
                    <span>{ticket.assignedTechnician.name ?? "اسم غير متاح"}</span>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">لم يتم تعيين فني حتى الآن.</p>
                )}
              </div>
            </div>
          </div>

          {/* Hardware & IPv4 Extension */}
          <TicketIpExtensionCard
            ticketType={ticket.type}
            ticketStatus={ticket.status}
            assignedRouter={ticket.assignedRouter}
            assignedIp={ticket.assignedIp}
          />

          {/* Completion Proof Photos */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-foreground">
                صور إثبات التنفيذ ({ticket.photos.length})
              </h3>
              {ticket.type === TicketType.INSTALLATION && (
                <span className="text-[11px] text-muted-foreground">
                  إلزامية لإغلاق تذكرة التركيب
                </span>
              )}
            </div>

            {ticket.photos.length === 0 ? (
              <p
                className="rounded-xl border border-dashed p-6 text-center text-xs text-muted-foreground"
                data-testid="ticket-photos-empty"
              >
                لا توجد صور مرفوعة لهذه التذكرة حتى الآن.
              </p>
            ) : (
              <div
                className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
                data-testid="ticket-photos-gallery"
              >
                {ticket.photos.map((photo, index) => {
                  const safeUrl = isSafePhotoUrl(photo.photoUrl);
                  const altText = `صورة إثبات التذكرة ${ticket.ticketNumber} (${index + 1})`;
                  return (
                    <div
                      key={photo.id}
                      className="overflow-hidden rounded-xl border border-border bg-muted/20"
                    >
                      {safeUrl ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            lastPhotoTriggerRef.current = e.currentTarget;
                            setSelectedPhoto(photo);
                          }}
                          aria-label={`معاينة ${altText}`}
                          className="block w-full cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-inset"
                          data-testid={`ticket-photo-thumb-${photo.id}`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={photo.photoUrl}
                            alt={altText}
                            className="h-40 w-full object-cover transition-transform duration-150 hover:scale-[1.02]"
                          />
                        </button>
                      ) : (
                        <div
                          className="flex h-40 w-full items-center justify-center bg-muted px-3 text-center text-xs text-muted-foreground"
                          data-testid={`ticket-photo-unsafe-${photo.id}`}
                        >
                          رابط الصورة غير صالح للمعاينة
                        </div>
                      )}
                      <div className="p-2.5 text-[11px] text-muted-foreground">
                        <p className="font-medium text-foreground">
                          {photo.uploadedBy.name ?? "اسم غير متاح"}
                        </p>
                        <p>{formatTicketDate(photo.createdAt)}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Photo Gallery Lightbox */}
          <Dialog
            open={Boolean(selectedPhoto)}
            onOpenChange={(open) => {
              if (!open) handleCloseLightbox();
            }}
          >
            <DialogContent
              dir="rtl"
              showCloseButton={false}
              finalFocus={lastPhotoTriggerRef}
              className="max-w-3xl rounded-2xl"
              data-testid="ticket-photo-lightbox"
            >
              {selectedPhoto && (
                <>
                  <DialogHeader className="flex flex-row items-start justify-between gap-4 text-start sm:text-start">
                    <div className="space-y-1">
                      <DialogTitle>
                        معاينة صورة إثبات التنفيذ
                        {selectedPhotoIndex >= 0
                          ? ` (${selectedPhotoIndex + 1} / ${ticket.photos.length})`
                          : ""}
                      </DialogTitle>
                      <DialogDescription>
                        التذكرة{" "}
                        <span dir="ltr" className="font-mono font-semibold text-foreground">
                          {ticket.ticketNumber}
                        </span>{" "}
                        • رُفعت بواسطة {selectedPhoto.uploadedBy.name ?? "اسم غير متاح"} في{" "}
                        {formatTicketDate(selectedPhoto.createdAt)}
                      </DialogDescription>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={handleCloseLightbox}
                      aria-label="إغلاق معاينة الصورة"
                      data-testid="ticket-photo-lightbox-close"
                    >
                      <X className="size-4" aria-hidden="true" />
                    </Button>
                  </DialogHeader>

                  <div className="overflow-hidden rounded-xl border border-border bg-muted/30">
                    {isSafePhotoUrl(selectedPhoto.photoUrl) ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={selectedPhoto.photoUrl}
                        alt={`صورة إثبات التذكرة ${ticket.ticketNumber} (${selectedPhotoIndex >= 0 ? selectedPhotoIndex + 1 : 1})`}
                        className="max-h-[70vh] w-full object-contain"
                        data-testid="ticket-photo-lightbox-image"
                      />
                    ) : (
                      <p className="p-8 text-center text-sm text-muted-foreground">
                        رابط الصورة غير صالح للمعاينة.
                      </p>
                    )}
                  </div>

                  {(selectedPhoto.mimeType || selectedPhoto.sizeBytes !== null) && (
                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      {selectedPhoto.mimeType && (
                        <span dir="ltr" className="font-mono">
                          {selectedPhoto.mimeType}
                        </span>
                      )}
                      {selectedPhoto.sizeBytes !== null && (
                        <span dir="ltr" className="font-mono">
                          {(selectedPhoto.sizeBytes / 1024).toFixed(1)} KB
                        </span>
                      )}
                    </div>
                  )}
                </>
              )}
            </DialogContent>
          </Dialog>

          {/* CS Satisfaction Rating */}
          {ticket.status === TicketStatus.COMPLETED && (
            <div
              className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-2"
              data-testid="ticket-rating-card"
            >
              <h3 className="text-sm font-bold text-foreground">تقييم رضا العميل (CS)</h3>
              {ticket.customerRating !== null ? (
                <div className="space-y-1.5">
                  <div
                    className="flex items-center gap-1"
                    aria-label={`التقييم ${ticket.customerRating} من 5`}
                  >
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        className={`size-4 ${
                          star <= (ticket.customerRating ?? 0)
                            ? "fill-amber-400 text-amber-400"
                            : "text-muted-foreground/30"
                        }`}
                        aria-hidden="true"
                      />
                    ))}
                    <span className="ms-2 text-xs font-bold">{ticket.customerRating} / 5</span>
                  </div>
                  {ticket.ratingFeedback && (
                    <p className="text-xs text-foreground">{ticket.ratingFeedback}</p>
                  )}
                  <p className="text-[11px] text-muted-foreground">
                    سُجّل بواسطة {ticket.ratedBy?.name ?? "اسم غير متاح"} في{" "}
                    {formatTicketDate(ticket.ratedAt)}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">لم يتم تسجيل تقييم العميل بعد.</p>
              )}
            </div>
          )}

          {/* Status History Timeline */}
          <div
            className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-3"
            data-testid="ticket-history-timeline"
          >
            <div className="flex items-center gap-2">
              <Clock className="size-4 text-teal-600" aria-hidden="true" />
              <h3 className="text-sm font-bold text-foreground">سجل تغييرات الحالة</h3>
            </div>

            {ticket.history.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                لم تُجرَ أي انتقالات حالة بعد (التذكرة في الحالة الأولية).
              </p>
            ) : (
              <ol className="space-y-2.5 border-s-2 border-teal-200 ps-4 dark:border-teal-900">
                {ticket.history.map((item) => (
                  <li key={item.id} className="space-y-0.5 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5 font-semibold text-foreground">
                      <span>{ticketStatusLabel(item.fromStatus)}</span>
                      <span className="text-muted-foreground">←</span>
                      <span className="text-teal-700 dark:text-teal-400">
                        {ticketStatusLabel(item.toStatus)}
                      </span>
                    </div>
                    <p className="text-muted-foreground">
                      بواسطة {item.changedBy.name ?? "اسم غير متاح"} •{" "}
                      {formatTicketDate(item.createdAt)}
                    </p>
                    {item.reason && <p className="text-foreground/90">السبب: {item.reason}</p>}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </>
      )}
    </div>
  );
}
