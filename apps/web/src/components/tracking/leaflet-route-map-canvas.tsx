"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import type { TicketRoutePointDto } from "@/phase3-proposal/contracts";
import { DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM } from "./leaflet-constants";
import { buildPopupElement, createCircleDivIcon, useLeafletMap } from "./leaflet-map-utils";
import { filterValidRoutePoints, formatTrackingTimestamp } from "./tracking-helpers";

export interface LeafletRouteMapCanvasProps {
  points: readonly TicketRoutePointDto[];
  ticketNumber: string;
}

function createEndpointIcon(kind: "start" | "end"): L.DivIcon {
  return createCircleDivIcon({
    className: `alfahd-leaflet-route-${kind}`,
    backgroundColor: kind === "start" ? "#0284c7" : "#059669",
    boxShadow: "0 2px 6px rgba(0,0,0,0.3)",
  });
}

function addRouteEndpointMarker(
  layerGroup: L.LayerGroup,
  point: TicketRoutePointDto,
  kind: "start" | "end",
  ticketNumber: string
) {
  const isStart = kind === "start";
  const label = isStart ? "نقطة بداية المسار" : "آخر نقطة مسجلة";
  const marker = L.marker([point.lat, point.lng], {
    icon: createEndpointIcon(kind),
    title: `${label} (${ticketNumber})`,
    alt: isStart ? "نقطة البداية" : "آخر نقطة مسجلة",
  });
  marker.bindPopup(
    buildPopupElement([
      { text: label, strong: true },
      { text: formatTrackingTimestamp(point.recordedAt) },
      { text: `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`, dir: "ltr" },
    ])
  );
  marker.addTo(layerGroup);
}

export function LeafletRouteMapCanvas({ points, ticketNumber }: LeafletRouteMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useLeafletMap(containerRef);

  useEffect(() => {
    const mounted = instanceRef.current;
    if (!mounted) return;

    const { map, layerGroup } = mounted;
    layerGroup.clearLayers();

    const validPoints = filterValidRoutePoints(points);
    if (validPoints.length === 0) {
      map.setView(DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM);
      return;
    }

    const latLngs: [number, number][] = validPoints.map((pt) => [pt.lat, pt.lng]);

    if (latLngs.length >= 2) {
      L.polyline(latLngs, {
        color: "#0d9488",
        weight: 4,
        opacity: 0.9,
      }).addTo(layerGroup);
    }

    addRouteEndpointMarker(layerGroup, validPoints[0], "start", ticketNumber);

    if (validPoints.length >= 2) {
      addRouteEndpointMarker(layerGroup, validPoints[validPoints.length - 1], "end", ticketNumber);
      const bounds = L.latLngBounds(latLngs);
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
    } else {
      map.setView(latLngs[0], 15);
    }
  }, [points, ticketNumber, instanceRef]);

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label={`خريطة مسار التذكرة ${ticketNumber}`}
      data-map-engine="leaflet-osm"
      data-testid="leaflet-route-map-canvas"
      className="h-[340px] w-full z-0"
    />
  );
}
