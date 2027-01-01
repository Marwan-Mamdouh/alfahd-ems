import {
  expect,
  type Browser,
  type BrowserContext,
  type Download,
  type Page,
} from "@playwright/test";
import ExcelJS from "exceljs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const SEEDED_ACCOUNTS = {
  ADMIN: { email: "admin@alfahd.local", password: "password123" },
  WAREHOUSE_STAFF: { email: "warehouse@alfahd.local", password: "password123" },
  CS: { email: "cs@alfahd.local", password: "password123" },
  TECHNICIAN: { email: "tech@alfahd.local", password: "password123" },
} as const;

export function createRunTag(): string {
  const ts = Date.now().toString(36).slice(-5).toUpperCase();
  const rand = Math.floor(Math.random() * 1296)
    .toString(36)
    .toUpperCase()
    .padStart(2, "0");
  return `X1${ts}${rand}`;
}

export async function loginAs(
  page: Page,
  account: { email: string; password: string }
): Promise<void> {
  await page.goto("/auth/login");
  await page.getByLabel("البريد الإلكتروني").fill(account.email);
  await page.getByLabel("كلمة المرور").fill(account.password);
  await page.getByRole("button", { name: /^دخول$/ }).click();
  await expect(page).not.toHaveURL(/\/auth\/login/);
}

export async function loginInNewContext(
  browser: Browser,
  account: { email: string; password: string }
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ locale: "ar-EG" });
  const page = await context.newPage();
  await loginAs(page, account);
  return { context, page };
}

export async function readDownloadedWorkbook(download: Download): Promise<{
  filename: string;
  sheetNames: string[];
  rowCounts: number[];
  firstSheetRows: unknown[][];
}> {
  const dir = mkdtempSync(join(tmpdir(), "alfahd-x1-dl-"));
  const filePath = join(dir, download.suggestedFilename() || "report.xlsx");
  await download.saveAs(filePath);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);

  const sheetNames = workbook.worksheets.map((ws) => ws.name);
  const rowCounts = workbook.worksheets.map((ws) => ws.rowCount);
  const firstSheetRows: unknown[][] = [];
  const firstSheet = workbook.worksheets[0];
  if (firstSheet) {
    firstSheet.eachRow((row) => {
      firstSheetRows.push(Array.isArray(row.values) ? row.values.slice(1) : []);
    });
  }

  return {
    filename: download.suggestedFilename(),
    sheetNames,
    rowCounts,
    firstSheetRows,
  };
}

/**
 * Valid 1x1 transparent PNG buffer (68 bytes).
 */
export function createTinyPngBuffer(): Buffer {
  return Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
    "base64"
  );
}

export function getCairoTodayIsoDate(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
