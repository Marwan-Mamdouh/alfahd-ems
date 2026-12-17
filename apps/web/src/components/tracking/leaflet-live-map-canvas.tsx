"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import { formatTicketDate } from "@/components/tickets/ticket-badges";
import type { LiveTechnicianLocation } from "@/phase3-proposal/contracts";
import { DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM, hasValidCoordinates } from "./leaflet-constants";
import { buildPopupElement, mountLeafletMap, type MountedLeafletMap } from "./leaflet-map-utils";

export interface LeafletLiveMapCanvasProps {
  markers: readonly LiveTechnicianLocation[];
  selectedTechnicianId: string | null;
  onSelectTechnician: (technicianId: string) => void;
}

function createTechnicianDivIcon(isOnline: boolean, isSelected: boolean): L.DivIcon {
  const bg = isOnline ? "#059669" : "#64748b";
  const ring = isSelected ? "0 0 0 4px rgba(13,148,136,0.35)" : "0 2px 6px rgba(0,0,0,0.25)";
  const size = isSelected ? 22 : 16;

  return L.divIcon({
    className: "alfahd-leaflet-tech-marker",
    html: `<span style="display:block;width:${size}px;height:${size}px;border-radius:9999px;background:${bg};border:2.5px solid #ffffff;box-shadow:${ring};"></span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

export function LeafletLiveMapCanvas({
  markers,
  selectedTechnicianId,
  onSelectTechnician,
}: LeafletLiveMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<MountedLeafletMap | null>(null);
  const onSelectRef = useRef(onSelectTechnician);

  useEffect(() => {
    onSelectRef.current = onSelectTechnician;
  }, [onSelectTechnician]);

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

    const located = markers.filter((m) => hasValidCoordinates(m.lat, m.lng));
    const latLngs: [number, number][] = [];

    for (const item of located) {
      const lat = item.lat as number;
      const lng = item.lng as number;
      const isSelected = item.technicianId === selectedTechnicianId;
      latLngs.push([lat, lng]);

      const marker = L.marker([lat, lng], {
        icon: createTechnicianDivIcon(item.isOnline, isSelected),
        title: item.name,
        alt: item.name,
      });

      const popupLines: Array<{ text: string; strong?: boolean; dir?: "ltr" | "rtl" }> = [
        { text: item.name, strong: true },
        { text: item.isOnline ? "الحالة: متصل الآن" : "الحالة: غير متصل" },
        { text: item.isCheckedIn ? "الحضور: مسجل حضور" : "الحضور: غير مسجل حضور" },
        {
          text: item.activeTicketNumber
            ? `التذكرة النشطة: ${item.activeTicketNumber}`
            : "لا توجد تذكرة نشطة",
        },
        { text: `آخر تحديث: ${formatTicketDate(item.lastUpdatedAt)}` },
      ];

      marker.bindPopup(buildPopupElement(popupLines));
      marker.on("click", () => {
        onSelectRef.current(item.technicianId);
      });
      marker.addTo(layerGroup);

      if (isSelected) {
        marker.openPopup();
      }
    }

    if (latLngs.length >= 2) {
      const bounds = L.latLngBounds(latLngs);
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
    } else if (latLngs.length === 1) {
      map.setView(latLngs[0], 14);
    } else {
      map.setView(DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM);
    }
  }, [markers, selectedTechnicianId]);

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label="خريطة مواقع الفنيين"
      data-map-engine="leaflet-osm"
      data-testid="leaflet-live-map-canvas"
      className="h-[400px] w-full z-0"
    />
  );
}
