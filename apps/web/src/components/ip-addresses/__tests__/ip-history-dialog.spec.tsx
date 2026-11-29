import { describe, it, expect, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { IpHistoryDialog } from "../ip-history-dialog";
import type { IpHistoryDto } from "@alfahd/types";

describe("IpHistoryDialog Component (Task B6)", () => {
  const mockHistoryItems: IpHistoryDto[] = [
    {
      id: "hist-1",
      ipId: "ip-1",
      action: "CREATE",
      fromStatus: "FREE",
      toStatus: "FREE",
      reason: "Initial registration",
      actorId: "admin-user",
      createdAt: "2026-01-01T10:00:00Z",
    },
    {
      id: "hist-2",
      ipId: "ip-1",
      action: "RESERVE",
      fromStatus: "FREE",
      toStatus: "RESERVED",
      reason: "Reserved for testing",
      actorId: "admin-user",
      createdAt: "2026-01-02T10:00:00Z",
    },
  ];

  it("returns null when isOpen is false", () => {
    const html = renderToStaticMarkup(
      <IpHistoryDialog
        isOpen={false}
        onClose={vi.fn()}
        ipAddress="192.168.1.50"
        history={[]}
      />
    );
    expect(html).toBe("");
  });

  it("renders audit ledger with action badges and transition details", () => {
    const html = renderToStaticMarkup(
      <IpHistoryDialog
        isOpen={true}
        onClose={vi.fn()}
        ipAddress="192.168.1.50"
        history={mockHistoryItems}
      />
    );

    expect(html).toContain("ip-history-dialog");
    expect(html).toContain("192.168.1.50");
    expect(html).toContain("إنشاء (CREATE)");
    expect(html).toContain("حجز (RESERVE)");
    expect(html).toContain("admin-user");
  });

  it("renders loading state", () => {
    const html = renderToStaticMarkup(
      <IpHistoryDialog
        isOpen={true}
        onClose={vi.fn()}
        ipAddress="192.168.1.50"
        history={[]}
        isLoading={true}
      />
    );

    expect(html).toContain("ip-history-loading");
    expect(html).toContain("جاري تحميل سجل العمليات...");
  });

  it("renders error state", () => {
    const html = renderToStaticMarkup(
      <IpHistoryDialog
        isOpen={true}
        onClose={vi.fn()}
        ipAddress="192.168.1.50"
        history={[]}
        isError={true}
        error="تعذر جلب السجل"
      />
    );

    expect(html).toContain("تعذر جلب السجل");
  });
});
