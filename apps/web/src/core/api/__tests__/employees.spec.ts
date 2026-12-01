import { describe, it, expect, vi, beforeEach } from "vitest";
import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { api } from "../axios-instance";
import {
  fetchEmployees,
  fetchEmployeeLookup,
  fetchEmployeeById,
  createEmployee,
  updateEmployee,
  updateEmployeeStatus,
  uploadEmployeePhoto,
} from "../employees";
import type { EmployeeLookupDto } from "../types";
import { Role } from "@alfahd/types";
import { createMockEmployeeDto } from "@/test/factories/employee.factory";

describe("Employees API Client Functions", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("fetchEmployees", () => {
    it("calls /employees with filters/pagination and normalizes { data, meta }", async () => {
      const mockEmployee = createMockEmployeeDto();

      let capturedUrl = "";
      let capturedParams: Record<string, unknown> = {};

      api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
        capturedUrl = config.url ?? "";
        capturedParams = (config.params as Record<string, unknown>) ?? {};
        return {
          data: {
            data: [mockEmployee],
            meta: { page: 2, pageSize: 10, total: 25 },
          },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      };

      const result = await fetchEmployees({
        q: "Omar",
        role: Role.TECHNICIAN,
        department: "TECHNICAL",
        status: "ON_LEAVE",
        warehouse_id: "wh-1",
        page: 2,
        pageSize: 10,
      });

      expect(capturedUrl).toBe("/employees");
      expect(capturedParams).toEqual({
        q: "Omar",
        role: Role.TECHNICIAN,
        department: "TECHNICAL",
        status: "ON_LEAVE",
        warehouse_id: "wh-1",
        page: 2,
        pageSize: 10,
      });
      expect(result).toEqual({
        items: [mockEmployee],
        total: 25,
        page: 2,
        pageSize: 10,
        totalPages: 3,
      });
    });
  });

  describe("fetchEmployeeLookup", () => {
    it("calls /employees/lookup with query params and unwraps the response", async () => {
      const mockLookups: EmployeeLookupDto[] = [
        {
          id: "tech-1",
          name: "Mahmoud Ahmed",
          role: Role.TECHNICIAN,
          status: "ACTIVE",
          isEligible: true,
          assignedWarehouseId: "warehouse-1",
        },
      ];

      let capturedUrl = "";
      let capturedParams: Record<string, unknown> = {};

      api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
        capturedUrl = config.url ?? "";
        capturedParams = (config.params as Record<string, unknown>) ?? {};
        return {
          data: { data: mockLookups },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      };

      const result = await fetchEmployeeLookup({
        role: Role.TECHNICIAN,
        warehouseId: "warehouse-1",
        limit: 10,
      });

      expect(capturedUrl).toBe("/employees/lookup");
      expect(capturedParams).toEqual({
        role: Role.TECHNICIAN,
        warehouseId: "warehouse-1",
        limit: 10,
      });
      expect(result).toEqual(mockLookups);
    });
  });

  describe("fetchEmployeeById", () => {
    it("calls /employees/:id and returns EmployeeDto", async () => {
      const mockEmployee = createMockEmployeeDto({ status: "ACTIVE" });

      let capturedUrl = "";
      api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
        capturedUrl = config.url ?? "";
        return {
          data: { data: mockEmployee },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      };

      const result = await fetchEmployeeById("emp-1");
      expect(capturedUrl).toBe("/employees/emp-1");
      expect(result).toEqual(mockEmployee);
    });
  });

  describe("createEmployee and updateEmployee", () => {
    it("posts payload to /employees", async () => {
      let capturedMethod = "";
      let capturedUrl = "";
      let capturedData: unknown = null;

      api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
        capturedMethod = config.method ?? "";
        capturedUrl = config.url ?? "";
        capturedData = typeof config.data === "string" ? JSON.parse(config.data) : config.data;
        return {
          data: { data: { id: "new-emp" } },
          status: 201,
          statusText: "Created",
          headers: {},
          config,
        };
      };

      await createEmployee({
        name: "New Guy",
        email: "new@alfahd.local",
        role: Role.TECHNICIAN,
      });

      expect(capturedMethod.toLowerCase()).toBe("post");
      expect(capturedUrl).toBe("/employees");
      expect(capturedData).toEqual({
        name: "New Guy",
        email: "new@alfahd.local",
        role: Role.TECHNICIAN,
      });
    });

    it("patches /employees/:id with updates", async () => {
      let capturedMethod = "";
      let capturedUrl = "";

      api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
        capturedMethod = config.method ?? "";
        capturedUrl = config.url ?? "";
        return {
          data: { data: { id: "emp-1", name: "Updated Name" } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      };

      await updateEmployee("emp-1", { name: "Updated Name" });
      expect(capturedMethod.toLowerCase()).toBe("patch");
      expect(capturedUrl).toBe("/employees/emp-1");
    });

    it("patches /employees/:id/status with mandatory reason", async () => {
      let capturedUrl = "";
      let capturedData: unknown = null;

      api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
        capturedUrl = config.url ?? "";
        capturedData = typeof config.data === "string" ? JSON.parse(config.data) : config.data;
        return {
          data: { data: { id: "emp-1", status: "INACTIVE" } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      };

      await updateEmployeeStatus("emp-1", {
        status: "INACTIVE",
        reason: "Contract ended",
      });

      expect(capturedUrl).toBe("/employees/emp-1/status");
      expect(capturedData).toEqual({
        status: "INACTIVE",
        reason: "Contract ended",
      });
    });
  });

  describe("uploadEmployeePhoto", () => {
    it("posts multipart FormData with file field to /employees/:id/photo", async () => {
      let capturedMethod = "";
      let capturedUrl = "";
      let capturedFormData: FormData | undefined;

      api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
        capturedMethod = config.method ?? "";
        capturedUrl = config.url ?? "";
        capturedFormData = config.data as FormData;
        return {
          data: {
            data: {
              profilePhotoKey: "employees/photos/emp-1-photo",
              url: "https://cdn.example.com/employees/photos/emp-1-photo.jpg",
            },
          },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      };

      const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], "avatar.jpg", {
        type: "image/jpeg",
      });
      const result = await uploadEmployeePhoto("emp-1", file);

      expect(capturedMethod.toLowerCase()).toBe("post");
      expect(capturedUrl).toBe("/employees/emp-1/photo");
      expect(capturedFormData).toBeInstanceOf(FormData);
      expect(capturedFormData?.get("file")).toBe(file);
      expect(result).toEqual({
        profilePhotoKey: "employees/photos/emp-1-photo",
        url: "https://cdn.example.com/employees/photos/emp-1-photo.jpg",
      });
    });
  });
});

