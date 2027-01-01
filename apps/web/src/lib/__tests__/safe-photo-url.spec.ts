import { describe, expect, it } from "vitest";
import { sanitizePhotoUrl } from "../safe-photo-url";

describe("sanitizePhotoUrl", () => {
  it("allows valid https, http, blob, and same-origin relative URLs", () => {
    const blobHttpsUrl = "blob:https://app.example.com/550e8400-e29b-41d4-a716-446655440000";

    expect(sanitizePhotoUrl("https://cdn.example.com/avatars/emp-1.png")).toBe(
      "https://cdn.example.com/avatars/emp-1.png"
    );
    expect(sanitizePhotoUrl("http://localhost:3000/uploads/a.jpg")).toBe(
      "http://localhost:3000/uploads/a.jpg"
    );
    expect(sanitizePhotoUrl(blobHttpsUrl)).toBe(blobHttpsUrl);
    expect(sanitizePhotoUrl("blob:http://localhost:3001/12345")).toBe(
      "blob:http://localhost:3001/12345"
    );
    expect(sanitizePhotoUrl("/uploads/avatar.png?v=1#top")).toBe("/uploads/avatar.png?v=1#top");
    expect(sanitizePhotoUrl("  https://cdn.example.com/a.png  ")).toBe(
      "https://cdn.example.com/a.png"
    );
  });

  it("percent-encodes HTML metacharacters in allowed URLs", () => {
    const sanitized = sanitizePhotoUrl("https://cdn.example.com/a.png?tag='x'&q=<1>");
    expect(sanitized).toBe("https://cdn.example.com/a.png?tag=%27x%27&q=%3C1%3E");
    expect(sanitized).not.toMatch(/[<>"']/);
  });

  it("rejects data:image/* by default and allows it when allowDataImage is true", () => {
    const pngDataUrl = "data:image/png;base64,iVBORw0KGgo=";
    const svgDataUrl = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg'></svg>";

    expect(sanitizePhotoUrl(pngDataUrl)).toBeNull();
    expect(sanitizePhotoUrl(svgDataUrl)).toBeNull();

    expect(sanitizePhotoUrl(pngDataUrl, { allowDataImage: true })).toBe(pngDataUrl);
    expect(sanitizePhotoUrl(svgDataUrl, { allowDataImage: true })).toBe(svgDataUrl);
  });

  it.each([
    ["javascript:", "javascript:alert(1)"],
    ["uppercase JAVASCRIPT:", "JAVASCRIPT:alert(1)"],
    ["vbscript:", "vbscript:msgbox(1)"],
    ["data:text/html", "data:text/html,<script>alert(1)</script>"],
    ["file:", "file:///etc/passwd"],
    ["protocol-relative", "//evil.example/a.png"],
    ["backslash relative", "/\\evil.example/a.png"],
    ["opaque non-origin blob", "blob:mock-preview"],
    ["nested blob javascript", "blob:javascript:alert(1)"],
    ["blob with HTML metacharacters", "blob:foo<script>"],
    ["control char newline", "https://cdn.example.com/a.png\n"],
    ["control char carriage return", "https://cdn.example.com/a.png\r"],
    ["control char null", "https://cdn.example.com/a.png\0"],
    ["empty string", ""],
    ["whitespace only", "   "],
    ["null", null],
    ["undefined", undefined],
  ])("rejects %s payload", (_label, input) => {
    expect(sanitizePhotoUrl(input)).toBeNull();
    expect(sanitizePhotoUrl(input, { allowDataImage: true })).toBeNull();
  });
});
