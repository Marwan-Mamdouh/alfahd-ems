const SAFE_IMAGE_DATA_URL = /^data:image\/(?:png|jpeg|jpg|webp|svg\+xml)(?:;|,)/i;
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;

function escapeUrlMetaChars(value: string): string {
  return value
    .replace(/</g, "%3C")
    .replace(/>/g, "%3E")
    .replace(/"/g, "%22")
    .replace(/'/g, "%27");
}

/**
 * Validates and normalizes an image URL before rendering it in `<img src>`.
 * Permits `https:`, `http:`, `blob:http(s):`, and same-origin relative paths,
 * percent-encoding HTML metacharacters on every returned value.
 */
export function sanitizePhotoUrl(url: string | null | undefined): string | null {
  if (typeof url !== "string" || CONTROL_CHARS.test(url)) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  // Same-origin relative path (reject protocol-relative `//` and backslash tricks `/\`)
  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//") || trimmed.includes("\\")) return null;
    try {
      const parsed = new URL(trimmed, "https://placeholder.invalid");
      if (parsed.origin !== "https://placeholder.invalid") return null;
      return escapeUrlMetaChars(`${parsed.pathname}${parsed.search}${parsed.hash}`);
    } catch {
      return null;
    }
  }

  try {
    const parsed = new URL(trimmed);

    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return escapeUrlMetaChars(parsed.href);
    }

    if (parsed.protocol === "blob:") {
      // Only allow standard browser blob URLs wrapping an http(s) origin (`blob:https://host/uuid`).
      const inner = parsed.pathname;
      if (inner.startsWith("http://") || inner.startsWith("https://")) {
        new URL(inner);
        return escapeUrlMetaChars(parsed.href);
      }
      return null;
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Variant for ticket preview photos that additionally permits `data:image/*` URLs.
 */
export function sanitizeTicketPhotoUrl(url: string | null | undefined): string | null {
  if (typeof url !== "string" || CONTROL_CHARS.test(url)) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (SAFE_IMAGE_DATA_URL.test(trimmed)) return trimmed;
  return sanitizePhotoUrl(trimmed);
}
