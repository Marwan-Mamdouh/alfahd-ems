import { expect, test } from "@playwright/test";
import { loginAs, SEEDED_ACCOUNTS } from "./helpers";

function createUniqueSubnetPrefix(): { oct2: number; oct3Base: number } {
  const now = Date.now();
  const oct2 = 16 + (Math.floor(now / 1000) % 200);
  const oct3Base = (now % 200) + 1;
  return { oct2, oct3Base };
}

test.describe("Phase 2 IPv4 Pool Flow: CRUD, Lifecycle, Conflict/No-Retry & 1000+ Row CSV Import", () => {
  test("ADMIN performs IPv4 lifecycle, verifies duplicate conflict sends single request, and imports 1005-row CSV", async ({
    page,
  }) => {
    const { oct2, oct3Base } = createUniqueSubnetPrefix();
    const singleIp = `10.${oct2}.${oct3Base}.250`;

    await loginAs(page, SEEDED_ACCOUNTS.ADMIN);
    await page.goto("/ip-management");
    await expect(page.getByTestId("ip-management-page")).toBeVisible();

    // 1. Create single IPv4
    await page.getByTestId("ip-create-open-btn").click();
    await page.locator("#ip-address-input").fill(singleIp);
    await page.locator("#ip-notes-input").fill("X1 single IP test");
    await page.getByTestId("ip-form-submit-btn").click();
    await expect(page.getByTestId("ip-page-notification")).toContainText(singleIp);

    // Search for the created IP to isolate its row
    await page.getByTestId("ip-search-input").fill(singleIp);
    await expect(page.getByTestId("ip-table").getByText(singleIp)).toBeVisible();

    // Edit IPv4 notes
    await page.getByRole("button", { name: "تعديل الملاحظات" }).first().click();
    await page.locator("#ip-notes-input").fill("X1 updated IP notes");
    await page.getByTestId("ip-form-submit-btn").click();
    await expect(page.getByTestId("ip-table").getByText("X1 updated IP notes")).toBeVisible();

    // 2. Duplicate conflict + verify NO blind mutation retries (exactly 1 POST)
    let postCount = 0;
    const onRequest = (req: { method: () => string; url: () => string }) => {
      if (req.method() === "POST" && req.url().endsWith("/api/ip-addresses")) {
        postCount += 1;
      }
    };
    page.on("request", onRequest);

    await page.getByTestId("ip-create-open-btn").click();
    await page.locator("#ip-address-input").fill(singleIp);
    await page.getByTestId("ip-form-submit-btn").click();
    await expect(page.getByTestId("ip-form-error")).toBeVisible();
    await page.waitForTimeout(400);
    expect(postCount).toBe(1);
    page.off("request", onRequest);
    await page.getByTestId("ip-form-close-btn").click();

    // 3. Reserve -> Release -> Archive -> Unarchive -> History
    await page.getByRole("button", { name: /^حجز$/ }).first().click();
    await page.getByTestId("action-confirm-btn").click();
    await expect(page.getByTestId("ip-page-notification")).toContainText("تم حجز العنوان");

    await page
      .getByRole("button", { name: /^تحرير$/ })
      .first()
      .click();
    await page.getByTestId("action-confirm-btn").click();
    await expect(page.getByTestId("ip-page-notification")).toContainText("تم تحرير العنوان");

    await page
      .getByRole("button", { name: /^أرشفة$/ })
      .first()
      .click();
    await page.getByTestId("action-confirm-btn").click();
    await expect(page.getByTestId("ip-page-notification")).toContainText("تم أرشفة العنوان");

    // Switch filter to "الجميع" so archived IP stays visible
    await page.getByTestId("filter-archived-all").click();
    await page
      .getByRole("button", { name: /^إلغاء الأرشفة$/ })
      .first()
      .click();
    await page.getByTestId("action-confirm-btn").click();
    await expect(page.getByTestId("ip-page-notification")).toContainText("تم إلغاء أرشفة العنوان");

    // View audit history
    await page.getByRole("button", { name: "عرض سجل العمليات" }).first().click();
    await expect(page.getByTestId("ip-history-dialog")).toBeVisible();
    await page.keyboard.press("Escape");

    // 4. 1000+ row CSV import (1000 valid unique + 3 duplicates + 2 invalid = 1005 data rows)
    const lines = ["address,notes"];
    let validCount = 0;
    for (let third = 1; third <= 5 && validCount < 1000; third++) {
      const oct3 = ((oct3Base + third) % 250) + 1;
      for (let host = 1; host <= 250 && validCount < 1000; host++) {
        lines.push(`10.${oct2}.${oct3}.${host},X1-batch-${validCount + 1}`);
        validCount++;
      }
    }
    // 3 duplicates (1 already in DB + 2 duplicates of rows in this CSV)
    lines.push(`${singleIp},dup-existing`);
    lines.push(`10.${oct2}.${((oct3Base + 1) % 250) + 1}.1,dup-in-csv-1`);
    lines.push(`10.${oct2}.${((oct3Base + 1) % 250) + 1}.2,dup-in-csv-2`);
    // 2 invalid IPv4 rows (out-of-range octet & CIDR notation)
    lines.push("999.999.999.999,invalid-octet");
    lines.push("10.0.0.0/24,invalid-cidr");

    const csvBuffer = Buffer.from(lines.join("\n"), "utf-8");

    await page.getByTestId("ip-import-open-btn").click();
    const csvInput = page.locator('input[type="file"][accept*=".csv"]');
    await csvInput.setInputFiles({
      name: `x1-bulk-${oct2}-${oct3Base}.csv`,
      mimeType: "text/csv",
      buffer: csvBuffer,
    });

    await page.getByTestId("ip-import-submit-btn").click();

    const summaryRoot = page.getByTestId("ip-import-results");
    await expect(summaryRoot).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("ip-import-stat-inserted")).toContainText("1000");
    await expect(page.getByTestId("ip-import-stat-skipped")).toContainText("3");
    await expect(page.getByTestId("ip-import-stat-errors")).toContainText("2");
  });
});
