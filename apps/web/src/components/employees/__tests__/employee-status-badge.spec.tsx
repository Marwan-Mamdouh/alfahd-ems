// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { EmployeeStatusBadge } from "../employee-status-badge";

describe("EmployeeStatusBadge", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders ACTIVE with Arabic label", () => {
    render(<EmployeeStatusBadge status="ACTIVE" />);
    expect(screen.getByText("نشط")).toBeDefined();
  });

  it("renders ON_LEAVE with Arabic label", () => {
    render(<EmployeeStatusBadge status="ON_LEAVE" />);
    expect(screen.getByText("في إجازة")).toBeDefined();
  });

  it("renders INACTIVE with Arabic label", () => {
    render(<EmployeeStatusBadge status="INACTIVE" />);
    expect(screen.getByText("غير نشط")).toBeDefined();
  });
});
