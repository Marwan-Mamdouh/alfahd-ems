import { Role } from "@alfahd/types";
import type { EmployeeDto } from "@/core/api/types";

export function createMockEmployeeDto(overrides: Partial<EmployeeDto> = {}): EmployeeDto {
  return {
    id: "emp-1",
    name: "Omar Ali",
    email: "omar@alfahd.local",
    role: Role.TECHNICIAN,
    department: "TECHNICAL",
    status: "ON_LEAVE",
    assignedWarehouseId: "wh-1",
    profilePhotoKey: "employees/emp-1.jpg",
    photoUrl: null,
    createdAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}
