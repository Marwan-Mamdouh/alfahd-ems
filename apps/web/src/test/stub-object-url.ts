import { vi } from "vitest";

const OriginalURL = globalThis.URL;

export function stubObjectUrl(previewUrl: string) {
  const createObjectURL = vi.fn(() => previewUrl);
  const revokeObjectURL = vi.fn();
  vi.stubGlobal(
    "URL",
    Object.assign(class extends OriginalURL {}, {
      createObjectURL,
      revokeObjectURL,
    })
  );
  return { createObjectURL, revokeObjectURL };
}
