// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PREVIEW_TRACKING_MARKERS } from "@/phase3-proposal/fixtures";
import { TrackingMapPanel } from "../tracking-map-panel";
import { TrackingTechnicianList } from "../tracking-technician-list";

afterEach(() => {
  cleanup();
});

describe("Live Tracking UI Components (M3c Structure)", () => {
  it("renders loading, empty, and error states on TrackingMapPanel and TrackingTechnicianList", () => {
    const retry = vi.fn();
    const { rerender } = render(
      <TrackingMapPanel
        markers={{ kind: "loading" }}
        selectedTechnicianId={null}
        onSelectTechnician={vi.fn()}
      />
    );
    expect(screen.getByRole("status")).toBeDefined();

    rerender(
      <TrackingMapPanel
        markers={{ kind: "empty" }}
        selectedTechnicianId={null}
        onSelectTechnician={vi.fn()}
      />
    );
    expect(screen.getByText("لا توجد مواقع فنيين للعرض")).toBeDefined();

    rerender(
      <TrackingMapPanel
        markers={{ kind: "error", message: "تعذر الاتصال", retry }}
        selectedTechnicianId={null}
        onSelectTechnician={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /إعادة المحاولة/ }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("renders Leaflet/OSM slot, markers, unavailable location notice, and list filter callbacks", () => {
    const onSelectTechnician = vi.fn();
    const onFilterChange = vi.fn();

    const { rerender } = render(
      <div>
        <TrackingTechnicianList
          data={{ kind: "ready", value: PREVIEW_TRACKING_MARKERS }}
          filter={{ availability: "ALL" }}
          selectedTechnicianId="tech-1"
          onFilterChange={onFilterChange}
          onSelectTechnician={onSelectTechnician}
        />
        <TrackingMapPanel
          markers={{ kind: "ready", value: PREVIEW_TRACKING_MARKERS }}
          selectedTechnicianId="tech-1"
          onSelectTechnician={onSelectTechnician}
        />
      </div>
    );

    const mapRegion = screen.getByRole("region", { name: "خريطة مواقع الفنيين" });
    expect(mapRegion.getAttribute("data-map-engine")).toBe("leaflet-osm-slot");
    expect(screen.getByText(/OpenStreetMap contributors/)).toBeDefined();
    expect(screen.getByTestId("tracking-selected-overlay").textContent).toContain(
      "TCK-20261208-0001"
    );

    // Click marker tech-2 on map
    fireEvent.click(screen.getByTestId("tracking-marker-tech-2"));
    expect(onSelectTechnician).toHaveBeenCalledWith("tech-2");

    // Search & filter in list
    fireEvent.change(screen.getByTestId("tracking-search-input"), {
      target: { value: "أحمد" },
    });
    expect(onFilterChange).toHaveBeenCalledWith({
      availability: "ALL",
      search: "أحمد",
    });

    // Select LOCATION_UNAVAILABLE technician tech-4 -> shows unavailable notice
    expect(screen.queryByTestId("tracking-marker-tech-4")).toBeNull();
    rerender(
      <TrackingMapPanel
        markers={{ kind: "ready", value: PREVIEW_TRACKING_MARKERS }}
        selectedTechnicianId="tech-4"
        onSelectTechnician={onSelectTechnician}
      />
    );
    expect(screen.getByTestId("tracking-unavailable-notice")).toBeDefined();
  });
});
