"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import { formatTicketDate } from "@/components/tickets/ticket-badges";
import type { TicketRoutePointDto } from "@/phase3-proposal/contracts";
import { DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM, filterValidRoutePoints } from "./leaflet-constants";
import { buildPopupElement, mountLeafletMap, type MountedLeafletMap } from "./leaflet-map-utils";

export interface LeafletRouteMapCanvasProps {
  points: readonly TicketRoutePointDto[];
  ticketNumber: string;
}

function createEndpointIcon(kind: "start" | "end"): L.DivIcon {
  const bg = kind === "start" ? "#0284c7" : "#059669";
  return L.divIcon({
    className: `alfahd-leaflet-route-${kind}`,
    html: `<span style="display:block;width:16px;height:16px;border-radius:9999px;background:${bg};border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.3);"></span>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });
}

export function LeafletRouteMapCanvas({ points, ticketNumber }: LeafletRouteMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<MountedLeafletMap | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || instanceRef.current) return;

    const mounted = mountLeafletMap(container);
    instanceRef.current = mounted;

    return () => {
      mounted.destroy();
      instanceRef.current = null;
    };
  }, []);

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

    const startPoint = validPoints[0];
    const startMarker = L.marker([startPoint.lat, startPoint.lng], {
      icon: createEndpointIcon("start"),
      title: `نقطة بداية المسار (${ticketNumber})`,
      alt: "نقطة البداية",
    });
    startMarker.bindPopup(
      buildPopupElement([
        { text: "نقطة بداية المسار", strong: true },
        { text: formatTicketDate(startPoint.recordedAt) },
        { text: `${startPoint.lat.toFixed(5)}, ${startPoint.lng.toFixed(5)}`, dir: "ltr" },
      ])
    );
    startMarker.addTo(layerGroup);

    if (validPoints.length >= 2) {
      const endPoint = validPoints[validPoints.length - 1];
      const endMarker = L.marker([endPoint.lat, endPoint.lng], {
        icon: createEndpointIcon("end"),
        title: `آخر نقطة مسجلة (${ticketNumber})`,
        alt: "آخر نقطة مسجلة",
      });
      endMarker.bindPopup(
        buildPopupElement([
          { text: "آخر نقطة مسجلة", strong: true },
          { text: formatTicketDate(endPoint.recordedAt) },
          { text: `${endPoint.lat.toFixed(5)}, ${endPoint.lng.toFixed(5)}`, dir: "ltr" },
        ])
      );
      endMarker.addTo(layerGroup);
    }

    if (latLngs.length >= 2) {
      const bounds = L.latLngBounds(latLngs);
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
    } else {
      map.setView(latLngs[0], 15);
    }
  }, [points, ticketNumber]);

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
