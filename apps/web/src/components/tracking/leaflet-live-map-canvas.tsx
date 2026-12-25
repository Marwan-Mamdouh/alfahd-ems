"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import { formatTicketDate } from "@/components/tickets/ticket-badges";
import type { LiveTechnicianLocationViewModel } from "@/phase3-proposal/contracts";
import { hasValidCoordinates } from "./leaflet-constants";
import { buildPopupElement, mountLeafletMap, type MountedLeafletMap } from "./leaflet-map-utils";

export interface LeafletLiveMapCanvasProps {
  markers: readonly LiveTechnicianLocationViewModel[];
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

function buildTechnicianPopup(item: LiveTechnicianLocationViewModel): HTMLElement {
  return buildPopupElement([
    { text: item.name, strong: true },
    { text: item.isOnline ? "الحالة: متصل الآن" : "الحالة: غير متصل" },
    { text: item.isCheckedIn ? "الحضور: مسجل حضور" : "الحضور: غير مسجل حضور" },
    {
      text: item.activeTicketNumber
        ? `التذكرة النشطة: ${item.activeTicketNumber}`
        : "لا توجد تذكرة نشطة",
    },
    { text: `آخر تحديث: ${formatTicketDate(item.lastUpdatedAt)}` },
  ]);
}

export function LeafletLiveMapCanvas({
  markers,
  selectedTechnicianId,
  onSelectTechnician,
}: LeafletLiveMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<MountedLeafletMap | null>(null);
  const markersByIdRef = useRef<Map<string, L.Marker>>(new Map());
  const hasInitialFitRef = useRef(false);
  const initialPreselectedTechIdRef = useRef<string | null>(selectedTechnicianId);
  const selectedTechIdRef = useRef<string | null>(selectedTechnicianId);
  const lastPannedTechIdRef = useRef<string | null>(null);
  const lastPopupTechIdRef = useRef<string | null>(null);
  const onSelectRef = useRef(onSelectTechnician);

  useEffect(() => {
    onSelectRef.current = onSelectTechnician;
  }, [onSelectTechnician]);

  useEffect(() => {
    selectedTechIdRef.current = selectedTechnicianId;
    if (selectedTechnicianId !== initialPreselectedTechIdRef.current) {
      initialPreselectedTechIdRef.current = null;
    }
  }, [selectedTechnicianId]);

  // 1. Map initialization & cleanup
  useEffect(() => {
    const container = containerRef.current;
    if (!container || instanceRef.current) return;

    const mounted = mountLeafletMap(container);
    instanceRef.current = mounted;
    hasInitialFitRef.current = false;
    initialPreselectedTechIdRef.current = selectedTechIdRef.current;
    lastPannedTechIdRef.current = null;
    lastPopupTechIdRef.current = null;
    const markersMap = markersByIdRef.current;

    return () => {
      markersMap.clear();
      mounted.destroy();
      instanceRef.current = null;
      hasInitialFitRef.current = false;
      initialPreselectedTechIdRef.current = null;
      lastPannedTechIdRef.current = null;
      lastPopupTechIdRef.current = null;
    };
  }, []);

  // 2. Marker creation & in-place position/status updates (never resets viewport)
  useEffect(() => {
    const mounted = instanceRef.current;
    if (!mounted) return;

    const { layerGroup } = mounted;
    const located = markers.filter((m) => hasValidCoordinates(m.lat, m.lng));
    const activeIds = new Set(located.map((m) => m.technicianId));
    const markersMap = markersByIdRef.current;

    for (const [techId, existingMarker] of markersMap.entries()) {
      if (!activeIds.has(techId)) {
        layerGroup.removeLayer(existingMarker);
        markersMap.delete(techId);
      }
    }

    for (const item of located) {
      const lat = item.lat as number;
      const lng = item.lng as number;
      const isSelected = item.technicianId === selectedTechnicianId;
      const icon = createTechnicianDivIcon(item.isOnline, isSelected);
      const popupEl = buildTechnicianPopup(item);
      const existing = markersMap.get(item.technicianId);

      if (existing) {
        existing.setLatLng([lat, lng]);
        existing.setIcon(icon);
        existing.setPopupContent(popupEl);
        if (isSelected && lastPopupTechIdRef.current !== selectedTechnicianId) {
          existing.openPopup();
          lastPopupTechIdRef.current = selectedTechnicianId;
        }
      } else {
        const marker = L.marker([lat, lng], {
          icon,
          title: item.name,
          alt: item.name,
        });
        marker.bindPopup(popupEl, { autoPan: false });
        marker.on("click", () => {
          onSelectRef.current(item.technicianId);
        });
        marker.addTo(layerGroup);
        markersMap.set(item.technicianId, marker);

        if (isSelected && lastPopupTechIdRef.current !== selectedTechnicianId) {
          marker.openPopup();
          lastPopupTechIdRef.current = selectedTechnicianId;
        }
      }
    }

    if (!selectedTechnicianId) {
      lastPopupTechIdRef.current = null;
    }
  }, [markers, selectedTechnicianId]);

  // 3. Initial viewport framing — runs strictly once when valid coordinates first arrive
  useEffect(() => {
    const mounted = instanceRef.current;
    if (!mounted || hasInitialFitRef.current) return;

    const latLngs = markers
      .filter((m) => hasValidCoordinates(m.lat, m.lng))
      .map((m): [number, number] => [m.lat as number, m.lng as number]);

    if (latLngs.length >= 2) {
      const bounds = L.latLngBounds(latLngs);
      mounted.map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
      hasInitialFitRef.current = true;
      // Preserve initial overview when selection was pre-populated on mount.
      if (
        selectedTechIdRef.current &&
        initialPreselectedTechIdRef.current === selectedTechIdRef.current
      ) {
        lastPannedTechIdRef.current = selectedTechIdRef.current;
        initialPreselectedTechIdRef.current = null;
      }
    } else if (latLngs.length === 1) {
      mounted.map.setView(latLngs[0], 14);
      hasInitialFitRef.current = true;
      if (
        selectedTechIdRef.current &&
        initialPreselectedTechIdRef.current === selectedTechIdRef.current
      ) {
        lastPannedTechIdRef.current = selectedTechIdRef.current;
        initialPreselectedTechIdRef.current = null;
      }
    }
  }, [markers]);

  // 4. Selection panning — preserves user zoom, handles delayed coords once, avoids follow mode
  useEffect(() => {
    const mounted = instanceRef.current;
    if (!mounted) return;

    if (!selectedTechnicianId) {
      lastPannedTechIdRef.current = null;
      initialPreselectedTechIdRef.current = null;
      return;
    }

    if (!hasInitialFitRef.current) return;

    if (lastPannedTechIdRef.current === selectedTechnicianId) return;

    const selected = markers.find((m) => m.technicianId === selectedTechnicianId);
    if (!selected || !hasValidCoordinates(selected.lat, selected.lng)) return;

    mounted.map.panTo([selected.lat as number, selected.lng as number]);
    lastPannedTechIdRef.current = selectedTechnicianId;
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
