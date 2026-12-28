// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { IpStatus, Role, TicketPriority, TicketStatus, TicketType } from "@alfahd/types";
import {
  PREVIEW_ASSIGNABLE_TECHNICIANS,
  PREVIEW_CUSTOMERS,
  PREVIEW_TICKETS,
} from "@/phase3-proposal/fixtures";
import { getProposedTicketCapabilities } from "@/phase3-proposal/permissions-proposal";
import {
  TicketAssignDialog,
  TicketCancelDialog,
  TicketPhotoUploadDialog,
  TicketRatingDialog,
  validateCompletionPhotoFile,
} from "../ticket-action-dialogs";
import { TicketDetail } from "../ticket-detail";
import { TicketFilters } from "../ticket-filters";
import { TicketForm } from "../ticket-form";
import { TicketIpExtensionCard } from "../ticket-ip-extension-card";
import { TicketTable } from "../ticket-table";
import { TicketsPreviewWorkspace } from "../tickets-preview-workspace";

afterEach(() => {
  cleanup();
});

describe("Ticket Management UI Components (M3a Proposal)", () => {
  describe("TicketTable States & Interactions", () => {
    it("renders loading, empty, and error states with retry callback", () => {
      const retry = vi.fn();

      const { rerender } = render(<TicketTable data={{ kind: "loading" }} />);
      expect(screen.getByRole("status")).toBeDefined();

      rerender(<TicketTable data={{ kind: "empty" }} />);
      expect(screen.getByText("لا توجد تذاكر مطابقة")).toBeDefined();

      rerender(<TicketTable data={{ kind: "error", message: "فشل التحميل", retry }} />);
      expect(screen.getByRole("alert").textContent).toContain("فشل التحميل");
      fireEvent.click(screen.getByRole("button", { name: /إعادة المحاولة/ }));
      expect(retry).toHaveBeenCalledTimes(1);
    });

    it("renders tickets, role-gated row actions, and invokes callbacks", () => {
      const onViewDetail = vi.fn();
      const onAssign = vi.fn();
      const onCancel = vi.fn();
      const onRate = vi.fn();

      render(
        <TicketTable
          data={{
            kind: "ready",
            value: {
              items: PREVIEW_TICKETS,
              total: PREVIEW_TICKETS.length,
              page: 1,
              pageSize: 10,
            },
          }}
          capabilities={{ assign: true, cancel: true, rate: true }}
          onViewDetail={onViewDetail}
          onAssign={onAssign}
          onCancel={onCancel}
          onRate={onRate}
        />
      );

      expect(screen.getByText("TCK-20261208-0001")).toBeDefined();
      expect(screen.getByText("TCK-20261208-0002")).toBeDefined();

      fireEvent.click(screen.getByTestId("ticket-open-tck-1"));
      expect(onViewDetail).toHaveBeenCalledWith(PREVIEW_TICKETS[0]);

      fireEvent.click(screen.getByTestId("ticket-assign-btn-tck-2"));
      expect(onAssign).toHaveBeenCalledWith(PREVIEW_TICKETS[1]);

      // IN_PROGRESS ticket row also supports reassignment, while terminal tickets do not
      fireEvent.click(screen.getByTestId("ticket-assign-btn-tck-1"));
      expect(onAssign).toHaveBeenCalledWith(PREVIEW_TICKETS[0]);
      expect(screen.queryByTestId("ticket-assign-btn-tck-3")).toBeNull();
      expect(screen.queryByTestId("ticket-assign-btn-tck-4")).toBeNull();

      fireEvent.click(screen.getByTestId("ticket-cancel-btn-tck-2"));
      expect(onCancel).toHaveBeenCalledWith(PREVIEW_TICKETS[1]);

      // tck-3 already has a rating; rate button is only shown on unrated COMPLETED tickets
      expect(screen.queryByTestId("ticket-rate-btn-tck-3")).toBeNull();
    });

    it("renders tickets with customer: null safely using approved Arabic fallback", () => {
      const ticketWithNullCustomer = {
        ...PREVIEW_TICKETS[0],
        id: "tck-null-customer",
        customer: null,
      };

      render(
        <TicketTable
          data={{
            kind: "ready",
            value: {
              items: [PREVIEW_TICKETS[1], ticketWithNullCustomer],
              total: 2,
              page: 1,
              pageSize: 10,
            },
          }}
        />
      );

      expect(screen.getByText("محمود عبد الرحمن سليمان")).toBeDefined();
      expect(screen.getByText("اسم غير متاح")).toBeDefined();

      cleanup();
      render(<TicketDetail data={{ kind: "ready", value: ticketWithNullCustomer }} />);
      expect(screen.getByTestId("ticket-detail-number").textContent).toBe("TCK-20261208-0001");
      expect(screen.getByTestId("ticket-customer-missing").textContent).toBe("اسم غير متاح");
    });
  });

  describe("TicketFilters", () => {
    it("updates search, status, type, priority, and resets filters", () => {
      const onFilterChange = vi.fn();
      const onReset = vi.fn();

      render(
        <TicketFilters
          filter={{ status: TicketStatus.PENDING }}
          technicians={PREVIEW_ASSIGNABLE_TECHNICIANS.map((t) => ({ id: t.id, name: t.name }))}
          onFilterChange={onFilterChange}
          onReset={onReset}
        />
      );

      fireEvent.change(screen.getByTestId("ticket-search-input"), {
        target: { value: "TCK-2026" },
      });
      expect(onFilterChange).toHaveBeenCalledWith({
        status: TicketStatus.PENDING,
        search: "TCK-2026",
      });

      fireEvent.change(screen.getByTestId("ticket-filter-type"), {
        target: { value: TicketType.INSTALLATION },
      });
      expect(onFilterChange).toHaveBeenCalledWith({
        status: TicketStatus.PENDING,
        type: TicketType.INSTALLATION,
      });

      fireEvent.click(screen.getByTestId("ticket-filters-reset"));
      expect(onReset).toHaveBeenCalledTimes(1);
    });

    it("supports from/to date range controls, independent clearing, invalid range alert, and reset", () => {
      const onFilterChange = vi.fn();

      const { rerender } = render(
        <TicketFilters
          filter={{
            status: TicketStatus.ASSIGNED,
            type: TicketType.COMPLAINT,
            priority: TicketPriority.MEDIUM,
            assignedTechnicianId: "tech-2",
            search: "TCK",
          }}
          technicians={PREVIEW_ASSIGNABLE_TECHNICIANS.map((t) => ({ id: t.id, name: t.name }))}
          onFilterChange={onFilterChange}
        />
      );

      const fromInput = screen.getByLabelText("من تاريخ") as HTMLInputElement;
      const toInput = screen.getByLabelText("إلى تاريخ") as HTMLInputElement;

      fireEvent.change(fromInput, { target: { value: "2026-12-06" } });
      expect(onFilterChange).toHaveBeenLastCalledWith({
        status: TicketStatus.ASSIGNED,
        type: TicketType.COMPLAINT,
        priority: TicketPriority.MEDIUM,
        assignedTechnicianId: "tech-2",
        search: "TCK",
        from: "2026-12-06",
      });

      rerender(
        <TicketFilters
          filter={{
            status: TicketStatus.ASSIGNED,
            from: "2026-12-06",
          }}
          technicians={PREVIEW_ASSIGNABLE_TECHNICIANS.map((t) => ({ id: t.id, name: t.name }))}
          onFilterChange={onFilterChange}
        />
      );

      fireEvent.change(toInput, { target: { value: "2026-12-08" } });
      expect(onFilterChange).toHaveBeenLastCalledWith({
        status: TicketStatus.ASSIGNED,
        from: "2026-12-06",
        to: "2026-12-08",
      });

      // Clear `from` independently while keeping `to`
      rerender(
        <TicketFilters
          filter={{
            status: TicketStatus.ASSIGNED,
            from: "2026-12-06",
            to: "2026-12-08",
          }}
          onFilterChange={onFilterChange}
        />
      );
      fireEvent.change(screen.getByTestId("ticket-filter-from"), { target: { value: "" } });
      expect(onFilterChange).toHaveBeenLastCalledWith({
        status: TicketStatus.ASSIGNED,
        to: "2026-12-08",
      });

      // Invalid range (from > to) shows accessible alert
      rerender(
        <TicketFilters
          filter={{ from: "2026-12-10", to: "2026-12-05" }}
          onFilterChange={onFilterChange}
        />
      );
      expect(screen.getByTestId("ticket-filter-date-error").getAttribute("role")).toBe("alert");
      expect(screen.getByTestId("ticket-filter-from").getAttribute("aria-invalid")).toBe("true");
      expect(screen.getByTestId("ticket-filter-to").getAttribute("aria-invalid")).toBe("true");

      // Reset clears all filters including dates when no custom onReset is provided
      fireEvent.click(screen.getByTestId("ticket-filters-reset"));
      expect(onFilterChange).toHaveBeenLastCalledWith({});
    });

    it("supports optional customerId filtering, fallback option, and clearable chip without customer options", () => {
      const onFilterChange = vi.fn();

      // 1. With customer options supplied -> renders select and updates customerId
      const { rerender } = render(
        <TicketFilters
          filter={{}}
          customers={PREVIEW_CUSTOMERS.map((c) => ({ id: c.id, name: c.name }))}
          onFilterChange={onFilterChange}
        />
      );
      expect(screen.queryByTestId("ticket-filters-reset")).toBeNull();
      fireEvent.change(screen.getByTestId("ticket-filter-customer"), {
        target: { value: "cust-101" },
      });
      expect(onFilterChange).toHaveBeenLastCalledWith({ customerId: "cust-101" });

      // 2. Unknown customerId stays visible and clearable when options are supplied
      rerender(
        <TicketFilters
          filter={{ customerId: "cust-external-999" }}
          customers={PREVIEW_CUSTOMERS.map((c) => ({ id: c.id, name: c.name }))}
          onFilterChange={onFilterChange}
        />
      );
      expect((screen.getByTestId("ticket-filter-customer") as HTMLSelectElement).value).toBe(
        "cust-external-999"
      );
      expect(screen.getByTestId("ticket-filters-reset")).toBeDefined();

      // 3. Without customer options -> active customerId renders clearable chip and reset button
      rerender(
        <TicketFilters
          filter={{ customerId: "cust-external-999" }}
          onFilterChange={onFilterChange}
        />
      );
      expect(screen.queryByTestId("ticket-filter-customer")).toBeNull();
      expect(screen.getByTestId("ticket-filter-customer-chip").textContent).toContain(
        "cust-external-999"
      );
      fireEvent.click(screen.getByTestId("ticket-filter-customer-clear"));
      expect(onFilterChange).toHaveBeenLastCalledWith({});
    });
  });

  describe("TicketForm Validation & Duplicate Submission Prevention", () => {
    it("blocks invalid submission, prevents duplicate submit while pending, and submits valid values", async () => {
      let resolveSubmit!: () => void;
      const onSubmit = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveSubmit = resolve;
          })
      );

      render(
        <TicketForm
          isOpen={true}
          customers={PREVIEW_CUSTOMERS}
          onClose={vi.fn()}
          onSubmit={onSubmit}
        />
      );

      // Submit empty form -> shows client-side validation errors
      fireEvent.click(screen.getByTestId("ticket-form-submit-btn"));
      expect(screen.getByTestId("ticket-customer-error")).toBeDefined();
      expect(screen.getByTestId("ticket-description-error")).toBeDefined();
      expect(onSubmit).not.toHaveBeenCalled();

      // Fill valid values
      fireEvent.change(screen.getByTestId("ticket-customer-select"), {
        target: { value: PREVIEW_CUSTOMERS[0].id },
      });
      fireEvent.change(screen.getByTestId("ticket-description-input"), {
        target: { value: "تركيب خط فايبر جديد مع اختبار الإشارة" },
      });

      const submitBtn = screen.getByTestId("ticket-form-submit-btn") as HTMLButtonElement;
      fireEvent.click(submitBtn);
      fireEvent.click(submitBtn);

      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      expect(submitBtn.disabled).toBe(true);

      resolveSubmit();
      await waitFor(() => expect(submitBtn.disabled).toBe(false));
    });

    it("auto-defaults priority by ticket type, preserves manual override, and supports initial priority", async () => {
      const onSubmit = vi.fn(async () => {});

      const { unmount } = render(
        <TicketForm
          isOpen={true}
          customers={PREVIEW_CUSTOMERS}
          onClose={vi.fn()}
          onSubmit={onSubmit}
        />
      );

      const typeSelect = screen.getByTestId("ticket-type-select") as HTMLSelectElement;
      const prioritySelect = screen.getByTestId("ticket-priority-select") as HTMLSelectElement;

      // Initial INSTALLATION -> MEDIUM
      expect(typeSelect.value).toBe(TicketType.INSTALLATION);
      expect(prioritySelect.value).toBe(TicketPriority.MEDIUM);

      // TECHNICAL_ISSUE -> HIGH
      fireEvent.change(typeSelect, { target: { value: TicketType.TECHNICAL_ISSUE } });
      expect(prioritySelect.value).toBe(TicketPriority.HIGH);

      // COMPLAINT -> MEDIUM
      fireEvent.change(typeSelect, { target: { value: TicketType.COMPLAINT } });
      expect(prioritySelect.value).toBe(TicketPriority.MEDIUM);

      // MAINTENANCE -> HIGH
      fireEvent.change(typeSelect, { target: { value: TicketType.MAINTENANCE } });
      expect(prioritySelect.value).toBe(TicketPriority.HIGH);

      // Manual override is preserved until a deliberate type change
      fireEvent.change(prioritySelect, { target: { value: TicketPriority.URGENT } });
      expect(prioritySelect.value).toBe(TicketPriority.URGENT);

      fireEvent.change(screen.getByTestId("ticket-customer-select"), {
        target: { value: PREVIEW_CUSTOMERS[0].id },
      });
      fireEvent.change(screen.getByTestId("ticket-description-input"), {
        target: { value: "صيانة طارئة لكابل الألياف الرئيسي" },
      });
      expect(prioritySelect.value).toBe(TicketPriority.URGENT);

      fireEvent.click(screen.getByTestId("ticket-form-submit-btn"));
      await waitFor(() =>
        expect(onSubmit).toHaveBeenLastCalledWith({
          customerId: PREVIEW_CUSTOMERS[0].id,
          type: TicketType.MAINTENANCE,
          priority: TicketPriority.URGENT,
          description: "صيانة طارئة لكابل الألياف الرئيسي",
        })
      );

      // Deliberate type change recalculates default priority
      fireEvent.change(typeSelect, { target: { value: TicketType.INSTALLATION } });
      expect(prioritySelect.value).toBe(TicketPriority.MEDIUM);
      unmount();

      // Initial type without explicit priority uses type default (TECHNICAL_ISSUE -> HIGH)
      const { unmount: unmountInitial } = render(
        <TicketForm
          isOpen={true}
          customers={PREVIEW_CUSTOMERS}
          initialValues={{ type: TicketType.TECHNICAL_ISSUE }}
          onClose={vi.fn()}
          onSubmit={onSubmit}
        />
      );
      expect((screen.getByTestId("ticket-priority-select") as HTMLSelectElement).value).toBe(
        TicketPriority.HIGH
      );
      expect(screen.getByText("إنشاء تذكرة ميدانية جديدة")).toBeDefined();
      expect(screen.getByTestId("ticket-form-submit-btn").textContent).toContain("إنشاء التذكرة");
      unmountInitial();

      // Explicit initialValues.priority is honored on mount
      render(
        <TicketForm
          isOpen={true}
          customers={PREVIEW_CUSTOMERS}
          initialValues={{
            customerId: PREVIEW_CUSTOMERS[0].id,
            type: TicketType.TECHNICAL_ISSUE,
            priority: TicketPriority.LOW,
            description: "تذكرة مبدئية بأولوية محددة مسبقاً",
          }}
          onClose={vi.fn()}
          onSubmit={onSubmit}
        />
      );
      expect((screen.getByTestId("ticket-priority-select") as HTMLSelectElement).value).toBe(
        TicketPriority.LOW
      );
    });

    it("gates customer quick-create trigger by callback and permission and invokes callback", () => {
      const onQuickCreate = vi.fn();

      // 1. Omitted callback -> hidden
      const { rerender } = render(
        <TicketForm
          isOpen={true}
          customers={PREVIEW_CUSTOMERS}
          onClose={vi.fn()}
          onSubmit={vi.fn(async () => {})}
        />
      );
      expect(screen.queryByTestId("ticket-quick-create-customer-btn")).toBeNull();

      // 2. Callback provided but permission denied -> hidden
      rerender(
        <TicketForm
          isOpen={true}
          customers={PREVIEW_CUSTOMERS}
          onQuickCreateCustomer={onQuickCreate}
          canQuickCreateCustomer={false}
          onClose={vi.fn()}
          onSubmit={vi.fn(async () => {})}
        />
      );
      expect(screen.queryByTestId("ticket-quick-create-customer-btn")).toBeNull();

      // 3. Callback provided and authorized -> visible and triggers callback
      rerender(
        <TicketForm
          isOpen={true}
          customers={PREVIEW_CUSTOMERS}
          onQuickCreateCustomer={onQuickCreate}
          canQuickCreateCustomer={true}
          onClose={vi.fn()}
          onSubmit={vi.fn(async () => {})}
        />
      );
      fireEvent.click(screen.getByTestId("ticket-quick-create-customer-btn"));
      expect(onQuickCreate).toHaveBeenCalledTimes(1);
    });
  });

  describe("TicketDetail, IP Extension & Action Dialogs", () => {
    it("enforces installation photo guard on TicketDetail and renders history & IP extension", () => {
      const installNoPhoto = {
        ...PREVIEW_TICKETS[0],
        photos: [],
        photosCount: 0,
      };

      render(
        <TicketDetail
          data={{ kind: "ready", value: installNoPhoto }}
          capabilities={{ complete: true, uploadPhoto: true }}
          onComplete={vi.fn()}
          onUploadPhoto={vi.fn()}
        />
      );

      expect(screen.getByTestId("ticket-install-photo-guard-banner")).toBeDefined();
      expect(screen.getByTestId("ticket-install-photo-guard-banner").textContent).not.toContain(
        "M3a §6"
      );
      expect(screen.getByText("بيانات العميل")).toBeDefined();
      expect(screen.queryByText(/M3a Stub/i)).toBeNull();
      const completeBtn = screen.getByTestId("ticket-detail-complete-btn") as HTMLButtonElement;
      expect(completeBtn.disabled).toBe(true);
      expect(screen.getByTestId("ticket-history-timeline")).toBeDefined();
      expect(screen.getByTestId("ticket-ip-extension-card")).toBeDefined();
      expect(screen.getByTestId("status-badge-reserved")).toBeDefined();
      expect(screen.getByTestId("ticket-photos-empty")).toBeDefined();
    });

    it("reflects frozen M3a IP allocation lifecycle wording inside TicketIpExtensionCard", () => {
      // IN_PROGRESS installation ticket fixture uses IpStatus.RESERVED
      expect(PREVIEW_TICKETS[0].assignedIp?.status).toBe(IpStatus.RESERVED);

      const { rerender } = render(
        <TicketIpExtensionCard
          ticketType={TicketType.INSTALLATION}
          ticketStatus={TicketStatus.IN_PROGRESS}
          assignedRouter={PREVIEW_TICKETS[0].assignedRouter}
          assignedIp={PREVIEW_TICKETS[0].assignedIp}
        />
      );

      expect(screen.getByTestId("status-badge-reserved")).toBeDefined();
      expect(screen.getByTestId("ticket-ip-lifecycle-badge").textContent).toContain(
        "محجوز أثناء التنفيذ"
      );
      expect(screen.getByTestId("ticket-ip-lifecycle-note").textContent).toContain(
        "ربط هذا الحجز بحساب العميل"
      );
      expect(screen.getByTestId("ticket-ip-lifecycle-note").textContent).not.toContain(
        "UPDATE_METADATA"
      );
      expect(screen.getByTestId("ticket-ip-lifecycle-note").textContent).not.toContain("RESERVED");
      expect(screen.queryByText(/يتحول إلى RESERVED/)).toBeNull();
      expect(screen.queryByText(/يُربط تلقائياً عند الإغلاق/)).toBeNull();

      // IN_PROGRESS installation without IP uses plain Arabic copy (no raw API routes)
      rerender(
        <TicketIpExtensionCard
          ticketType={TicketType.INSTALLATION}
          ticketStatus={TicketStatus.IN_PROGRESS}
          assignedRouter={PREVIEW_TICKETS[0].assignedRouter}
          assignedIp={null}
        />
      );
      expect(screen.getByText(/يحجز الفني العنوان أثناء تنفيذ التركيب/)).toBeDefined();
      expect(screen.queryByText(/allocate-ip/)).toBeNull();

      // COMPLETED installation with RESERVED IP
      rerender(
        <TicketIpExtensionCard
          ticketType={TicketType.INSTALLATION}
          ticketStatus={TicketStatus.COMPLETED}
          assignedRouter={PREVIEW_TICKETS[2].assignedRouter}
          assignedIp={{
            id: "ip-2",
            address: "192.168.100.18",
            status: IpStatus.RESERVED,
            isArchived: false,
          }}
        />
      );

      expect(screen.getByText("192.168.100.18")).toBeDefined();
      expect(screen.getByTestId("status-badge-reserved")).toBeDefined();
      expect(screen.getByTestId("ticket-ip-lifecycle-badge").textContent).toContain(
        "تم ربط العميل عند الإغلاق"
      );
    });

    it("renders minimal TicketRouterSummary and TicketIpSummary without inventing missing metadata", () => {
      const { rerender } = render(
        <TicketIpExtensionCard
          ticketType={TicketType.INSTALLATION}
          ticketStatus={TicketStatus.IN_PROGRESS}
          assignedRouter={{ id: "rtr-min", serialNumber: "SN-MIN-001" }}
          assignedIp={{ id: "ip-min", address: "10.0.0.12" }}
        />
      );

      expect(screen.getByText("SN-MIN-001")).toBeDefined();
      expect(screen.queryByTestId("ticket-router-metadata")).toBeNull();
      expect(screen.getByText("10.0.0.12")).toBeDefined();
      expect(screen.queryByTestId("ticket-ip-badges")).toBeNull();
      expect(screen.queryByTestId("status-badge-free")).toBeNull();
      expect(screen.queryByTestId("status-badge-reserved")).toBeNull();
      expect(screen.queryByTestId("status-badge-active")).toBeNull();
      expect(screen.queryByTestId("status-badge-archived")).toBeNull();
      expect(screen.getByTestId("ticket-ip-lifecycle-badge").textContent).toBe("مرتبط بالتذكرة");

      // Explicit isArchived: false renders the active archive badge, distinct from undefined
      rerender(
        <TicketIpExtensionCard
          ticketType={TicketType.INSTALLATION}
          ticketStatus={TicketStatus.IN_PROGRESS}
          assignedRouter={{ id: "rtr-min", serialNumber: "SN-MIN-001" }}
          assignedIp={{ id: "ip-min", address: "10.0.0.12", isArchived: false }}
        />
      );

      expect(screen.getByTestId("status-badge-active")).toBeDefined();
      expect(screen.queryByTestId("status-badge-reserved")).toBeNull();
      expect(screen.queryByTestId("status-badge-free")).toBeNull();
    });

    it("excludes ON_LEAVE and INACTIVE technicians and submits AssignTicketDto.reason in TicketAssignDialog", async () => {
      const onConfirm = vi.fn(async () => {});

      render(
        <TicketAssignDialog
          isOpen={true}
          ticket={PREVIEW_TICKETS[1]}
          technicians={PREVIEW_ASSIGNABLE_TECHNICIANS}
          onClose={vi.fn()}
          onConfirm={onConfirm}
        />
      );

      const select = screen.getByTestId("ticket-assign-select");
      expect(select.textContent).toContain("أحمد حسن محمود");
      expect(select.textContent).toContain("كريم طارق إبراهيم");
      expect(select.textContent).not.toContain("يوسف علاء الدين");
      expect(select.textContent).not.toContain("مصطفى عادل فؤاد");

      fireEvent.change(select, { target: { value: "tech-1" } });
      fireEvent.change(screen.getByTestId("ticket-assign-reason-input"), {
        target: { value: "تعيين عاجل" },
      });
      fireEvent.click(screen.getByTestId("ticket-assign-submit-btn"));
      await waitFor(() =>
        expect(onConfirm).toHaveBeenCalledWith({
          technicianId: "tech-1",
          reason: "تعيين عاجل",
        })
      );
    });

    it("requires non-blank reason (accepting short non-blank) and shows IP-only release warning in TicketCancelDialog", async () => {
      const onConfirm = vi.fn(async () => {});

      const { rerender } = render(
        <TicketCancelDialog
          isOpen={true}
          ticket={PREVIEW_TICKETS[0]}
          onClose={vi.fn()}
          onConfirm={onConfirm}
        />
      );

      // IP-only release warning appears when assignedIp is set and explicitly keeps router custody
      const warning = screen.getByTestId("ticket-cancel-ip-warning");
      expect(warning.textContent).toContain("192.168.100.24");
      expect(warning.textContent).toContain("فقط");
      expect(warning.textContent).toContain("عهدة الفني");

      // Empty reason rejected
      fireEvent.click(screen.getByTestId("ticket-cancel-submit-btn"));
      expect(screen.getByTestId("ticket-cancel-error")).toBeDefined();
      expect(onConfirm).not.toHaveBeenCalled();

      // Whitespace-only reason rejected
      fireEvent.change(screen.getByTestId("ticket-cancel-reason-input"), {
        target: { value: "   " },
      });
      fireEvent.click(screen.getByTestId("ticket-cancel-submit-btn"));
      expect(screen.getByTestId("ticket-cancel-error")).toBeDefined();
      expect(onConfirm).not.toHaveBeenCalled();

      // Short valid non-blank reason accepted and trimmed
      fireEvent.change(screen.getByTestId("ticket-cancel-reason-input"), {
        target: { value: " لا " },
      });
      fireEvent.click(screen.getByTestId("ticket-cancel-submit-btn"));
      await waitFor(() =>
        expect(onConfirm).toHaveBeenLastCalledWith({
          reason: "لا",
        })
      );

      // Normal reason accepted
      fireEvent.change(screen.getByTestId("ticket-cancel-reason-input"), {
        target: { value: "إلغاء بناءً على طلب المشترك" },
      });
      fireEvent.click(screen.getByTestId("ticket-cancel-submit-btn"));
      await waitFor(() =>
        expect(onConfirm).toHaveBeenLastCalledWith({
          reason: "إلغاء بناءً على طلب المشترك",
        })
      );

      // Ticket with router only (no IP) does NOT show the IP release warning
      rerender(
        <TicketCancelDialog
          isOpen={true}
          ticket={{ ...PREVIEW_TICKETS[0], assignedIp: null }}
          onClose={vi.fn()}
          onConfirm={onConfirm}
        />
      );
      expect(screen.queryByTestId("ticket-cancel-ip-warning")).toBeNull();
    });

    it("supports accessible star radiogroup selection and validates rating in TicketRatingDialog", async () => {
      const onConfirm = vi.fn(async () => {});

      render(
        <TicketRatingDialog
          isOpen={true}
          ticket={{ ...PREVIEW_TICKETS[2], customerRating: null, ratingFeedback: null }}
          onClose={vi.fn()}
          onConfirm={onConfirm}
        />
      );

      fireEvent.click(screen.getByTestId("ticket-rating-submit-btn"));
      expect(screen.getByTestId("ticket-rating-error")).toBeDefined();
      expect(onConfirm).not.toHaveBeenCalled();

      const star4 = screen.getByTestId("ticket-rating-star-4");
      fireEvent.click(star4);
      expect(star4.getAttribute("aria-checked")).toBe("true");

      fireEvent.change(screen.getByTestId("ticket-rating-feedback-input"), {
        target: { value: "خدمة ممتازة" },
      });
      fireEvent.click(screen.getByTestId("ticket-rating-submit-btn"));
      await waitFor(() =>
        expect(onConfirm).toHaveBeenCalledWith({
          rating: 4,
          feedback: "خدمة ممتازة",
        })
      );
    });

    it("validates JPEG/PNG and 5 MB limit in TicketPhotoUploadDialog", () => {
      const badPdf = new File(["pdf"], "doc.pdf", { type: "application/pdf" });
      expect(validateCompletionPhotoFile(badPdf)).toContain("JPEG أو PNG");

      const hugePng = new File([new Uint8Array(6 * 1024 * 1024)], "big.png", {
        type: "image/png",
      });
      expect(validateCompletionPhotoFile(hugePng)).toContain("5 ميجابايت");

      const goodJpg = new File(["img"], "proof.jpg", { type: "image/jpeg" });
      expect(validateCompletionPhotoFile(goodJpg)).toBeNull();

      render(
        <TicketPhotoUploadDialog
          isOpen={true}
          ticket={PREVIEW_TICKETS[0]}
          onClose={vi.fn()}
          onUpload={vi.fn()}
        />
      );
      fireEvent.click(screen.getByTestId("ticket-photo-submit-btn"));
      expect(screen.getByTestId("ticket-photo-error")).toBeDefined();
    });

    it("supports manual assignment/reassignment on PENDING, ASSIGNED, and IN_PROGRESS while blocking unauthorized and terminal states", async () => {
      const onAssign = vi.fn();

      // 1. PENDING assignment
      const pendingTicket = PREVIEW_TICKETS[1];
      const { rerender } = render(
        <TicketDetail
          data={{ kind: "ready", value: pendingTicket }}
          capabilities={{ assign: true }}
          onAssign={onAssign}
        />
      );
      fireEvent.click(screen.getByTestId("ticket-detail-assign-btn"));
      expect(onAssign).toHaveBeenLastCalledWith(pendingTicket);
      expect(pendingTicket.status).toBe(TicketStatus.PENDING);

      // 2. ASSIGNED reassignment
      const assignedTicket = PREVIEW_TICKETS[4];
      rerender(
        <TicketDetail
          data={{ kind: "ready", value: assignedTicket }}
          capabilities={{ assign: true }}
          onAssign={onAssign}
        />
      );
      fireEvent.click(screen.getByTestId("ticket-detail-assign-btn"));
      expect(onAssign).toHaveBeenLastCalledWith(assignedTicket);
      expect(assignedTicket.status).toBe(TicketStatus.ASSIGNED);

      // 3. IN_PROGRESS reassignment (status not implicitly mutated)
      const inProgressTicket = PREVIEW_TICKETS[0];
      rerender(
        <TicketDetail
          data={{ kind: "ready", value: inProgressTicket }}
          capabilities={{ assign: true }}
          onAssign={onAssign}
        />
      );
      const reassignBtn = screen.getByTestId("ticket-detail-assign-btn");
      expect(reassignBtn.textContent).toContain("إعادة تعيين فني");
      fireEvent.click(reassignBtn);
      expect(onAssign).toHaveBeenLastCalledWith(inProgressTicket);
      expect(inProgressTicket.status).toBe(TicketStatus.IN_PROGRESS);

      // 4. Unauthorized user cannot reassign IN_PROGRESS
      rerender(
        <TicketDetail
          data={{ kind: "ready", value: inProgressTicket }}
          capabilities={{ assign: false }}
          onAssign={onAssign}
        />
      );
      expect(screen.queryByTestId("ticket-detail-assign-btn")).toBeNull();

      // 5. Terminal states (COMPLETED / CANCELLED) are not assignable even with assign capability
      rerender(
        <TicketDetail
          data={{ kind: "ready", value: PREVIEW_TICKETS[2] }}
          capabilities={{ assign: true }}
          onAssign={onAssign}
        />
      );
      expect(screen.queryByTestId("ticket-detail-assign-btn")).toBeNull();

      rerender(
        <TicketDetail
          data={{ kind: "ready", value: PREVIEW_TICKETS[3] }}
          capabilities={{ assign: true }}
          onAssign={onAssign}
        />
      );
      expect(screen.queryByTestId("ticket-detail-assign-btn")).toBeNull();

      // 6. TicketAssignDialog submits approved AssignTicketDto for IN_PROGRESS ticket with active tech
      const onConfirm = vi.fn(async () => {});
      render(
        <TicketAssignDialog
          isOpen={true}
          ticket={inProgressTicket}
          technicians={PREVIEW_ASSIGNABLE_TECHNICIANS}
          onClose={vi.fn()}
          onConfirm={onConfirm}
        />
      );
      fireEvent.change(screen.getByTestId("ticket-assign-select"), {
        target: { value: "tech-2" },
      });
      fireEvent.click(screen.getByTestId("ticket-assign-submit-btn"));
      await waitFor(() =>
        expect(onConfirm).toHaveBeenCalledWith({
          technicianId: "tech-2",
          reason: undefined,
        })
      );
    });

    it("opens, displays, and closes photo gallery lightbox and rejects unsafe URLs", async () => {
      const ticketWithPhotos = {
        ...PREVIEW_TICKETS[0],
        photos: [
          ...PREVIEW_TICKETS[0].photos,
          {
            id: "photo-unsafe",
            ticketId: "tck-1",
            photoUrl: "javascript:alert(1)",
            mimeType: "image/png",
            sizeBytes: 100,
            uploadedBy: { id: "tech-1", name: null },
            createdAt: "2026-12-08T09:10:00.000Z",
          },
        ],
      };

      render(<TicketDetail data={{ kind: "ready", value: ticketWithPhotos }} />);

      // Unsafe URL is blocked from rendering as an img trigger
      expect(screen.queryByTestId("ticket-photo-thumb-photo-unsafe")).toBeNull();
      expect(screen.getByTestId("ticket-photo-unsafe-photo-unsafe")).toBeDefined();

      // Open lightbox by clicking valid thumbnail
      const thumbBtn = screen.getByTestId("ticket-photo-thumb-photo-1") as HTMLButtonElement;
      thumbBtn.focus();
      fireEvent.click(thumbBtn);

      expect(screen.getByTestId("ticket-photo-lightbox")).toBeDefined();
      const fullImg = screen.getByTestId("ticket-photo-lightbox-image") as HTMLImageElement;
      expect(fullImg.getAttribute("src")).toBe(PREVIEW_TICKETS[0].photos[0].photoUrl);
      expect(fullImg.getAttribute("alt")).toContain("TCK-20261208-0001");

      // Close via accessible close button and verify Base UI finalFocus restores trigger focus
      fireEvent.click(screen.getByTestId("ticket-photo-lightbox-close"));
      await waitFor(() => expect(screen.queryByTestId("ticket-photo-lightbox")).toBeNull());
      await waitFor(() => expect(document.activeElement).toBe(thumbBtn));

      // Re-open and close via Escape key and verify focus restoration
      fireEvent.click(thumbBtn);
      expect(screen.getByTestId("ticket-photo-lightbox")).toBeDefined();
      fireEvent.keyDown(screen.getByTestId("ticket-photo-lightbox"), { key: "Escape" });
      await waitFor(() => expect(screen.queryByTestId("ticket-photo-lightbox")).toBeNull());
      await waitFor(() => expect(document.activeElement).toBe(thumbBtn));
    });

    it("unifies all unresolved HistoricalPerson fallbacks to 'اسم غير متاح'", () => {
      const unresolvedTicket = {
        ...PREVIEW_TICKETS[2],
        status: TicketStatus.CANCELLED,
        createdBy: { id: "u-1", name: null },
        cancelledBy: { id: "u-2", name: null },
        cancelledAt: "2026-12-07T14:00:00.000Z",
        cancellationReason: "سبب للاختبار",
        assignedTechnician: { id: "u-3", name: null },
        photos: [
          {
            ...PREVIEW_TICKETS[2].photos[0],
            uploadedBy: { id: "u-4", name: null },
          },
        ],
        history: [
          {
            ...PREVIEW_TICKETS[2].history[0],
            changedBy: { id: "u-5", name: null },
          },
        ],
      };

      const { rerender } = render(
        <TicketDetail data={{ kind: "ready", value: unresolvedTicket }} />
      );
      // createdBy + cancelledBy + assignedTechnician + photo.uploadedBy + history.changedBy = 5 sites
      expect(screen.getAllByText(/اسم غير متاح/).length).toBeGreaterThanOrEqual(5);
      expect(screen.queryByText(/غير محدد/)).toBeNull();

      // Also check ratedBy on COMPLETED ticket
      const unresolvedRatedTicket = {
        ...PREVIEW_TICKETS[2],
        createdBy: { id: "u-1", name: null },
        assignedTechnician: { id: "u-3", name: null },
        ratedBy: { id: "u-6", name: null },
        photos: [],
        history: [],
      };
      rerender(<TicketDetail data={{ kind: "ready", value: unresolvedRatedTicket }} />);
      expect(screen.getAllByText(/اسم غير متاح/).length).toBeGreaterThanOrEqual(3);
      expect(screen.queryByText(/غير محدد/)).toBeNull();
    });

    it("isolates per-action ActionState pending and error states on TicketDetail and dialogs", () => {
      render(
        <TicketDetail
          data={{ kind: "ready", value: PREVIEW_TICKETS[0] }}
          capabilities={{ assign: true, cancel: true, uploadPhoto: true, complete: true }}
          actions={{
            assign: { pending: true, error: null },
            cancel: { pending: false, error: "فشل إلغاء التذكرة" },
            uploadPhoto: { pending: false, error: "فشل رفع الصورة" },
          }}
          onAssign={vi.fn()}
          onCancel={vi.fn()}
          onUploadPhoto={vi.fn()}
          onComplete={vi.fn()}
        />
      );

      // Only assign is disabled due to pending; cancel and uploadPhoto remain enabled
      expect((screen.getByTestId("ticket-detail-assign-btn") as HTMLButtonElement).disabled).toBe(
        true
      );
      expect((screen.getByTestId("ticket-detail-cancel-btn") as HTMLButtonElement).disabled).toBe(
        false
      );
      expect(
        (screen.getByTestId("ticket-detail-upload-photo-btn") as HTMLButtonElement).disabled
      ).toBe(false);

      // Independent errors do not mask each other
      expect(screen.getByTestId("ticket-action-error-cancel").textContent).toContain(
        "فشل إلغاء التذكرة"
      );
      expect(screen.getByTestId("ticket-action-error-uploadPhoto").textContent).toContain(
        "فشل رفع الصورة"
      );
      expect(screen.queryByTestId("ticket-action-error-assign")).toBeNull();

      // Dialog honors action.pending & action.error
      render(
        <TicketCancelDialog
          isOpen={true}
          ticket={PREVIEW_TICKETS[0]}
          action={{ pending: true, error: "خطأ الخادم في الإلغاء" }}
          onClose={vi.fn()}
          onConfirm={vi.fn(async () => {})}
        />
      );
      expect((screen.getByTestId("ticket-cancel-submit-btn") as HTMLButtonElement).disabled).toBe(
        true
      );
      expect(screen.getByTestId("ticket-cancel-error").textContent).toContain(
        "خطأ الخادم في الإلغاء"
      );
    });

    it("surfaces HTTP 409 ActionState.conflict distinctly and prioritizes it over generic errors", () => {
      render(
        <TicketDetail
          data={{ kind: "ready", value: PREVIEW_TICKETS[0] }}
          capabilities={{ assign: true, cancel: true }}
          actions={{
            assign: {
              pending: false,
              conflict: "تم تعيين التذكرة بالفعل لفني آخر",
              error: "خطأ عام لا يجب ظهوره",
            },
            cancel: {
              pending: false,
              conflict: "   ",
              error: "فشل إلغاء التذكرة",
            },
          }}
          onAssign={vi.fn()}
          onCancel={vi.fn()}
        />
      );

      const assignConflict = screen.getByTestId("ticket-action-conflict-assign");
      expect(assignConflict.getAttribute("data-variant")).toBe("conflict");
      expect(assignConflict.textContent).toContain("تم تعيين التذكرة بالفعل لفني آخر");
      expect(assignConflict.textContent).not.toContain("خطأ عام لا يجب ظهوره");
      expect(screen.queryByTestId("ticket-action-error-assign")).toBeNull();

      // Whitespace conflict falls back cleanly to standard error banner
      const cancelError = screen.getByTestId("ticket-action-error-cancel");
      expect(cancelError.getAttribute("data-variant")).toBe("error");
      expect(cancelError.textContent).toContain("فشل إلغاء التذكرة");

      // Form and action dialogs also prioritize conflict over error
      render(
        <TicketForm
          isOpen={true}
          customers={PREVIEW_CUSTOMERS}
          action={{ pending: false, conflict: "تعارض إنشاء التذكرة", error: "خطأ إنشاء" }}
          onClose={vi.fn()}
          onSubmit={vi.fn(async () => {})}
        />
      );
      const formBanner = screen.getByTestId("ticket-form-error");
      expect(formBanner.getAttribute("data-variant")).toBe("conflict");
      expect(formBanner.textContent).toContain("تعارض إنشاء التذكرة");
      expect(formBanner.textContent).not.toContain("خطأ إنشاء");

      render(
        <TicketAssignDialog
          isOpen={true}
          ticket={PREVIEW_TICKETS[1]}
          technicians={PREVIEW_ASSIGNABLE_TECHNICIANS}
          action={{ pending: false, conflict: "تعارض تعيين الفني", error: "خطأ تعيين" }}
          onClose={vi.fn()}
          onConfirm={vi.fn(async () => {})}
        />
      );
      const assignDialogBanner = screen.getByTestId("ticket-assign-error");
      expect(assignDialogBanner.getAttribute("data-variant")).toBe("conflict");
      expect(assignDialogBanner.textContent).toContain("تعارض تعيين الفني");
      expect(assignDialogBanner.textContent).not.toContain("خطأ تعيين");
    });

    it("resets TicketForm and action dialogs across close/reopen and ticket switches without external keys", async () => {
      // 1. TicketForm resets on close/reopen and preserves input across ordinary rerenders
      const { rerender: rerenderForm, unmount: unmountForm } = render(
        <TicketForm
          isOpen={true}
          customers={PREVIEW_CUSTOMERS}
          onClose={vi.fn()}
          onSubmit={vi.fn(async () => {})}
        />
      );
      fireEvent.change(screen.getByTestId("ticket-description-input"), {
        target: { value: "وصف مؤقت قبل الإغلاق" },
      });
      rerenderForm(
        <TicketForm
          isOpen={true}
          customers={PREVIEW_CUSTOMERS}
          action={{ pending: false, error: null, conflict: "تعارض مؤقت" }}
          onClose={vi.fn()}
          onSubmit={vi.fn(async () => {})}
        />
      );
      expect((screen.getByTestId("ticket-description-input") as HTMLTextAreaElement).value).toBe(
        "وصف مؤقت قبل الإغلاق"
      );
      rerenderForm(
        <TicketForm
          isOpen={false}
          customers={PREVIEW_CUSTOMERS}
          onClose={vi.fn()}
          onSubmit={vi.fn(async () => {})}
        />
      );
      rerenderForm(
        <TicketForm
          isOpen={true}
          customers={PREVIEW_CUSTOMERS}
          onClose={vi.fn()}
          onSubmit={vi.fn(async () => {})}
        />
      );
      expect((screen.getByTestId("ticket-description-input") as HTMLTextAreaElement).value).toBe(
        ""
      );
      unmountForm();

      // 2. TicketCancelDialog resets on ticket switch and close/reopen
      const { rerender: rerenderCancel, unmount: unmountCancel } = render(
        <TicketCancelDialog
          isOpen={true}
          ticket={PREVIEW_TICKETS[0]}
          onClose={vi.fn()}
          onConfirm={vi.fn(async () => {})}
        />
      );
      fireEvent.change(screen.getByTestId("ticket-cancel-reason-input"), {
        target: { value: "سبب قديم" },
      });
      rerenderCancel(
        <TicketCancelDialog
          isOpen={true}
          ticket={PREVIEW_TICKETS[1]}
          onClose={vi.fn()}
          onConfirm={vi.fn(async () => {})}
        />
      );
      expect((screen.getByTestId("ticket-cancel-reason-input") as HTMLTextAreaElement).value).toBe(
        ""
      );
      unmountCancel();

      // 3. TicketAssignDialog resets on ticket switch
      const { rerender: rerenderAssign, unmount: unmountAssign } = render(
        <TicketAssignDialog
          isOpen={true}
          ticket={PREVIEW_TICKETS[0]}
          technicians={PREVIEW_ASSIGNABLE_TECHNICIANS}
          onClose={vi.fn()}
          onConfirm={vi.fn(async () => {})}
        />
      );
      fireEvent.change(screen.getByTestId("ticket-assign-reason-input"), {
        target: { value: "ملاحظة قديمة" },
      });
      rerenderAssign(
        <TicketAssignDialog
          isOpen={true}
          ticket={PREVIEW_TICKETS[1]}
          technicians={PREVIEW_ASSIGNABLE_TECHNICIANS}
          onClose={vi.fn()}
          onConfirm={vi.fn(async () => {})}
        />
      );
      expect((screen.getByTestId("ticket-assign-reason-input") as HTMLTextAreaElement).value).toBe(
        ""
      );
      expect((screen.getByTestId("ticket-assign-select") as HTMLSelectElement).value).toBe("");
      unmountAssign();

      // 4. TicketRatingDialog resets on ticket switch
      const { rerender: rerenderRating, unmount: unmountRating } = render(
        <TicketRatingDialog
          isOpen={true}
          ticket={{ ...PREVIEW_TICKETS[2], customerRating: null, ratingFeedback: null }}
          onClose={vi.fn()}
          onConfirm={vi.fn(async () => {})}
        />
      );
      fireEvent.click(screen.getByTestId("ticket-rating-star-5"));
      fireEvent.change(screen.getByTestId("ticket-rating-feedback-input"), {
        target: { value: "تعليق قديم" },
      });
      rerenderRating(
        <TicketRatingDialog
          isOpen={true}
          ticket={{
            ...PREVIEW_TICKETS[2],
            id: "tck-other",
            customerRating: null,
            ratingFeedback: null,
          }}
          onClose={vi.fn()}
          onConfirm={vi.fn(async () => {})}
        />
      );
      expect(
        (screen.getByTestId("ticket-rating-feedback-input") as HTMLTextAreaElement).value
      ).toBe("");
      expect(screen.getByTestId("ticket-rating-star-5").getAttribute("aria-checked")).toBe("false");
      unmountRating();

      // 5. TicketPhotoUploadDialog clears validation error and selected file on ticket switch
      const { rerender: rerenderPhoto } = render(
        <TicketPhotoUploadDialog
          isOpen={true}
          ticket={PREVIEW_TICKETS[0]}
          onClose={vi.fn()}
          onUpload={vi.fn(async () => {})}
        />
      );
      fireEvent.click(screen.getByTestId("ticket-photo-submit-btn"));
      expect(screen.getByTestId("ticket-photo-error")).toBeDefined();
      rerenderPhoto(
        <TicketPhotoUploadDialog
          isOpen={true}
          ticket={PREVIEW_TICKETS[1]}
          onClose={vi.fn()}
          onUpload={vi.fn(async () => {})}
        />
      );
      expect(screen.queryByTestId("ticket-photo-error")).toBeNull();
    });

    it("enforces CS rating visibility by role, ticket status, capability, and existing rating", async () => {
      const unratedCompleted = {
        ...PREVIEW_TICKETS[2],
        customerRating: null,
        ratingFeedback: null,
        ratedBy: null,
        ratedAt: null,
      };
      const onRate = vi.fn();

      // ADMIN on COMPLETED unrated ticket -> visible & clickable
      const { rerender } = render(
        <TicketDetail
          data={{ kind: "ready", value: unratedCompleted }}
          capabilities={getProposedTicketCapabilities(Role.ADMIN)}
          onRate={onRate}
        />
      );
      fireEvent.click(screen.getByTestId("ticket-detail-rate-btn"));
      expect(onRate).toHaveBeenCalledTimes(1);

      // CS on COMPLETED unrated ticket -> visible & clickable
      rerender(
        <TicketDetail
          data={{ kind: "ready", value: unratedCompleted }}
          capabilities={getProposedTicketCapabilities(Role.CS)}
          onRate={onRate}
        />
      );
      fireEvent.click(screen.getByTestId("ticket-detail-rate-btn"));
      expect(onRate).toHaveBeenCalledTimes(2);

      // TECHNICIAN on COMPLETED unrated ticket -> hidden
      rerender(
        <TicketDetail
          data={{ kind: "ready", value: unratedCompleted }}
          capabilities={getProposedTicketCapabilities(Role.TECHNICIAN)}
          onRate={onRate}
        />
      );
      expect(screen.queryByTestId("ticket-detail-rate-btn")).toBeNull();

      // WAREHOUSE_STAFF on COMPLETED unrated ticket -> hidden
      rerender(
        <TicketDetail
          data={{ kind: "ready", value: unratedCompleted }}
          capabilities={getProposedTicketCapabilities(Role.WAREHOUSE_STAFF)}
          onRate={onRate}
        />
      );
      expect(screen.queryByTestId("ticket-detail-rate-btn")).toBeNull();

      // Non-COMPLETED statuses -> hidden even for ADMIN/CS
      for (const nonCompletedTicket of [
        PREVIEW_TICKETS[0], // IN_PROGRESS
        PREVIEW_TICKETS[1], // PENDING
        PREVIEW_TICKETS[3], // CANCELLED
        PREVIEW_TICKETS[4], // ASSIGNED
      ]) {
        rerender(
          <TicketDetail
            data={{ kind: "ready", value: nonCompletedTicket }}
            capabilities={getProposedTicketCapabilities(Role.CS)}
            onRate={onRate}
          />
        );
        expect(screen.queryByTestId("ticket-detail-rate-btn")).toBeNull();
      }

      // Missing capabilities or callback -> hidden
      rerender(<TicketDetail data={{ kind: "ready", value: unratedCompleted }} onRate={onRate} />);
      expect(screen.queryByTestId("ticket-detail-rate-btn")).toBeNull();

      rerender(
        <TicketDetail
          data={{ kind: "ready", value: unratedCompleted }}
          capabilities={getProposedTicketCapabilities(Role.CS)}
        />
      );
      expect(screen.queryByTestId("ticket-detail-rate-btn")).toBeNull();

      // Already-rated COMPLETED ticket -> button hidden, rating card visible
      rerender(
        <TicketDetail
          data={{ kind: "ready", value: PREVIEW_TICKETS[2] }}
          capabilities={getProposedTicketCapabilities(Role.CS)}
          onRate={onRate}
        />
      );
      expect(screen.queryByTestId("ticket-detail-rate-btn")).toBeNull();
      expect(screen.getByTestId("ticket-rating-card").textContent).toContain("5 / 5");

      // TicketRatingDialog blocks rating on non-COMPLETED ticket
      const onConfirm = vi.fn(async () => {});
      render(
        <TicketRatingDialog
          isOpen={true}
          ticket={PREVIEW_TICKETS[0]}
          onClose={vi.fn()}
          onConfirm={onConfirm}
        />
      );
      expect((screen.getByTestId("ticket-rating-submit-btn") as HTMLButtonElement).disabled).toBe(
        true
      );
    });
  });

  describe("TicketsPreviewWorkspace Integration (Date Range & IN_PROGRESS Reassignment)", () => {
    it("filters preview tickets by date range, handles invalid ranges, resets, and reassigns IN_PROGRESS", async () => {
      render(<TicketsPreviewWorkspace />);

      // Initially all 5 preview tickets are shown
      expect(screen.getByText("TCK-20261208-0001")).toBeDefined();
      expect(screen.getByText("TCK-20261207-0014")).toBeDefined();
      expect(screen.getByText("TCK-20261206-0009")).toBeDefined();

      // Filter strictly to 2026-12-07 (inclusive boundaries)
      fireEvent.change(screen.getByTestId("ticket-filter-from"), {
        target: { value: "2026-12-07" },
      });
      fireEvent.change(screen.getByTestId("ticket-filter-to"), {
        target: { value: "2026-12-07" },
      });

      expect(screen.getByText("TCK-20261207-0014")).toBeDefined();
      expect(screen.queryByText("TCK-20261208-0001")).toBeNull();
      expect(screen.queryByText("TCK-20261206-0009")).toBeNull();

      // Invalid range (from > to) displays error alert
      fireEvent.change(screen.getByTestId("ticket-filter-from"), {
        target: { value: "2026-12-09" },
      });
      expect(screen.getByTestId("ticket-filter-date-error")).toBeDefined();

      // Reset filters restores all preview tickets
      fireEvent.click(screen.getByTestId("ticket-filters-reset"));
      expect(screen.getByText("TCK-20261208-0001")).toBeDefined();
      expect(screen.getByText("TCK-20261206-0009")).toBeDefined();

      // Open IN_PROGRESS ticket detail and reassign technician
      fireEvent.click(screen.getByTestId("ticket-open-tck-1"));
      expect(screen.getByTestId("ticket-detail-view")).toBeDefined();
      fireEvent.click(screen.getByTestId("ticket-detail-assign-btn"));
      expect(screen.getByTestId("ticket-assign-dialog")).toBeDefined();
      fireEvent.change(screen.getByTestId("ticket-assign-select"), {
        target: { value: "tech-2" },
      });
      fireEvent.click(screen.getByTestId("ticket-assign-submit-btn"));

      await waitFor(() => expect(screen.queryByTestId("ticket-assign-dialog")).toBeNull());
      expect(screen.getByText("كريم طارق إبراهيم")).toBeDefined();
    });

    it("resets pagination to page 1 when date range filters change", async () => {
      render(<TicketsPreviewWorkspace />);

      // Create 6 tickets so total reaches 11 (2 pages at pageSize=10)
      for (let i = 1; i <= 6; i += 1) {
        fireEvent.click(screen.getByTestId("ticket-create-open-btn"));
        fireEvent.change(screen.getByTestId("ticket-customer-select"), {
          target: { value: PREVIEW_CUSTOMERS[0].id },
        });
        fireEvent.change(screen.getByTestId("ticket-description-input"), {
          target: { value: `تذكرة اختبار ترقيم الصفحات رقم ${i}` },
        });
        fireEvent.click(screen.getByTestId("ticket-form-submit-btn"));
        await waitFor(() => expect(screen.queryByTestId("ticket-form-dialog")).toBeNull());
      }

      expect(screen.getByText(/صفحة 1 من 2/)).toBeDefined();
      fireEvent.click(screen.getByRole("button", { name: /التالي/ }));
      expect(screen.getByText(/صفحة 2 من 2/)).toBeDefined();

      // Changing date filter resets pagination back to page 1
      fireEvent.change(screen.getByTestId("ticket-filter-from"), {
        target: { value: "2026-12-06" },
      });
      expect(screen.getByText(/صفحة 1 من 2/)).toBeDefined();
    });

    it("clears assignedIp while preserving assignedRouter custody when cancelling in preview workspace", async () => {
      render(<TicketsPreviewWorkspace />);

      // Open tck-1 (IN_PROGRESS with RESERVED IP 192.168.100.24 and router SN-FH-2026-0091)
      fireEvent.click(screen.getByTestId("ticket-open-tck-1"));
      expect(screen.getByText("192.168.100.24")).toBeDefined();
      expect(screen.getByText("SN-FH-2026-0091")).toBeDefined();

      fireEvent.click(screen.getByTestId("ticket-detail-cancel-btn"));
      expect(screen.getByTestId("ticket-cancel-ip-warning")).toBeDefined();

      fireEvent.change(screen.getByTestId("ticket-cancel-reason-input"), {
        target: { value: "إلغاء بطلب العميل" },
      });
      fireEvent.click(screen.getByTestId("ticket-cancel-submit-btn"));

      await waitFor(() => expect(screen.queryByTestId("ticket-cancel-dialog")).toBeNull());
      expect(screen.getByTestId("ticket-cancelled-banner")).toBeDefined();
      // IP released, router custody preserved
      expect(screen.queryByText("192.168.100.24")).toBeNull();
      expect(screen.getByText("SN-FH-2026-0091")).toBeDefined();
    });

    it("preserves ticket form values and selects newly created customer during quick-create", async () => {
      render(<TicketsPreviewWorkspace />);

      fireEvent.click(screen.getByTestId("ticket-create-open-btn"));
      fireEvent.change(screen.getByTestId("ticket-type-select"), {
        target: { value: TicketType.TECHNICAL_ISSUE },
      });
      fireEvent.change(screen.getByTestId("ticket-priority-select"), {
        target: { value: TicketPriority.URGENT },
      });
      fireEvent.change(screen.getByTestId("ticket-description-input"), {
        target: { value: "عطل عاجل في خط عميل جديد تم إنشاؤه أثناء فتح التذكرة" },
      });

      // Open quick-create customer stub dialog
      fireEvent.click(screen.getByTestId("ticket-quick-create-customer-btn"));
      expect(screen.getByTestId("customer-form-dialog")).toBeDefined();
      expect(screen.queryByText(/الرقم القومي/)).toBeNull();
      expect(screen.queryByTestId("customer-status-select")).toBeNull();

      fireEvent.change(screen.getByTestId("customer-name-input"), {
        target: { value: "عميل سريع الاختبار" },
      });
      fireEvent.change(screen.getByTestId("customer-phone-input"), {
        target: { value: "01055443322" },
      });
      fireEvent.change(screen.getByTestId("customer-address-input"), {
        target: { value: "الجيزة - المهندسين - شارع جامعة الدول" },
      });
      fireEvent.click(screen.getByTestId("customer-form-submit-btn"));

      await waitFor(() => expect(screen.queryByTestId("customer-form-dialog")).toBeNull());

      // Ticket form stays open with all typed values preserved AND new customer selected
      expect((screen.getByTestId("ticket-type-select") as HTMLSelectElement).value).toBe(
        TicketType.TECHNICAL_ISSUE
      );
      expect((screen.getByTestId("ticket-priority-select") as HTMLSelectElement).value).toBe(
        TicketPriority.URGENT
      );
      expect((screen.getByTestId("ticket-description-input") as HTMLTextAreaElement).value).toBe(
        "عطل عاجل في خط عميل جديد تم إنشاؤه أثناء فتح التذكرة"
      );
      const customerSelect = screen.getByTestId("ticket-customer-select") as HTMLSelectElement;
      const selectedOption = customerSelect.options[customerSelect.selectedIndex];
      expect(selectedOption.textContent).toContain("عميل سريع الاختبار");
    });
  });
});
