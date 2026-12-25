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
  popupContent?: unknown;
  popupOptions?: Record<string, unknown>;
  handlers: Record<string, () => void>;
  bindPopup: ReturnType<typeof vi.fn>;
  openPopup: ReturnType<typeof vi.fn>;
  setLatLng: ReturnType<typeof vi.fn>;
  setIcon: ReturnType<typeof vi.fn>;
  setPopupContent: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
  removeFrom: ReturnType<typeof vi.fn>;
  addTo: ReturnType<typeof vi.fn>;
  handle: Record<string, unknown>;
}

const leafletMocks = vi.hoisted(() => {
  const mapRemove = vi.fn();
  const mapFitBounds = vi.fn();
  const mapSetView = vi.fn();
  const mapPanTo = vi.fn();
  const mapClosePopup = vi.fn();
  const mapInvalidateSize = vi.fn();
  const layerClear = vi.fn();
  const layerAdd = vi.fn();
  const layerRemove = vi.fn();
  const tileAddTo = vi.fn();
  const polylineAddTo = vi.fn();
  const markers: MockMarkerRecord[] = [];
  const layerGroupMembers = new Set<unknown>();
  const polylines: Array<{ latLngs: [number, number][]; options: Record<string, unknown> }> = [];

  const mapFactory = vi.fn(() => ({
    fitBounds: mapFitBounds,
    setView: mapSetView,
    panTo: mapPanTo,
    closePopup: mapClosePopup,
    invalidateSize: mapInvalidateSize,
    remove: mapRemove,
  }));

  const tileLayerFactory = vi.fn(() => ({
    addTo: tileAddTo,
  }));

  const layerGroupFactory = vi.fn(() => {
    const group = {
      addTo: vi.fn().mockReturnThis(),
      addLayer: vi.fn((layer: unknown) => {
        layerAdd(layer);
        layerGroupMembers.add(layer);
        return group;
      }),
      removeLayer: vi.fn((layer: unknown) => {
        layerRemove(layer);
        layerGroupMembers.delete(layer);
        return group;
      }),
      hasLayer: vi.fn((layer: unknown) => layerGroupMembers.has(layer)),
      getLayers: vi.fn(() => Array.from(layerGroupMembers)),
      clearLayers: vi.fn(() => {
        layerClear();
        layerGroupMembers.clear();
      }),
    };
    return group;
  });

  const markerFactory = vi.fn((latLng: [number, number], options: Record<string, unknown>) => {
    const handle: Record<string, unknown> = {};
    const record: MockMarkerRecord = {
      latLng,
      options,
      popupContent: undefined,
      popupOptions: undefined,
      handlers: {},
      bindPopup: vi.fn((content: unknown, popupOpts?: Record<string, unknown>) => {
        record.popupContent = content;
        record.popupOptions = popupOpts;
        return handle;
      }),
      openPopup: vi.fn(),
      setLatLng: vi.fn((next: [number, number]) => {
        record.latLng = next;
      }),
      setIcon: vi.fn(),
      setPopupContent: vi.fn((content: unknown) => {
        record.popupContent = content;
      }),
      // Faithfully models Leaflet 1.9.4: Marker.remove() does NOT remove from LayerGroup.
      remove: vi.fn(),
      removeFrom: vi.fn((group: { removeLayer?: (layer: unknown) => void }) => {
        group.removeLayer?.(handle);
        return handle;
      }),
      addTo: vi.fn((group: { addLayer?: (layer: unknown) => void }) => {
        group.addLayer?.(handle);
        return handle;
      }),
      handle,
    };
    Object.assign(handle, {
      bindPopup: record.bindPopup,
      on: vi.fn((event: string, cb: () => void) => {
        record.handlers[event] = cb;
      }),
      addTo: record.addTo,
      openPopup: record.openPopup,
      setLatLng: record.setLatLng,
      setIcon: record.setIcon,
      setPopupContent: record.setPopupContent,
      remove: record.remove,
      removeFrom: record.removeFrom,
    });
    markers.push(record);
    return handle;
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
    mapClosePopup,
    mapInvalidateSize,
    layerClear,
    layerAdd,
    layerRemove,
    layerGroupMembers,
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
  leafletMocks.layerGroupMembers.clear();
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

    // Verified tile layer URL, attribution, and clean Arabic legend copy (no raw DTO field names)
    expect(leafletMocks.tileLayerFactory).toHaveBeenCalledWith(OSM_TILE_URL, {
      attribution: OSM_ATTRIBUTION,
      maxZoom: 19,
    });
    expect(screen.getByText(/OpenStreetMap contributors/)).toBeDefined();
    expect(screen.getAllByText("متصل الآن").length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/isOnline/)).toBeNull();
    expect(screen.getByTestId("tracking-located-count").textContent).toContain("3 / 4");

    // Initial preselected technician ("tech-1") must NOT override initial fitBounds overview
    expect(leafletMocks.mapFitBounds).toHaveBeenCalledTimes(1);
    expect(leafletMocks.mapPanTo).not.toHaveBeenCalled();

    // Popups are bound with { autoPan: false } so openPopup never competes with panTo
    for (const marker of leafletMocks.markers) {
      expect(marker.popupOptions).toEqual({ autoPan: false });
    }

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

  it("removes stale markers from LayerGroup, preserves map instance on ready-empty filter results, and restores markers cleanly", async () => {
    const { rerender } = render(
      <TrackingMapPanel
        markers={{ kind: "ready", value: PREVIEW_TRACKING_MARKERS }}
        selectedTechnicianId="tech-1"
        onSelectTechnician={vi.fn()}
      />
    );
    await waitFor(() => expect(leafletMocks.mapFactory).toHaveBeenCalledTimes(1));
    expect(leafletMocks.layerGroupMembers.size).toBe(3);

    // Filter down to a single technician -> removes the other 2 from LayerGroup (not just map)
    rerender(
      <TrackingMapPanel
        markers={{ kind: "ready", value: [PREVIEW_TRACKING_MARKERS[0]] }}
        selectedTechnicianId="tech-1"
        onSelectTechnician={vi.fn()}
      />
    );
    expect(leafletMocks.layerGroupMembers.size).toBe(1);
    expect(leafletMocks.layerRemove).toHaveBeenCalledTimes(2);
    expect(leafletMocks.layerRemove).toHaveBeenCalledWith(leafletMocks.markers[1].handle);
    expect(leafletMocks.layerRemove).toHaveBeenCalledWith(leafletMocks.markers[2].handle);
    expect(leafletMocks.markers[1].remove).not.toHaveBeenCalled();
    expect(leafletMocks.markers[2].remove).not.toHaveBeenCalled();

    // Filter returns 0 ready results -> keeps Leaflet map mounted, removes remaining marker, shows notice
    rerender(
      <TrackingMapPanel
        markers={{ kind: "ready", value: [] }}
        selectedTechnicianId="tech-1"
        onSelectTechnician={vi.fn()}
      />
    );
    expect(leafletMocks.mapFactory).toHaveBeenCalledTimes(1);
    expect(leafletMocks.mapRemove).not.toHaveBeenCalled();
    expect(leafletMocks.layerGroupMembers.size).toBe(0);
    expect(screen.getByTestId("tracking-located-count").textContent).toContain("0 / 0");
    expect(screen.getByTestId("tracking-empty-filter-notice")).toBeDefined();

    // Clearing filter restores all 3 markers without recreating the map or duplicating layers
    rerender(
      <TrackingMapPanel
        markers={{ kind: "ready", value: PREVIEW_TRACKING_MARKERS }}
        selectedTechnicianId="tech-1"
        onSelectTechnician={vi.fn()}
      />
    );
    expect(leafletMocks.mapFactory).toHaveBeenCalledTimes(1);
    expect(leafletMocks.mapRemove).not.toHaveBeenCalled();
    expect(leafletMocks.layerGroupMembers.size).toBe(3);
    expect(screen.queryByTestId("tracking-empty-filter-notice")).toBeNull();
    // Initial framing must NOT reset after temporary empty filter result
    expect(leafletMocks.mapFitBounds).toHaveBeenCalledTimes(1);
  });

  it("pans once when delayed coordinates arrive for an explicitly selected technician and handles empty initial data", async () => {
    // 1. Mount with empty ready data and preselected tech-1 -> no framing or panTo yet
    const { rerender } = render(
      <TrackingMapPanel
        markers={{ kind: "ready", value: [] }}
        selectedTechnicianId="tech-1"
        onSelectTechnician={vi.fn()}
      />
    );
    await waitFor(() => expect(leafletMocks.mapFactory).toHaveBeenCalledTimes(1));
    expect(leafletMocks.mapFitBounds).not.toHaveBeenCalled();
    expect(leafletMocks.mapSetView).not.toHaveBeenCalled();
    expect(leafletMocks.mapPanTo).not.toHaveBeenCalled();

    // 2. Deliver initial markers with preselected tech-1 -> fitBounds runs WITHOUT overriding panTo
    rerender(
      <TrackingMapPanel
        markers={{ kind: "ready", value: PREVIEW_TRACKING_MARKERS }}
        selectedTechnicianId="tech-1"
        onSelectTechnician={vi.fn()}
      />
    );
    expect(leafletMocks.mapFitBounds).toHaveBeenCalledTimes(1);
    expect(leafletMocks.mapPanTo).not.toHaveBeenCalled();

    // 3. Clear and reselect tech-1 -> explicit selection pans once
    rerender(
      <TrackingMapPanel
        markers={{ kind: "ready", value: PREVIEW_TRACKING_MARKERS }}
        selectedTechnicianId={null}
        onSelectTechnician={vi.fn()}
      />
    );
    rerender(
      <TrackingMapPanel
        markers={{ kind: "ready", value: PREVIEW_TRACKING_MARKERS }}
        selectedTechnicianId="tech-1"
        onSelectTechnician={vi.fn()}
      />
    );
    expect(leafletMocks.mapPanTo).toHaveBeenCalledTimes(1);
    expect(leafletMocks.mapPanTo).toHaveBeenLastCalledWith([30.0561, 31.3301]);

    // 4. Select tech-4 (missing coordinates) -> no panTo
    rerender(
      <TrackingMapPanel
        markers={{ kind: "ready", value: PREVIEW_TRACKING_MARKERS }}
        selectedTechnicianId="tech-4"
        onSelectTechnician={vi.fn()}
      />
    );
    expect(leafletMocks.mapPanTo).toHaveBeenCalledTimes(1);

    // 5. Deliver tech-4's first valid coordinates -> pans ONCE to tech-4
    const withTech4Coords = PREVIEW_TRACKING_MARKERS.map((m) =>
      m.technicianId === "tech-4" ? { ...m, lat: 30.0912, lng: 31.3489 } : m
    );
    rerender(
      <TrackingMapPanel
        markers={{ kind: "ready", value: withTech4Coords }}
        selectedTechnicianId="tech-4"
        onSelectTechnician={vi.fn()}
      />
    );
    expect(leafletMocks.mapPanTo).toHaveBeenCalledTimes(2);
    expect(leafletMocks.mapPanTo).toHaveBeenLastCalledWith([30.0912, 31.3489]);

    // 6. Deliver subsequent GPS update for tech-4 -> NO repeated panTo (no follow mode)
    const withTech4Moved = withTech4Coords.map((m) =>
      m.technicianId === "tech-4" ? { ...m, lat: 30.0999, lng: 31.3555 } : m
    );
    rerender(
      <TrackingMapPanel
        markers={{ kind: "ready", value: withTech4Moved }}
        selectedTechnicianId="tech-4"
        onSelectTechnician={vi.fn()}
      />
    );
    expect(leafletMocks.mapPanTo).toHaveBeenCalledTimes(2);
    expect(leafletMocks.mapFitBounds).toHaveBeenCalledTimes(1);
  });

  it("closes stale popup when selection clears to null and re-pans & re-opens popup on reselection", async () => {
    const { rerender } = render(
      <TrackingMapPanel
        markers={{ kind: "ready", value: PREVIEW_TRACKING_MARKERS }}
        selectedTechnicianId="tech-1"
        onSelectTechnician={vi.fn()}
      />
    );
    await waitFor(() => expect(leafletMocks.mapFactory).toHaveBeenCalledTimes(1));

    const tech1Marker = leafletMocks.markers[0];
    expect(tech1Marker.openPopup).toHaveBeenCalledTimes(1);
    expect(leafletMocks.mapClosePopup).not.toHaveBeenCalled();

    // Clear selection -> closes popup
    rerender(
      <TrackingMapPanel
        markers={{ kind: "ready", value: PREVIEW_TRACKING_MARKERS }}
        selectedTechnicianId={null}
        onSelectTechnician={vi.fn()}
      />
    );
    expect(leafletMocks.mapClosePopup).toHaveBeenCalledTimes(1);

    // Re-select tech-1 -> pans to tech-1 and re-opens popup
    rerender(
      <TrackingMapPanel
        markers={{ kind: "ready", value: PREVIEW_TRACKING_MARKERS }}
        selectedTechnicianId="tech-1"
        onSelectTechnician={vi.fn()}
      />
    );
    expect(leafletMocks.mapPanTo).toHaveBeenCalledTimes(1);
    expect(leafletMocks.mapPanTo).toHaveBeenLastCalledWith([30.0561, 31.3301]);
    expect(tech1Marker.openPopup).toHaveBeenCalledTimes(2);
  });

  it("closes popup on unlocated technician selection and re-pans + re-opens popup when returning to tech-1", async () => {
    const { rerender } = render(
      <TrackingMapPanel
        markers={{ kind: "ready", value: PREVIEW_TRACKING_MARKERS }}
        selectedTechnicianId="tech-1"
        onSelectTechnician={vi.fn()}
      />
    );
    await waitFor(() => expect(leafletMocks.mapFactory).toHaveBeenCalledTimes(1));

    const tech1Marker = leafletMocks.markers[0];
    expect(tech1Marker.openPopup).toHaveBeenCalledTimes(1);
    expect(leafletMocks.mapPanTo).not.toHaveBeenCalled();

    // Switch from tech-1 -> tech-4 (no coords) -> closes stale popup without panning
    rerender(
      <TrackingMapPanel
        markers={{ kind: "ready", value: PREVIEW_TRACKING_MARKERS }}
        selectedTechnicianId="tech-4"
        onSelectTechnician={vi.fn()}
      />
    );
    expect(leafletMocks.mapClosePopup).toHaveBeenCalledTimes(1);
    expect(leafletMocks.mapPanTo).not.toHaveBeenCalled();

    // Return from tech-4 -> tech-1 -> re-pans and re-opens tech-1's popup
    rerender(
      <TrackingMapPanel
        markers={{ kind: "ready", value: PREVIEW_TRACKING_MARKERS }}
        selectedTechnicianId="tech-1"
        onSelectTechnician={vi.fn()}
      />
    );
    expect(leafletMocks.mapPanTo).toHaveBeenCalledTimes(1);
    expect(leafletMocks.mapPanTo).toHaveBeenLastCalledWith([30.0561, 31.3301]);
    expect(tech1Marker.openPopup).toHaveBeenCalledTimes(2);
  });

  it("formats null or invalid lastUpdatedAt in marker popup as 'لم يُسجّل تحديث'", async () => {
    const tech4LocatedNoTimestamp = {
      ...PREVIEW_TRACKING_MARKERS[3],
      lat: 30.081,
      lng: 31.321,
      lastUpdatedAt: null,
    };

    const { rerender } = render(
      <TrackingMapPanel
        markers={{ kind: "ready", value: [tech4LocatedNoTimestamp] }}
        selectedTechnicianId="tech-4"
        onSelectTechnician={vi.fn()}
      />
    );
    await waitFor(() => expect(leafletMocks.mapFactory).toHaveBeenCalledTimes(1));

    const popupEl = leafletMocks.markers[0].popupContent as HTMLElement;
    expect(popupEl.textContent).toContain("آخر تحديث: لم يُسجّل تحديث");

    rerender(
      <TrackingMapPanel
        markers={{
          kind: "ready",
          value: [{ ...tech4LocatedNoTimestamp, lastUpdatedAt: "not-a-valid-date" }],
        }}
        selectedTechnicianId="tech-4"
        onSelectTechnician={vi.fn()}
      />
    );
    const updatedPopupEl = leafletMocks.markers[0].popupContent as HTMLElement;
    expect(updatedPopupEl.textContent).toContain("آخر تحديث: لم يُسجّل تحديث");
  });

  it("renders permission-gated clickable ticket link inside marker popup", async () => {
    const onSelectTicket = vi.fn();

    const { rerender } = render(
      <TrackingMapPanel
        markers={{ kind: "ready", value: PREVIEW_TRACKING_MARKERS }}
        selectedTechnicianId="tech-1"
        canViewTicket={true}
        onSelectTechnician={vi.fn()}
        onSelectTicket={onSelectTicket}
      />
    );
    await waitFor(() => expect(leafletMocks.mapFactory).toHaveBeenCalledTimes(1));

    const tech1PopupWithPermission = leafletMocks.markers[0].popupContent as HTMLElement;
    const ticketBtn = tech1PopupWithPermission.querySelector<HTMLButtonElement>(
      '[data-testid="tracking-popup-ticket-tech-1"]'
    );
    expect(ticketBtn).not.toBeNull();
    if (!ticketBtn) throw new Error("Expected popup ticket button");
    expect(ticketBtn.textContent).toContain("TCK-20261208-0001");

    fireEvent.click(ticketBtn);
    expect(onSelectTicket).toHaveBeenCalledTimes(1);
    expect(onSelectTicket).toHaveBeenCalledWith("tck-1", "TCK-20261208-0001");

    // Revoke permission -> popup renders plain text without clickable button
    rerender(
      <TrackingMapPanel
        markers={{ kind: "ready", value: PREVIEW_TRACKING_MARKERS }}
        selectedTechnicianId="tech-1"
        canViewTicket={false}
        onSelectTechnician={vi.fn()}
        onSelectTicket={onSelectTicket}
      />
    );
    const tech1PopupWithoutPermission = leafletMocks.markers[0].popupContent as HTMLElement;
    expect(
      tech1PopupWithoutPermission.querySelector('[data-testid="tracking-popup-ticket-tech-1"]')
    ).toBeNull();
    expect(tech1PopupWithoutPermission.textContent).toContain("التذكرة النشطة: TCK-20261208-0001");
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

  it("resets activeTab to overview when switching tickets without an external key and never leaks previous route", async () => {
    const onOpenRouteTab = vi.fn();
    const ticketA = PREVIEW_TICKETS[0];
    const ticketB = PREVIEW_TICKETS[1];

    // 1. Render Ticket A and open its Route tab
    const { rerender } = render(
      <TicketDetail
        data={{ kind: "ready", value: ticketA }}
        canViewRoute={true}
        routeState={{ kind: "ready", value: PREVIEW_TICKET_ROUTES["tck-1"] }}
        onOpenRouteTab={onOpenRouteTab}
      />
    );
    fireEvent.click(screen.getByTestId("ticket-tab-route"));
    expect(onOpenRouteTab).toHaveBeenCalledTimes(1);
    expect(onOpenRouteTab).toHaveBeenLastCalledWith(ticketA);
    expect(screen.getByTestId("ticket-route-viewer")).toBeDefined();
    await waitFor(() => expect(leafletMocks.mapFactory).toHaveBeenCalledTimes(1));

    // 2. Rerender the same TicketDetail with Ticket B (no external React key)
    rerender(
      <TicketDetail
        data={{ kind: "ready", value: ticketB }}
        canViewRoute={true}
        routeState={{ kind: "ready", value: PREVIEW_TICKET_ROUTES["tck-1"] }}
        onOpenRouteTab={onOpenRouteTab}
      />
    );

    // 3. Overview tab is active, Ticket A route is absent, and callback is NOT called automatically
    expect(screen.getByTestId("ticket-history-timeline")).toBeDefined();
    expect(screen.queryByTestId("ticket-route-viewer")).toBeNull();
    expect(screen.queryByText(ticketA.ticketNumber)).toBeNull();
    expect(onOpenRouteTab).toHaveBeenCalledTimes(1);
    expect(leafletMocks.mapRemove).toHaveBeenCalledTimes(1);

    // 4. Opening Ticket B's Route tab requests route for Ticket B
    fireEvent.click(screen.getByTestId("ticket-tab-route"));
    expect(onOpenRouteTab).toHaveBeenCalledTimes(2);
    expect(onOpenRouteTab).toHaveBeenLastCalledWith(ticketB);
    expect(screen.getByTestId("ticket-route-viewer")).toBeDefined();
  });
});
