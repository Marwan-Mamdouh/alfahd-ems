// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { InventoryPagination } from "../inventory-pagination";

afterEach(() => {
  cleanup();
});

describe("InventoryPagination Shared Component", () => {
  it("returns null when totalPages <= 1 or required props are omitted", () => {
    const { container, rerender } = render(
      <InventoryPagination page={1} pageSize={10} total={10} onPageChange={vi.fn()} />
    );
    expect(container.firstChild).toBeNull();

    rerender(<InventoryPagination page={1} pageSize={10} total={30} />);
    expect(container.firstChild).toBeNull();

    rerender(<InventoryPagination pageSize={10} total={30} onPageChange={vi.fn()} />);
    expect(container.firstChild).toBeNull();
  });

  it("disables previous on first page and next on last page, invoking callbacks within bounds", () => {
    const onPageChange = vi.fn();
    const { container, rerender } = render(
      <InventoryPagination
        page={1}
        pageSize={10}
        total={30}
        onPageChange={onPageChange}
        itemLabel="صنف"
      />
    );

    expect((container.firstChild as HTMLElement).getAttribute("dir")).toBe("rtl");
    expect(screen.getByText("صفحة 1 من 3 (إجمالي 30 صنف)")).toBeTruthy();

    const prevBtn = screen.getByRole("button", { name: "السابق" }) as HTMLButtonElement;
    const nextBtn = screen.getByRole("button", { name: "التالي" }) as HTMLButtonElement;

    expect(prevBtn.disabled).toBe(true);
    expect(nextBtn.disabled).toBe(false);

    fireEvent.click(prevBtn);
    expect(onPageChange).not.toHaveBeenCalled();

    fireEvent.click(nextBtn);
    expect(onPageChange).toHaveBeenCalledTimes(1);
    expect(onPageChange).toHaveBeenCalledWith(2);

    rerender(
      <InventoryPagination
        page={3}
        pageSize={10}
        total={30}
        onPageChange={onPageChange}
        itemLabel="حركة"
      />
    );

    expect(screen.getByText("صفحة 3 من 3 (إجمالي 30 حركة)")).toBeTruthy();
    const prevLast = screen.getByRole("button", { name: "السابق" }) as HTMLButtonElement;
    const nextLast = screen.getByRole("button", { name: "التالي" }) as HTMLButtonElement;

    expect(prevLast.disabled).toBe(false);
    expect(nextLast.disabled).toBe(true);

    fireEvent.click(nextLast);
    expect(onPageChange).toHaveBeenCalledTimes(1);

    fireEvent.click(prevLast);
    expect(onPageChange).toHaveBeenNthCalledWith(2, 2);
  });
});
