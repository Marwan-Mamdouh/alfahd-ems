import { expect, test } from "@playwright/test";
import { createRunTag, loginAs, readDownloadedWorkbook, SEEDED_ACCOUNTS } from "./helpers";

test.describe("Phase 2 Supply Flow: Warehouses, Products/Stock, Serialized Routers & Workbook Exports", () => {
  test("ADMIN runs warehouse, generic inventory, router onboarding/assignment/repair, and mixed/empty router exports", async ({
    page,
  }) => {
    const tag = createRunTag();
    const whName = `مخزن رئيسي ${tag}`;
    const whEditedName = `مخزن محدث ${tag}`;
    const emptyWhName = `مخزن فارغ ${tag}`;
    const genericName = `كابل فايبر ${tag}`;
    const genericSku = `X1-CBL-${tag}`;
    const routerProductName = `راوتر فايبر ${tag}`;
    const routerSku = `X1-RTR-${tag}`;
    const routerSerial = `SN-${tag}-001`;
    const techName = `فني اختبار ${tag}`;
    const techEmail = `x1.tech.${tag.toLowerCase()}@alfahd.invalid`;

    await loginAs(page, SEEDED_ACCOUNTS.ADMIN);

    // 1. Create and edit disposable warehouses via /warehouses UI
    await page.goto("/warehouses");
    await page.getByRole("button", { name: /إضافة مخزن جديد/ }).click();
    await page.locator("#warehouse-name").fill(whName);
    await page.locator("#warehouse-address").fill("الجيزة - شارع الهرم");
    await page.locator("#warehouse-latitude").fill("30.0131");
    await page.locator("#warehouse-longitude").fill("31.2089");
    await page.locator("#warehouse-geofence").fill("200");
    await page.getByRole("button", { name: "إضافة المخزن" }).click();
    await page.getByRole("searchbox", { name: "البحث في المخازن" }).fill(whName);
    await expect(page.getByText(whName)).toBeVisible();

    // Edit warehouse
    await page.getByRole("button", { name: `تعديل بيانات ${whName}` }).click();
    await page.locator("#warehouse-name").fill(whEditedName);
    await page.getByRole("button", { name: "حفظ التعديلات" }).click();
    await page.getByRole("searchbox", { name: "البحث في المخازن" }).fill(whEditedName);
    await expect(page.getByText(whEditedName)).toBeVisible();

    // Open warehouse detail view and navigate back
    await page.getByRole("button", { name: `عرض تفاصيل ${whEditedName}` }).click();
    await expect(page.getByRole("button", { name: /الرجوع|العودة/ })).toBeVisible();
    await page.getByRole("button", { name: /الرجوع|العودة/ }).click();

    // Create an empty warehouse for empty router report download verification
    await page.getByRole("button", { name: /إضافة مخزن جديد/ }).click();
    await page.locator("#warehouse-name").fill(emptyWhName);
    await page.locator("#warehouse-address").fill("المعادي - فارغ");
    await page.locator("#warehouse-latitude").fill("29.9602");
    await page.locator("#warehouse-longitude").fill("31.2569");
    await page.locator("#warehouse-geofence").fill("150");
    await page.getByRole("button", { name: "إضافة المخزن" }).click();
    await page.getByRole("searchbox", { name: "البحث في المخازن" }).fill(emptyWhName);
    await expect(page.getByText(emptyWhName)).toBeVisible();

    // Verify UI empty state for unmatched warehouse search, then clear
    await page.getByRole("searchbox", { name: "البحث في المخازن" }).fill(`NONEXISTENT-${tag}`);
    await expect(page.getByText("لا توجد مخازن")).toBeVisible();
    await page.getByRole("searchbox", { name: "البحث في المخازن" }).fill("");

    // Ensure at least one active technician exists for assignment/outbound
    await page.goto("/employees");
    await page.getByRole("button", { name: /إضافة موظف/ }).click();
    await page.locator("#employee-name").fill(techName);
    await page.locator("#employee-email").fill(techEmail);
    await page.locator("#employee-phone").fill("01098765432");
    await page.locator("#employee-department").selectOption("TECHNICAL");
    await page.locator("#employee-role").selectOption("TECHNICIAN");
    await page.locator("#employee-warehouse").selectOption({ label: whEditedName });
    await page.getByRole("button", { name: "إضافة الموظف" }).click();
    await page.getByLabel("البحث عن موظف").fill(techName);
    await expect(page.getByText(techName)).toBeVisible();

    // 2. Inventory: create generic product & router product, perform inbound/outbound/adjustment
    await page.goto("/inventory");
    await expect(page.getByRole("heading", { name: "إدارة المخزون" })).toBeVisible();

    // Create generic cable product
    await page.getByRole("button", { name: /إضافة صنف/ }).click();
    await page.locator("#item-name").fill(genericName);
    await page.locator("#item-sku").fill(genericSku);
    await page.locator("#item-model").fill("CAT6-OUTDOOR");
    await page.locator("#item-category").fill("CABLES");
    await page.locator("#item-threshold").fill("5");
    await page.getByRole("button", { name: "إضافة الصنف" }).click();
    await expect(page.getByText("تمت إضافة الصنف إلى كتالوج المنتجات بنجاح.")).toBeVisible();

    // Create router product (starts isSerialized=false, flips on first router receipt)
    await page.getByRole("button", { name: /إضافة صنف/ }).click();
    await page.locator("#item-name").fill(routerProductName);
    await page.locator("#item-sku").fill(routerSku);
    await page.locator("#item-model").fill("AX3000");
    await page.locator("#item-category").fill("ROUTERS");
    await page.locator("#item-threshold").fill("3");
    await page.getByRole("button", { name: "إضافة الصنف" }).click();
    await expect(page.getByText("تمت إضافة الصنف إلى كتالوج المنتجات بنجاح.")).toBeVisible();

    // Record INBOUND_SUPPLIER (+10)
    await page.getByRole("button", { name: /تسجيل حركة/ }).click();
    await page.locator("#movement-item").selectOption({ label: `${genericName} — CAT6-OUTDOOR` });
    await page.locator("#movement-warehouse").selectOption({ label: whEditedName });
    await page.locator("#movement-quantity").fill("10");
    await page.locator("#movement-supplier").fill(`مورد ${tag}`);
    await page.locator("#movement-notes").fill(`شحنة واردة ${tag}`);
    await page.getByRole("button", { name: "تسجيل الحركة" }).click();
    await expect(page.getByText("تم تسجيل حركة الوارد من المورد بنجاح")).toBeVisible();

    // Record OUTBOUND_TECHNICIAN (-3 -> balance 7)
    await page.getByRole("button", { name: /تسجيل حركة/ }).click();
    await page.getByRole("button", { name: /صرف لفني/ }).click();
    await page.locator("#movement-item").selectOption({ label: `${genericName} — CAT6-OUTDOOR` });
    await page.locator("#movement-warehouse").selectOption({ label: whEditedName });
    await page.locator("#movement-quantity").fill("3");
    await page.locator("#movement-technician").selectOption({ label: techName });
    await page.getByRole("button", { name: "تسجيل الحركة" }).click();
    await expect(page.getByText("تم صرف الكمية للفني بنجاح")).toBeVisible();

    // Record ADJUSTMENT (set to 6)
    await page.getByRole("button", { name: /تسجيل حركة/ }).click();
    await page.getByRole("button", { name: /تسوية جردية/ }).click();
    await page.locator("#movement-item").selectOption({ label: `${genericName} — CAT6-OUTDOOR` });
    await page.locator("#movement-warehouse").selectOption({ label: whEditedName });
    await page.locator("#movement-new-quantity").fill("6");
    await page.locator("#movement-notes").fill(`جرد دوري ${tag}`);
    await page.getByRole("button", { name: "تسجيل الحركة" }).click();
    await expect(page.getByText("تم تسجيل التسوية الجردية بنجاح")).toBeVisible();

    // Verify refreshed generic stock quantity (6) on "المخزون الحالي" and movement history
    await page.getByRole("button", { name: "المخزون الحالي" }).click();
    await page.getByLabel("تصفية حسب المخزن").selectOption({ label: whEditedName });
    await page.getByRole("searchbox", { name: "البحث في المخزون" }).fill(genericName);
    const genericStockRow = page.locator("tr", { hasText: genericName }).first();
    await expect(genericStockRow).toBeVisible();
    await expect(genericStockRow).toContainText(/6|٦/);

    await page.getByRole("button", { name: /سجل الحركات/ }).click();
    await expect(page.getByText(genericName).first()).toBeVisible();

    // 3. Routers: register serialized router (isNewReceipt=true), assign, repair/condition update, check triple audit
    await page.goto("/routers");
    await expect(page.getByRole("heading", { name: "إدارة الراوترات" })).toBeVisible();

    await page.getByRole("button", { name: /تسجيل راوتر جديد/ }).click();
    await page.locator("#router-serial").fill(routerSerial);
    await page
      .locator("#router-product")
      .selectOption({ label: `${routerProductName} (AX3000) — ${routerSku}` });
    await page.locator("#router-warehouse").selectOption({ label: whEditedName });
    await page.locator("#router-notes").fill(`راوتر قبول ${tag}`);
    await page.getByRole("button", { name: "تسجيل الراوتر" }).click();
    await page
      .getByRole("searchbox", { name: "البحث عن راوتر بالسيريال أو الموقع أو الملاحظات" })
      .fill(routerSerial);
    await expect(page.getByText(routerSerial)).toBeVisible();

    // Open router detail -> Assign to technician -> verify custody & assignment history
    await page.getByText(routerSerial).click();
    await expect(page.getByRole("heading", { name: routerSerial })).toBeVisible();

    await page.getByRole("button", { name: "صرف وتخصيص للفني" }).click();
    await page.locator("#assign-technician-id").selectOption({ label: techName });
    await page.locator("#assign-notes").fill(`صرف ميداني ${tag}`);
    await page.getByRole("button", { name: "تأكيد الصرف والتسليم" }).click();
    await expect(page.getByText("تم صرف وتخصيص الراوتر للفني بنجاح")).toBeVisible();

    // Re-open router detail -> Transition to RETURNED at warehouse -> Update physical condition to UNDER_REPAIR
    await page
      .getByRole("searchbox", { name: "البحث عن راوتر بالسيريال أو الموقع أو الملاحظات" })
      .fill(routerSerial);
    await page.getByText(routerSerial).click();
    await expect(page.getByText(techName).first()).toBeVisible();

    await page.getByRole("button", { name: "تغيير حالة الدورة" }).click();
    await page.locator("#target-status").selectOption("RETURNED");
    await page.locator("#target-warehouse").selectOption({ label: whEditedName });
    await page.locator("#transition-reason").fill(`إرجاع للفحص ${tag}`);
    await page.getByRole("button", { name: "تأكيد تغيير الحالة" }).click();
    await expect(page.getByText("تم تحديث دورة حياة الراوتر بنجاح")).toBeVisible();

    await page.getByRole("button", { name: "تعديل الحالة والموقع" }).click();
    await page.locator("#physical-condition").selectOption("UNDER_REPAIR");
    await page.getByRole("button", { name: "موقع صيانة خارجي" }).click();
    await page.locator("#external-location").fill(`ورشة الصيانة ${tag}`);
    await page.locator("#condition-reason").fill(`فحص هوائي ${tag}`);
    await page.getByRole("button", { name: "حفظ التعديل" }).click();
    await expect(page.getByText("تم تحديث الحالة الفيزيائية والموقع للراوتر بنجاح")).toBeVisible();

    // Verify triple audit history shows recorded entries across all three tabs
    await page.getByRole("tab", { name: /سجل العهدة والتخصيصات/ }).click();
    await expect(page.getByText(`صرف ميداني ${tag}`)).toBeVisible();
    await page.getByRole("tab", { name: /سجل الحالة الفيزيائية والموقع/ }).click();
    await expect(page.getByText(`فحص هوائي ${tag}`)).toBeVisible();
    await page.getByRole("tab", { name: /سجل دورة الحياة/ }).click();
    await expect(page.getByText(`إرجاع للفحص ${tag}`)).toBeVisible();
    await page.getByRole("button", { name: "الرجوع لقائمة الأجهزة" }).click();

    // 4. Verify refreshed router product stock and generic-movement block on serialized product
    await page.goto("/inventory");
    await page.getByRole("button", { name: "المخزون الحالي" }).click();
    await page.getByLabel("تصفية حسب المخزن").selectOption({ label: whEditedName });
    await page.getByRole("searchbox", { name: "البحث في المخزون" }).fill(routerProductName);
    const routerStockRow = page.locator("tr", { hasText: routerProductName }).first();
    await expect(routerStockRow).toBeVisible();
    await expect(routerStockRow).toContainText(/1|١/);

    await page.getByRole("button", { name: /تسجيل حركة/ }).click();
    await page
      .locator("#movement-item")
      .selectOption({ label: `${routerProductName} — AX3000 (جهاز متبع بالسيريال)` });
    await expect(page.getByText("صنف خاضع للتتبع بالسيريال")).toBeVisible();
    await expect(page.getByRole("button", { name: "تسجيل الحركة" })).toBeDisabled();

    // 5. Router mixed & empty workbook exports through authenticated Next /api/* route
    await page.goto("/routers");

    // Mixed (all routers) report
    await page.getByRole("button", { name: "تصدير تقرير الراوترات" }).click();
    const routerDownloadBtn = page.getByRole("button", { name: "تحميل التقرير" });
    await expect(routerDownloadBtn).toBeVisible({ timeout: 30_000 });
    const mixedDlPromise = page.waitForEvent("download");
    await routerDownloadBtn.click();
    const mixedWb = await readDownloadedWorkbook(await mixedDlPromise);
    expect(mixedWb.sheetNames).toContain("Warehouse Summary");
    expect(mixedWb.sheetNames).toContain("Router Inventory Details");
    expect(mixedWb.rowCounts[0]).toBeGreaterThanOrEqual(2);
    expect(mixedWb.rowCounts[1]).toBeGreaterThanOrEqual(2);

    // Reset and export empty warehouse filter report
    await page.getByRole("button", { name: "إغلاق" }).click();
    await page.getByLabel("تصفية حسب المخزن").selectOption({ label: emptyWhName });
    await page.getByRole("button", { name: "تصدير تقرير الراوترات" }).click();
    await expect(routerDownloadBtn).toBeVisible({ timeout: 30_000 });
    const emptyDlPromise = page.waitForEvent("download");
    await routerDownloadBtn.click();
    const emptyWb = await readDownloadedWorkbook(await emptyDlPromise);
    expect(emptyWb.sheetNames).toContain("Warehouse Summary");
    expect(emptyWb.sheetNames).toContain("Router Inventory Details");
    // Sheet 1 (Warehouse Summary): header + 1 zero-device summary row for the empty warehouse
    expect(emptyWb.rowCounts[0]).toBe(2);
    // Sheet 2 (Router Details): header row only (0 router rows)
    expect(emptyWb.rowCounts[1]).toBe(1);
  });
});
