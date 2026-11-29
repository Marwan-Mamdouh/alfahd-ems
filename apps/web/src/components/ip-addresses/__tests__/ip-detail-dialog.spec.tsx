import { describe, it, expect, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { IpStatus } from "@alfahd/types";
import { IpDetailDialog } from "../ip-detail-dialog";
import type { IpAddressRow } from "../types";

describe("IpDetailDialog Component (Issue #87)", () => {
  const sampleIp: IpAddressRow = {
    id: "ip-1",
    address: "192.168.1.50",
    status: IpStatus.RESERVED,
    isArchived: false,
    customerId: "cust-42",
    notes: "Full untruncated operational note for VIP customer",
    createdAt: "2026-01-01T10:00:00Z",
    updatedAt: "2026-01-05T14:30:00Z",
  };

  it("returns null when isOpen is false", () => {
    const html = renderToStaticMarkup(
      <IpDetailDialog isOpen={false} onClose={vi.fn()} ip={sampleIp} />
    );
    expect(html).toBe("");
  });

  it("renders IP address, badges, customerId, timestamps, and full notes", () => {
    const html = renderToStaticMarkup(
      <IpDetailDialog isOpen={true} onClose={vi.fn()} ip={sampleIp} />
    );

    expect(html).toContain("ip-detail-dialog");
    expect(html).toContain("192.168.1.50");
    expect(html).toContain("cust-42");
    expect(html).toContain("Full untruncated operational note for VIP customer");
    expect(html).toContain("محجوز (RESERVED)");
    expect(html).toContain("نشط");
  });

  it("renders loading and error states cleanly", () => {
    const loadingHtml = renderToStaticMarkup(
      <IpDetailDialog isOpen={true} onClose={vi.fn()} ip={null} isLoading={true} />
    );
    expect(loadingHtml).toContain("ip-detail-loading");

    const errorHtml = renderToStaticMarkup(
      <IpDetailDialog
        isOpen={true}
        onClose={vi.fn()}
        ip={null}
        isError={true}
        error="تعذر جلب التفاصيل"
      />
    );
    expect(errorHtml).toContain("ip-detail-error");
    expect(errorHtml).toContain("تعذر جلب التفاصيل");
  });
});
