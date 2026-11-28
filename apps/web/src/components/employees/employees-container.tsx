"use client";

import type { ComponentType } from "react";
import type { EmployeeProps } from "@/phase2-handoff/interfaces";
import { EmployeesPresenter } from "./employees-presenter";
import { useEmployeesController } from "./use-employees-controller";

export interface EmployeesContainerProps {
  /** Presenter component implementing the frozen `EmployeeProps` contract. */
  Presenter?: ComponentType<EmployeeProps>;
}

export function EmployeesContainer({ Presenter = EmployeesPresenter }: EmployeesContainerProps) {
  const controller = useEmployeesController();
  return <Presenter {...controller} />;
}
