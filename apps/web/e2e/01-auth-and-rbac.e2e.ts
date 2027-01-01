import { expect, test } from "@playwright/test";
import { loginAs, loginInNewContext, SEEDED_ACCOUNTS } from "./helpers";

test.describe("Phase 2 Auth, Session Restore, Preview Redirects & Multi-Role RBAC", () => {
  test("ADMIN login, session restore on reload, preview redirects, and session expiry redirect", async ({
    page,
  }) => {
    await loginAs(page, SEEDED_ACCOUNTS.ADMIN);
    await expect(page).toHaveURL(/\/dashboard/);

    // Session restore via httpOnly refresh cookie on full reload
    await page.reload();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole("navigation", { name: "التنقل الرئيسي" })).toBeVisible();

    // All 6 retired preview URLs redirect to production routes
    const redirects: ReadonlyArray<[string, RegExp]> = [
      ["/employees-preview", /\/employees$/],
      ["/attendance-preview", /\/attendance$/],
      ["/warehouses-preview", /\/warehouses$/],
      ["/inventory-preview", /\/inventory$/],
      ["/routers-preview", /\/routers$/],
      ["/ip-preview", /\/ip-management$/],
    ];
    for (const [previewPath, expectedUrl] of redirects) {
      await page.goto(previewPath);
      await expect(page).toHaveURL(expectedUrl);
    }

    // Session expiry / cleared cookies redirects protected route back to login
    await page.context().clearCookies();
    await page.goto("/employees");
    await expect(page).toHaveURL(/\/auth\/login/);
  });

  test("WAREHOUSE_STAFF sees permitted supply routes without 403s and is denied HR, IP, and admin-only actions", async ({
    browser,
  }) => {
    const { context, page } = await loginInNewContext(browser, SEEDED_ACCOUNTS.WAREHOUSE_STAFF);
    const forbiddenApiResponses: string[] = [];
    page.on("response", (res) => {
      if (res.status() === 403 && res.url().includes("/api/")) {
        forbiddenApiResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    try {
      // Permitted supply routes
      await page.goto("/warehouses");
      await expect(
        page.getByRole("heading", { name: "إدارة المستودعات ونقاط الإمداد" })
      ).toBeVisible();
      await expect(page.getByRole("button", { name: /إضافة مخزن جديد/ })).toHaveCount(0);

      await page.goto("/inventory");
      await expect(page.getByRole("heading", { name: "إدارة المخزون" })).toBeVisible();
      await expect(page.getByRole("button", { name: /إضافة صنف/ })).toBeVisible();
      await expect(page.getByRole("button", { name: /تسجيل حركة/ })).toBeVisible();
      // Adjustment movement is ADMIN-only
      await page.getByRole("button", { name: /تسجيل حركة/ }).click();
      await expect(page.getByRole("button", { name: /تسوية جردية/ })).toHaveCount(0);

      await page.goto("/routers");
      await expect(page.getByRole("heading", { name: "إدارة الراوترات" })).toBeVisible();
      await expect(page.getByRole("button", { name: /تسجيل راوتر جديد/ })).toBeVisible();
      await expect(page.getByRole("button", { name: "تصدير تقرير الراوترات" })).toHaveCount(0);

      expect(forbiddenApiResponses).toEqual([]);

      // Forbidden routes render ForbiddenState without leaking data
      for (const route of ["/dashboard", "/employees", "/attendance", "/ip-management"]) {
        await page.goto(route);
        await expect(page.getByText("غير مصرح بالوصول")).toBeVisible();
      }
    } finally {
      await context.close();
    }
  });

  test("CS sees read-only supply routes without 403s or mutation buttons and is denied HR/IP", async ({
    browser,
  }) => {
    const { context, page } = await loginInNewContext(browser, SEEDED_ACCOUNTS.CS);
    const forbiddenApiResponses: string[] = [];
    page.on("response", (res) => {
      if (res.status() === 403 && res.url().includes("/api/")) {
        forbiddenApiResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    try {
      await page.goto("/warehouses");
      await expect(
        page.getByRole("heading", { name: "إدارة المستودعات ونقاط الإمداد" })
      ).toBeVisible();
      await expect(page.getByRole("button", { name: /إضافة مخزن جديد/ })).toHaveCount(0);

      await page.goto("/inventory");
      await expect(page.getByRole("heading", { name: "إدارة المخزون" })).toBeVisible();
      await expect(page.getByRole("button", { name: /إضافة صنف/ })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /تسجيل حركة/ })).toHaveCount(0);
      await page.getByRole("button", { name: /سجل الحركات/ }).click();
      await expect(page.getByText("صلاحية محدودة")).toBeVisible();

      await page.goto("/routers");
      await expect(page.getByRole("heading", { name: "إدارة الراوترات" })).toBeVisible();
      await expect(page.getByRole("button", { name: /تسجيل راوتر جديد/ })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /صرف وتخصيص لفني/ })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "تصدير تقرير الراوترات" })).toHaveCount(0);

      expect(forbiddenApiResponses).toEqual([]);

      for (const route of ["/dashboard", "/employees", "/attendance", "/ip-management"]) {
        await page.goto(route);
        await expect(page.getByText("غير مصرح بالوصول")).toBeVisible();
      }
    } finally {
      await context.close();
    }
  });

  test("TECHNICIAN sees read-only inventory catalog, routers, and IP management without 403s and is denied HR/warehouses", async ({
    browser,
  }) => {
    const { context, page } = await loginInNewContext(browser, SEEDED_ACCOUNTS.TECHNICIAN);
    const forbiddenApiResponses: string[] = [];
    page.on("response", (res) => {
      if (res.status() === 403 && res.url().includes("/api/")) {
        forbiddenApiResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    try {
      await page.goto("/inventory");
      await expect(page.getByRole("heading", { name: "إدارة المخزون" })).toBeVisible();
      await expect(page.getByRole("button", { name: /كتالوج الأصناف/ })).toBeVisible();
      await expect(page.getByRole("button", { name: /المخزون الحالي/ })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /سجل الحركات/ })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /إضافة صنف/ })).toHaveCount(0);

      await page.goto("/routers");
      await expect(page.getByRole("heading", { name: "إدارة الراوترات" })).toBeVisible();
      await expect(page.getByRole("button", { name: /تسجيل راوتر جديد/ })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /صرف وتخصيص لفني/ })).toHaveCount(0);

      await page.goto("/ip-management");
      await expect(page.getByTestId("ip-technician-notice")).toBeVisible();
      await expect(page.getByTestId("ip-create-open-btn")).toHaveCount(0);
      await expect(page.getByTestId("ip-import-open-btn")).toHaveCount(0);

      expect(forbiddenApiResponses).toEqual([]);

      for (const route of ["/dashboard", "/employees", "/attendance", "/warehouses"]) {
        await page.goto(route);
        await expect(page.getByText("غير مصرح بالوصول")).toBeVisible();
      }
    } finally {
      await context.close();
    }
  });
});
