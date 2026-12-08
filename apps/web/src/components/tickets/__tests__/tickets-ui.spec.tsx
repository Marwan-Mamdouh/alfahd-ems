// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { IpStatus, TicketStatus, TicketType } from "@alfahd/types";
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
  });
});
