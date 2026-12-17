// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { IpStatus, TicketPriority, TicketStatus, TicketType } from "@alfahd/types";
import {
  PREVIEW_CUSTOMERS,
  PREVIEW_TECHNICIANS,
  PREVIEW_TICKETS,
} from "@/phase3-proposal/fixtures";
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
  });

  describe("TicketFilters", () => {
    it("updates search, status, type, priority, and resets filters", () => {
      const onFilterChange = vi.fn();
      const onReset = vi.fn();

      render(
        <TicketFilters
          filter={{ status: TicketStatus.PENDING }}
          technicians={PREVIEW_TECHNICIANS.map((t) => ({ id: t.id, name: t.name }))}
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
          technicians={PREVIEW_TECHNICIANS.map((t) => ({ id: t.id, name: t.name }))}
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
          technicians={PREVIEW_TECHNICIANS.map((t) => ({ id: t.id, name: t.name }))}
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

    it("auto-defaults priority by ticket type, preserves manual override, and respects edit priority", async () => {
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
      unmountInitial();

      // Editing existing ticket does not overwrite persisted priority
      const onEditSubmit = vi.fn(async () => {});
      render(
        <TicketForm
          isOpen={true}
          mode="edit"
          customers={PREVIEW_CUSTOMERS}
          initialValues={{
            customerId: PREVIEW_CUSTOMERS[0].id,
            type: TicketType.TECHNICAL_ISSUE,
            priority: TicketPriority.LOW,
            description: "تذكرة قائمة بأولوية منخفضة محفوظة",
          }}
          onClose={vi.fn()}
          onSubmit={onEditSubmit}
        />
      );

      expect((screen.getByTestId("ticket-priority-select") as HTMLSelectElement).value).toBe(
        TicketPriority.LOW
      );
      fireEvent.change(screen.getByTestId("ticket-type-select"), {
        target: { value: TicketType.MAINTENANCE },
      });
      expect((screen.getByTestId("ticket-priority-select") as HTMLSelectElement).value).toBe(
        TicketPriority.LOW
      );

      fireEvent.click(screen.getByTestId("ticket-form-submit-btn"));
      await waitFor(() =>
        expect(onEditSubmit).toHaveBeenCalledWith({
          customerId: PREVIEW_CUSTOMERS[0].id,
          type: TicketType.MAINTENANCE,
          priority: TicketPriority.LOW,
          description: "تذكرة قائمة بأولوية منخفضة محفوظة",
        })
      );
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
      const completeBtn = screen.getByTestId("ticket-detail-complete-btn") as HTMLButtonElement;
      expect(completeBtn.disabled).toBe(true);
      expect(screen.getByTestId("ticket-history-timeline")).toBeDefined();
      expect(screen.getByTestId("ticket-ip-extension-card")).toBeDefined();
      expect(screen.getByTestId("status-badge-free")).toBeDefined();
    });

    it("reuses Phase 2 IP badges inside TicketIpExtensionCard", () => {
      render(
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
    });

    it("excludes ON_LEAVE and INACTIVE technicians in TicketAssignDialog", async () => {
      const onConfirm = vi.fn(async () => {});

      render(
        <TicketAssignDialog
          isOpen={true}
          ticket={PREVIEW_TICKETS[1]}
          technicians={PREVIEW_TECHNICIANS}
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
      fireEvent.click(screen.getByTestId("ticket-assign-submit-btn"));
      await waitFor(() =>
        expect(onConfirm).toHaveBeenCalledWith({
          technicianId: "tech-1",
          notes: undefined,
        })
      );
    });

    it("requires non-blank reason in TicketCancelDialog", async () => {
      const onConfirm = vi.fn(async () => {});

      render(
        <TicketCancelDialog
          isOpen={true}
          ticket={PREVIEW_TICKETS[0]}
          onClose={vi.fn()}
          onConfirm={onConfirm}
        />
      );

      fireEvent.click(screen.getByTestId("ticket-cancel-submit-btn"));
      expect(screen.getByTestId("ticket-cancel-error")).toBeDefined();
      expect(onConfirm).not.toHaveBeenCalled();

      fireEvent.change(screen.getByTestId("ticket-cancel-reason-input"), {
        target: { value: "إلغاء بناءً على طلب المشترك" },
      });
      fireEvent.click(screen.getByTestId("ticket-cancel-submit-btn"));
      await waitFor(() =>
        expect(onConfirm).toHaveBeenCalledWith({
          reason: "إلغاء بناءً على طلب المشترك",
        })
      );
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

      // 6. TicketAssignDialog submits approved payload for IN_PROGRESS ticket with active tech
      const onConfirm = vi.fn(async () => {});
      render(
        <TicketAssignDialog
          isOpen={true}
          ticket={inProgressTicket}
          technicians={PREVIEW_TECHNICIANS}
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
          notes: undefined,
        })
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
  });
});
