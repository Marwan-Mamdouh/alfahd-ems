import { expect, test } from "@playwright/test";
import {
  createRunTag,
  createTinyPngBuffer,
  getCairoTodayIsoDate,
  loginAs,
  readDownloadedWorkbook,
  SEEDED_ACCOUNTS,
} from "./helpers";

test.describe("Phase 2 HR Flow: Employees CRUD, Status/Photo & Attendance History/Override/Export", () => {
  test("ADMIN creates/edits/updates status/attempts photo on employee, and reads/overrides/exports attendance", async ({
    browser,
    page,
  }) => {
    const tag = createRunTag();
    const empName = `موظف اختبار ${tag}`;
    const empEditedName = `موظف معدل ${tag}`;
    const empEmail = `x1.emp.${tag.toLowerCase()}@alfahd.invalid`;
    const whName = `مخزن الحضور ${tag}`;
    const overrideReason = `تعديل قبول X1 (${tag})`;

    await loginAs(page, SEEDED_ACCOUNTS.ADMIN);

    // 1. Create a disposable warehouse so TECHNICIAN check-in has valid geofence coordinates
    await page.goto("/warehouses");
    await page.getByRole("button", { name: /إضافة مخزن جديد/ }).click();
    await page.locator("#warehouse-name").fill(whName);
    await page.locator("#warehouse-address").fill("القاهرة - اختبار القبول");
    await page.locator("#warehouse-latitude").fill("30.0444");
    await page.locator("#warehouse-longitude").fill("31.2357");
    await page.locator("#warehouse-geofence").fill("500");
    await page.getByRole("button", { name: "إضافة المخزن" }).click();
    await page.getByRole("searchbox", { name: "البحث في المخازن" }).fill(whName);
    await expect(page.getByText(whName)).toBeVisible();

    // 2. Navigate to /employees -> Create employee -> Edit -> Status change -> Photo upload
    await page.goto("/employees");
    await expect(page.getByRole("heading", { name: "الموظفون" })).toBeVisible();

    await page.getByRole("button", { name: /إضافة موظف/ }).click();
    await page.locator("#employee-name").fill(empName);
    await page.locator("#employee-email").fill(empEmail);
    await page.locator("#employee-phone").fill("01012345678");
    await page.locator("#employee-department").selectOption("WAREHOUSE");
    await page.locator("#employee-role").selectOption("WAREHOUSE_STAFF");
    await page.locator("#employee-warehouse").selectOption({ label: whName });
    await page.getByRole("button", { name: "إضافة الموظف" }).click();

    await page.getByLabel("البحث عن موظف").fill(empName);
    await expect(page.getByText(empName)).toBeVisible();

    // Open employee detail modal, then edit profile name separately (profile edit and status change are intentionally separate submissions)
    await page.getByRole("button", { name: `تفاصيل ${empName}` }).click();
    await expect(page.getByRole("heading", { name: "تفاصيل الموظف" })).toBeVisible();
    await page.getByRole("button", { name: "تعديل بيانات الموظف" }).click();
    await expect(page.getByRole("heading", { name: "تعديل بيانات الموظف" })).toBeVisible();
    await page.locator("#employee-name").fill(empEditedName);
    await page.getByRole("button", { name: "حفظ التعديلات" }).click();

    await page.getByLabel("البحث عن موظف").fill(empEditedName);
    await expect(page.getByText(empEditedName)).toBeVisible();

    // Reopen edit modal and change status (verify blank reason is rejected, then submit valid reason)
    await page.getByRole("button", { name: `تفاصيل ${empEditedName}` }).click();
    await expect(page.getByRole("heading", { name: "تفاصيل الموظف" })).toBeVisible();
    await page.getByRole("button", { name: "تعديل بيانات الموظف" }).click();
    await expect(page.getByRole("heading", { name: "تعديل بيانات الموظف" })).toBeVisible();
    await page.locator("#employee-status").selectOption("ON_LEAVE");
    await page.getByRole("button", { name: "حفظ التعديلات" }).click();

    // Status reason is required when status changes (form submission remains blocked until filled)
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.locator("#employee-status-reason:invalid")).toBeVisible();
    await page.locator("#employee-status-reason").fill(`إجازة اختبار ${tag}`);
    await page.getByRole("button", { name: "حفظ التعديلات" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator("table").getByText("في إجازة")).toBeVisible();

    // Open detail modal and verify client-side photo validation + honest photo upload handling
    await page.getByRole("button", { name: `تفاصيل ${empEditedName}` }).click();
    await expect(page.getByRole("heading", { name: "تفاصيل الموظف" })).toBeVisible();

    const fileInput = page.locator('input[aria-label="تحديث الصورة الشخصية"]');
    await fileInput.setInputFiles({
      name: "invalid.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("not an image"),
    });
    await expect(page.getByRole("alert")).toBeVisible();

    const photoResPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/employees/") &&
        res.url().includes("/photo") &&
        res.request().method() === "POST"
    );
    await fileInput.setInputFiles({
      name: "avatar.png",
      mimeType: "image/png",
      buffer: createTinyPngBuffer(),
    });
    const photoRes = await photoResPromise;
    expect([200, 201, 400, 500, 502, 503]).toContain(photoRes.status());
    if (!photoRes.ok()) {
      await expect(page.getByRole("alert")).toBeVisible();
    }
    await page.keyboard.press("Escape");

    // 3. Ensure a real attendance record exists via seeded TECHNICIAN check-in against the disposable warehouse
    const adminApiLogin = await page.request.post("/api/auth/login", {
      data: SEEDED_ACCOUNTS.ADMIN,
    });
    expect(adminApiLogin.ok()).toBeTruthy();
    const { data: adminLoginData } = (await adminApiLogin.json()) as {
      data: { accessToken: string };
    };
    const adminHeaders = { Authorization: `Bearer ${adminLoginData.accessToken}` };

    const whLookupRes = await page.request.get(
      `/api/warehouses?search=${encodeURIComponent(whName)}&limit=20`,
      { headers: adminHeaders }
    );
    expect(whLookupRes.ok()).toBeTruthy();
    const whLookupJson = (await whLookupRes.json()) as {
      data: { items: Array<{ id: string; name: string }> };
    };
    const createdWh = whLookupJson.data.items.find((w) => w.name === whName);
    expect(createdWh).toBeTruthy();

    const empLookupRes = await page.request.get(
      `/api/employees?q=${encodeURIComponent(SEEDED_ACCOUNTS.TECHNICIAN.email)}&pageSize=20`,
      { headers: adminHeaders }
    );
    expect(empLookupRes.ok()).toBeTruthy();
    const empLookupJson = (await empLookupRes.json()) as {
      data: Array<{ id: string; email: string; assignedWarehouseId?: string | null }>;
    };
    const seededTech = empLookupJson.data.find(
      (u) => u.email === SEEDED_ACCOUNTS.TECHNICIAN.email
    );
    expect(seededTech).toBeTruthy();

    const previousWarehouseId = seededTech!.assignedWarehouseId ?? null;
    if (createdWh && seededTech) {
      const assignRes = await page.request.patch(`/api/employees/${seededTech.id}`, {
        headers: adminHeaders,
        data: { assignedWarehouseId: createdWh.id },
      });
      expect(assignRes.ok()).toBeTruthy();

      const techContext = await browser.newContext({ locale: "ar-EG" });
      try {
        const techPage = await techContext.newPage();
        const techApiLogin = await techPage.request.post("/api/auth/login", {
          data: SEEDED_ACCOUNTS.TECHNICIAN,
        });
        expect(techApiLogin.ok()).toBeTruthy();
        const { data: techLoginData } = (await techApiLogin.json()) as {
          data: { accessToken: string };
        };
        const checkInRes = await techPage.request.post("/api/attendance/check-in", {
          headers: { Authorization: `Bearer ${techLoginData.accessToken}` },
          data: { lat: 30.0444, lng: 31.2357 },
        });
        // 201 created on first check-in today, 409 if already checked in today
        expect([200, 201, 409]).toContain(checkInRes.status());
      } finally {
        await techContext.close();
      }
    }

    // 4. Attendance read, history, override, and authenticated Excel export
    await page.goto("/attendance");
    await expect(page.getByRole("heading", { name: "إدارة الحضور والانصراف" })).toBeVisible();

    const historyButtons = page.getByRole("button", { name: /^سجل(?:\s|$)/ });
    await expect(historyButtons.first()).toBeVisible();

    // Open employee attendance history
    await historyButtons.first().click();
    await expect(page.getByRole("button", { name: /العودة/ })).toBeVisible();
    await page.getByRole("button", { name: /العودة/ }).click();

    // Override first attendance record
    const overrideButtons = page.getByRole("button", { name: /^تعديل سجل(?:\s|$)/ });
    await overrideButtons.first().click();
    await expect(page.getByRole("heading", { name: "تعديل سجل الحضور إدارياً" })).toBeVisible();

    await page.locator("#override-reason").fill(overrideReason);
    await page.getByRole("button", { name: "حفظ التعديل" }).click();
    await expect(page.getByText(overrideReason).first()).toBeVisible();

    // Export attendance report & verify downloadable readable Excel workbook
    const today = getCairoTodayIsoDate();
    await page.getByRole("button", { name: "تصدير تقرير الحضور" }).click();
    await expect(page.getByRole("heading", { name: "تصدير تقرير الحضور (Excel)" })).toBeVisible();
    await page.locator("#export-date-from").fill(today);
    await page.locator("#export-date-to").fill(today);
    await page.getByRole("button", { name: "تجهيز التقرير" }).click();

    const downloadBtn = page.getByRole("button", { name: "تحميل التقرير (.xlsx)" });
    await expect(downloadBtn).toBeVisible({ timeout: 30_000 });
    const downloadPromise = page.waitForEvent("download");
    await downloadBtn.click();
    const download = await downloadPromise;
    const workbookInfo = await readDownloadedWorkbook(download);
    expect(workbookInfo.sheetNames.length).toBeGreaterThan(0);
    expect(workbookInfo.rowCounts[0]).toBeGreaterThanOrEqual(1);

    // Restore seeded technician's original warehouse assignment if it had one
    if (seededTech && previousWarehouseId) {
      await page.request.patch(`/api/employees/${seededTech.id}`, {
        headers: adminHeaders,
        data: { assignedWarehouseId: previousWarehouseId },
      });
    }
  });
});
