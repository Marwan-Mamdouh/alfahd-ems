// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  PREVIEW_TICKET_ROUTES,
  PREVIEW_TICKETS,
  PREVIEW_TRACKING_MARKERS,
} from "@/phase3-proposal/fixtures";
import { TicketDetail } from "@/components/tickets/ticket-detail";
import { OSM_ATTRIBUTION, OSM_TILE_URL } from "../leaflet-constants";
import { TicketRouteViewer } from "../ticket-route-viewer";
import { TrackingMapPanel } from "../tracking-map-panel";
import { TrackingTechnicianList } from "../tracking-technician-list";

interface MockMarkerRecord {
  latLng: [number, number];
  options: Record<string, unknown>;
  handlers: Record<string, () => void>;
  openPopup: ReturnType<typeof vi.fn>;
  setLatLng: ReturnType<typeof vi.fn>;
  setIcon: ReturnType<typeof vi.fn>;
  setPopupContent: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
}

const leafletMocks = vi.hoisted(() => {
  const mapRemove = vi.fn();
  const mapFitBounds = vi.fn();
  const mapSetView = vi.fn();
  const mapPanTo = vi.fn();
  const mapInvalidateSize = vi.fn();
  const layerClear = vi.fn();
  const tileAddTo = vi.fn();
  const polylineAddTo = vi.fn();
  const markers: MockMarkerRecord[] = [];
  const polylines: Array<{ latLngs: [number, number][]; options: Record<string, unknown> }> = [];

  const mapFactory = vi.fn(() => ({
    fitBounds: mapFitBounds,
    setView: mapSetView,
    panTo: mapPanTo,
    invalidateSize: mapInvalidateSize,
    remove: mapRemove,
  }));

  const tileLayerFactory = vi.fn(() => ({
    addTo: tileAddTo,
  }));

  const layerGroupFactory = vi.fn(() => ({
    addTo: vi.fn().mockReturnThis(),
    clearLayers: layerClear,
  }));

  const markerFactory = vi.fn((latLng: [number, number], options: Record<string, unknown>) => {
    const record: MockMarkerRecord = {
      latLng,
      options,
      handlers: {},
      openPopup: vi.fn(),
      setLatLng: vi.fn((next: [number, number]) => {
        record.latLng = next;
      }),
      setIcon: vi.fn(),
      setPopupContent: vi.fn(),
      remove: vi.fn(),
    };
    markers.push(record);
    return {
      bindPopup: vi.fn().mockReturnThis(),
      on: vi.fn((event: string, cb: () => void) => {
        record.handlers[event] = cb;
      }),
      addTo: vi.fn().mockReturnThis(),
      openPopup: record.openPopup,
      setLatLng: record.setLatLng,
      setIcon: record.setIcon,
      setPopupContent: record.setPopupContent,
      remove: record.remove,
    };
  });

  const polylineFactory = vi.fn((latLngs: [number, number][], options: Record<string, unknown>) => {
    polylines.push({ latLngs, options });
    return { addTo: polylineAddTo };
  });

  const divIconFactory = vi.fn((options: Record<string, unknown>) => ({ options }));
  const latLngBoundsFactory = vi.fn((coords: [number, number][]) => ({ coords }));

  return {
    mapRemove,
    mapFitBounds,
    mapSetView,
    mapPanTo,
    mapInvalidateSize,
    layerClear,
    tileAddTo,
    polylineAddTo,
    markers,
    polylines,
    mapFactory,
    tileLayerFactory,
    layerGroupFactory,
    markerFactory,
    polylineFactory,
    divIconFactory,
    latLngBoundsFactory,
  };
});

vi.mock("leaflet/dist/leaflet.css", () => ({}));

vi.mock("leaflet", () => ({
  default: {
    map: leafletMocks.mapFactory,
    tileLayer: leafletMocks.tileLayerFactory,
    layerGroup: leafletMocks.layerGroupFactory,
    marker: leafletMocks.markerFactory,
    polyline: leafletMocks.polylineFactory,
    divIcon: leafletMocks.divIconFactory,
    latLngBounds: leafletMocks.latLngBoundsFactory,
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  leafletMocks.markers.length = 0;
  leafletMocks.polylines.length = 0;
});

afterEach(() => {
  cleanup();
});

describe("Live Tracking UI Components (M3c Leaflet + OpenStreetMap #159)", () => {
  it("renders loading, empty, and error states on TrackingMapPanel", () => {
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

  it("initializes real Leaflet/OSM map once, renders markers, handles selection sync & absent coords, and cleans up on unmount", async () => {
    const onSelectTechnician = vi.fn();
    const onSelectTicket = vi.fn();

    const { rerender, unmount } = render(
      <TrackingMapPanel
        markers={{ kind: "ready", value: PREVIEW_TRACKING_MARKERS }}
        selectedTechnicianId="tech-1"
        canViewTicket={true}
        onSelectTechnician={onSelectTechnician}
        onSelectTicket={onSelectTicket}
      />
    );

    await waitFor(() => expect(leafletMocks.mapFactory).toHaveBeenCalledTimes(1));

    // Verified tile layer URL and attribution
    expect(leafletMocks.tileLayerFactory).toHaveBeenCalledWith(OSM_TILE_URL, {
      attribution: OSM_ATTRIBUTION,
      maxZoom: 19,
    });
    expect(screen.getByText(/OpenStreetMap contributors/)).toBeDefined();
    expect(screen.getByTestId("tracking-located-count").textContent).toContain("3 / 4");

    // 3 markers with valid coordinates; tech-4 (null lat/lng) is NOT plotted
    expect(leafletMocks.markers).toHaveLength(3);
    expect(leafletMocks.markers.map((m) => m.latLng)).toEqual([
      [30.0561, 31.3301],
      [29.9602, 31.2569],
      [30.0444, 31.2357],
    ]);

    // Click marker #2 on map -> calls onSelectTechnician("tech-2")
    leafletMocks.markers[1].handlers.click();
    expect(onSelectTechnician).toHaveBeenCalledWith("tech-2");

    // Active ticket link works for authorized user
    fireEvent.click(screen.getByTestId("tracking-selected-ticket-link"));
    expect(onSelectTicket).toHaveBeenCalledWith("tck-1", "TCK-20261208-0001");

    // Rerendering with new selection does NOT re-initialize L.map
    rerender(
      <TrackingMapPanel
        markers={{ kind: "ready", value: PREVIEW_TRACKING_MARKERS }}
        selectedTechnicianId="tech-4"
        canViewTicket={true}
        onSelectTechnician={onSelectTechnician}
        onSelectTicket={onSelectTicket}
      />
    );
    expect(leafletMocks.mapFactory).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("tracking-unavailable-notice")).toBeDefined();
    expect(screen.getByTestId("tracking-selected-no-ticket")).toBeDefined();

    // Invalid NaN/out-of-range coordinates are ignored gracefully
    rerender(
      <TrackingMapPanel
        markers={{
          kind: "ready",
          value: [
            {
              ...PREVIEW_TRACKING_MARKERS[0],
              lat: Number.NaN,
              lng: 200,
            },
          ],
        }}
        selectedTechnicianId="tech-1"
        onSelectTechnician={onSelectTechnician}
      />
    );
    expect(screen.getByTestId("tracking-located-count").textContent).toContain("0 / 1");

    // Unmount cleans up Leaflet map instance
    unmount();
    expect(leafletMocks.mapRemove).toHaveBeenCalledTimes(1);
  });

  it("frames viewport once when valid coords first arrive, preserves zoom/pan on GPS updates, and pans cleanly on selection", async () => {
    const invalidOnly = [
      {
        ...PREVIEW_TRACKING_MARKERS[0],
        lat: null,
        lng: null,
      },
    ];

    const { rerender, unmount } = render(
      <TrackingMapPanel
        markers={{ kind: "ready", value: invalidOnly }}
        selectedTechnicianId={null}
        onSelectTechnician={vi.fn()}
      />
    );
    await waitFor(() => expect(leafletMocks.mapFactory).toHaveBeenCalledTimes(1));

    // Invalid/empty coordinates must NOT trigger fitBounds/setView or consume initial framing
    expect(leafletMocks.mapFitBounds).not.toHaveBeenCalled();
    expect(leafletMocks.mapSetView).not.toHaveBeenCalled();

    // First arrival of valid multiple coordinates frames ONCE via fitBounds
    rerender(
      <TrackingMapPanel
        markers={{ kind: "ready", value: PREVIEW_TRACKING_MARKERS }}
        selectedTechnicianId={null}
        onSelectTechnician={vi.fn()}
      />
    );
    expect(leafletMocks.mapFitBounds).toHaveBeenCalledTimes(1);
    expect(leafletMocks.mapSetView).not.toHaveBeenCalled();
    expect(leafletMocks.markers).toHaveLength(3);

    // Routine GPS ping updates markers in-place WITHOUT calling fitBounds, setView, or panTo
    const updatedMarkers = PREVIEW_TRACKING_MARKERS.map((m) =>
      m.technicianId === "tech-1" ? { ...m, lat: 30.0601, lng: 31.3355 } : m
    );
    rerender(
      <TrackingMapPanel
        markers={{ kind: "ready", value: updatedMarkers }}
        selectedTechnicianId={null}
        onSelectTechnician={vi.fn()}
      />
    );
    expect(leafletMocks.mapFitBounds).toHaveBeenCalledTimes(1);
    expect(leafletMocks.mapSetView).not.toHaveBeenCalled();
    expect(leafletMocks.mapPanTo).not.toHaveBeenCalled();
    expect(leafletMocks.markers[0].setLatLng).toHaveBeenLastCalledWith([30.0601, 31.3355]);

    // Selecting tech-2 pans gently using panTo (preserving zoom, never fitBounds/setView)
    rerender(
      <TrackingMapPanel
        markers={{ kind: "ready", value: updatedMarkers }}
        selectedTechnicianId="tech-2"
        onSelectTechnician={vi.fn()}
      />
    );
    expect(leafletMocks.mapPanTo).toHaveBeenCalledTimes(1);
    expect(leafletMocks.mapPanTo).toHaveBeenLastCalledWith([29.9602, 31.2569]);
    expect(leafletMocks.mapFitBounds).toHaveBeenCalledTimes(1);
    expect(leafletMocks.mapSetView).not.toHaveBeenCalled();
    const popupCountAfterSelect = leafletMocks.markers[1].openPopup.mock.calls.length;
    expect(popupCountAfterSelect).toBe(1);

    // Subsequent GPS update for the selected technician does NOT re-pan or reopen popup
    const updatedMarkers2 = updatedMarkers.map((m) =>
      m.technicianId === "tech-2" ? { ...m, lat: 29.965, lng: 31.26 } : m
    );
    rerender(
      <TrackingMapPanel
        markers={{ kind: "ready", value: updatedMarkers2 }}
        selectedTechnicianId="tech-2"
        onSelectTechnician={vi.fn()}
      />
    );
    expect(leafletMocks.mapPanTo).toHaveBeenCalledTimes(1);
    expect(leafletMocks.mapFitBounds).toHaveBeenCalledTimes(1);
    expect(leafletMocks.markers[1].openPopup).toHaveBeenCalledTimes(popupCountAfterSelect);

    // Selecting technician with missing coords (tech-4) does NOT call panTo
    rerender(
      <TrackingMapPanel
        markers={{ kind: "ready", value: updatedMarkers2 }}
        selectedTechnicianId="tech-4"
        onSelectTechnician={vi.fn()}
      />
    );
    expect(leafletMocks.mapPanTo).toHaveBeenCalledTimes(1);

    // Unmount and remount resets initialization ref so framing works again on new map instance
    unmount();
    expect(leafletMocks.mapRemove).toHaveBeenCalledTimes(1);

    render(
      <TrackingMapPanel
        markers={{ kind: "ready", value: [PREVIEW_TRACKING_MARKERS[0]] }}
        selectedTechnicianId={null}
        onSelectTechnician={vi.fn()}
      />
    );
    await waitFor(() => expect(leafletMocks.mapFactory).toHaveBeenCalledTimes(2));
    expect(leafletMocks.mapSetView).toHaveBeenCalledTimes(1);
    expect(leafletMocks.mapSetView).toHaveBeenCalledWith([30.0561, 31.3301], 14);
  });

  it("aligns TrackingTechnicianList with LiveTechnicianLocationDto fields, filters, and permission-gated ticket links", () => {
    const onSelectTechnician = vi.fn();
    const onFilterChange = vi.fn();
    const onSelectTicket = vi.fn();

    const { rerender } = render(
      <TrackingTechnicianList
        data={{ kind: "ready", value: PREVIEW_TRACKING_MARKERS }}
        filter={{ connection: "ALL", checkedIn: "ALL" }}
        selectedTechnicianId="tech-1"
        canViewTicket={true}
        onFilterChange={onFilterChange}
        onSelectTechnician={onSelectTechnician}
        onSelectTicket={onSelectTicket}
      />
    );

    // Online & offline, checked-in & not checked-in, absent location badges
    expect(screen.getAllByTestId("tracking-connection-online")).toHaveLength(2);
    expect(screen.getAllByTestId("tracking-connection-offline")).toHaveLength(2);
    expect(screen.getAllByTestId("tracking-checkin-yes")).toHaveLength(3);
    expect(screen.getAllByTestId("tracking-checkin-no")).toHaveLength(1);
    expect(screen.getAllByTestId("tracking-location-unavailable")).toHaveLength(1);

    // Missing timestamp fallback on tech-4
    expect(screen.getByTestId("tracking-timestamp-tech-4").textContent).toContain("لم يُسجّل تحديث");

    // Active ticket link & empty ticket state
    fireEvent.click(screen.getByTestId("tracking-active-ticket-tech-1"));
    expect(onSelectTicket).toHaveBeenCalledWith("tck-1", "TCK-20261208-0001");
    expect(screen.getByTestId("tracking-no-ticket-tech-2").textContent).toContain(
      "لا توجد تذكرة نشطة"
    );

    // List-to-map selection
    fireEvent.click(screen.getByTestId("tracking-list-item-tech-2"));
    expect(onSelectTechnician).toHaveBeenCalledWith("tech-2");

    // Filter callbacks
    fireEvent.change(screen.getByTestId("tracking-search-input"), {
      target: { value: "أحمد" },
    });
    expect(onFilterChange).toHaveBeenLastCalledWith({
      connection: "ALL",
      checkedIn: "ALL",
      search: "أحمد",
    });

    fireEvent.change(screen.getByTestId("tracking-connection-filter"), {
      target: { value: "ONLINE" },
    });
    expect(onFilterChange).toHaveBeenLastCalledWith({
      connection: "ONLINE",
      checkedIn: "ALL",
    });

    fireEvent.change(screen.getByTestId("tracking-checkin-filter"), {
      target: { value: "CHECKED_IN" },
    });
    expect(onFilterChange).toHaveBeenLastCalledWith({
      connection: "ALL",
      checkedIn: "CHECKED_IN",
    });

    // Without ticket view permission, active ticket is read-only (no clickable navigation button)
    rerender(
      <TrackingTechnicianList
        data={{ kind: "ready", value: PREVIEW_TRACKING_MARKERS }}
        filter={{ connection: "ALL", checkedIn: "ALL" }}
        selectedTechnicianId="tech-1"
        canViewTicket={false}
        onFilterChange={onFilterChange}
        onSelectTechnician={onSelectTechnician}
        onSelectTicket={onSelectTicket}
      />
    );
    expect(screen.queryByTestId("tracking-active-ticket-tech-1")).toBeNull();
    expect(screen.getByTestId("tracking-active-ticket-readonly-tech-1")).toBeDefined();
  });
});

describe("TicketRouteViewer & TicketDetail Route History Tab (#159)", () => {
  it("enforces route access permissions (fail-closed) and renders loading, error, empty, single-point, and ordered polyline", async () => {
    const retry = vi.fn();

    // Unauthorized -> fail-closed
    const { rerender } = render(
      <TicketRouteViewer
        ticketNumber="TCK-20261208-0001"
        routeState={{ kind: "ready", value: PREVIEW_TICKET_ROUTES["tck-1"] }}
        canViewRoute={false}
      />
    );
    expect(screen.getByTestId("ticket-route-forbidden")).toBeDefined();
    expect(leafletMocks.mapFactory).not.toHaveBeenCalled();

    // Loading & error
    rerender(
      <TicketRouteViewer
        ticketNumber="TCK-20261208-0001"
        routeState={{ kind: "loading" }}
        canViewRoute={true}
      />
    );
    expect(screen.getByRole("status")).toBeDefined();

    rerender(
      <TicketRouteViewer
        ticketNumber="TCK-20261208-0001"
        routeState={{ kind: "error", message: "تعذر جلب المسار", retry }}
        canViewRoute={true}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /إعادة المحاولة/ }));
    expect(retry).toHaveBeenCalledTimes(1);

    // Empty route
    rerender(
      <TicketRouteViewer
        ticketNumber="TCK-20261208-0002"
        routeState={{ kind: "empty" }}
        canViewRoute={true}
      />
    );
    expect(screen.getByTestId("ticket-route-empty")).toBeDefined();

    // Single-point route -> sets view without polyline
    const singlePoint = [PREVIEW_TICKET_ROUTES["tck-1"][0]];
    rerender(
      <TicketRouteViewer
        ticketNumber="TCK-20261208-0001"
        routeState={{ kind: "ready", value: singlePoint }}
        canViewRoute={true}
      />
    );
    await waitFor(() => expect(leafletMocks.mapFactory).toHaveBeenCalledTimes(1));
    expect(leafletMocks.mapSetView).toHaveBeenCalledWith([30.0498, 31.3182], 15);
    expect(leafletMocks.polylines).toHaveLength(0);
    expect(leafletMocks.markers).toHaveLength(1);

    // Ordered multi-point polyline (input array not mutated)
    const pointsSnapshot = [...PREVIEW_TICKET_ROUTES["tck-1"]];
    rerender(
      <TicketRouteViewer
        ticketNumber="TCK-20261208-0001"
        routeState={{ kind: "ready", value: pointsSnapshot }}
        canViewRoute={true}
      />
    );
    expect(leafletMocks.polylines).toHaveLength(1);
    expect(leafletMocks.polylines[0].latLngs).toEqual([
      [30.0498, 31.3182],
      [30.0521, 31.3229],
      [30.0545, 31.3274],
      [30.0561, 31.3301],
    ]);
    expect(pointsSnapshot).toEqual(PREVIEW_TICKET_ROUTES["tck-1"]);
  });

  it("renders Route tab in TicketDetail, loads route map, and cleans up Leaflet when switching back to overview", async () => {
    const onOpenRouteTab = vi.fn();

    render(
      <TicketDetail
        data={{ kind: "ready", value: PREVIEW_TICKETS[0] }}
        canViewRoute={true}
        routeState={{ kind: "ready", value: PREVIEW_TICKET_ROUTES["tck-1"] }}
        onOpenRouteTab={onOpenRouteTab}
      />
    );

    // Starts on overview tab
    expect(screen.getByTestId("ticket-history-timeline")).toBeDefined();
    expect(screen.queryByTestId("ticket-route-viewer")).toBeNull();

    // Switch to Route tab
    fireEvent.click(screen.getByTestId("ticket-tab-route"));
    expect(onOpenRouteTab).toHaveBeenCalledWith(PREVIEW_TICKETS[0]);
    expect(screen.getByTestId("ticket-route-viewer")).toBeDefined();
    await waitFor(() => expect(leafletMocks.mapFactory).toHaveBeenCalledTimes(1));

    // Switch back to overview tab -> cleans up Leaflet map instance
    fireEvent.click(screen.getByTestId("ticket-tab-overview"));
    expect(screen.queryByTestId("ticket-route-viewer")).toBeNull();
    expect(leafletMocks.mapRemove).toHaveBeenCalledTimes(1);
  });

  it("hides Route tab and blocks onOpenRouteTab when unauthorized even if routeState is provided, and fails back when permission is revoked", async () => {
    const onOpenRouteTab = vi.fn();

    // 1. canViewRoute={false} with routeState supplied -> Route tab hidden & callback never fired
    const { rerender } = render(
      <TicketDetail
        data={{ kind: "ready", value: PREVIEW_TICKETS[0] }}
        canViewRoute={false}
        routeState={{ kind: "ready", value: PREVIEW_TICKET_ROUTES["tck-1"] }}
        onOpenRouteTab={onOpenRouteTab}
      />
    );
    expect(screen.queryByTestId("ticket-detail-tabs")).toBeNull();
    expect(screen.queryByTestId("ticket-tab-route")).toBeNull();
    expect(screen.queryByTestId("ticket-route-viewer")).toBeNull();
    expect(onOpenRouteTab).not.toHaveBeenCalled();

    // 2. Missing canViewRoute (undefined) -> fails closed
    rerender(
      <TicketDetail
        data={{ kind: "ready", value: PREVIEW_TICKETS[0] }}
        routeState={{ kind: "ready", value: PREVIEW_TICKET_ROUTES["tck-1"] }}
        onOpenRouteTab={onOpenRouteTab}
      />
    );
    expect(screen.queryByTestId("ticket-tab-route")).toBeNull();
    expect(onOpenRouteTab).not.toHaveBeenCalled();

    // 3. Grant permission -> open Route tab -> revoke permission -> returns to overview without exposing route
    rerender(
      <TicketDetail
        data={{ kind: "ready", value: PREVIEW_TICKETS[0] }}
        canViewRoute={true}
        routeState={{ kind: "ready", value: PREVIEW_TICKET_ROUTES["tck-1"] }}
        onOpenRouteTab={onOpenRouteTab}
      />
    );
    fireEvent.click(screen.getByTestId("ticket-tab-route"));
    expect(onOpenRouteTab).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("ticket-route-viewer")).toBeDefined();

    rerender(
      <TicketDetail
        data={{ kind: "ready", value: PREVIEW_TICKETS[0] }}
        canViewRoute={false}
        routeState={{ kind: "ready", value: PREVIEW_TICKET_ROUTES["tck-1"] }}
        onOpenRouteTab={onOpenRouteTab}
      />
    );
    expect(screen.queryByTestId("ticket-route-viewer")).toBeNull();
    expect(screen.queryByTestId("ticket-tab-route")).toBeNull();
    expect(screen.getByTestId("ticket-history-timeline")).toBeDefined();
    expect(onOpenRouteTab).toHaveBeenCalledTimes(1);
  });
});
