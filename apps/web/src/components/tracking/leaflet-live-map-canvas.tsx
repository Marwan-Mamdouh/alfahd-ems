"use client";

import { useEffect, useRef, type RefObject } from "react";
import L from "leaflet";
import type { LiveTechnicianLocationViewModel } from "@/phase3-proposal/contracts";
import {
  buildPopupElement,
  createCircleDivIcon,
  useLeafletMap,
  type PopupLine,
} from "./leaflet-map-utils";
import { formatTrackingTimestamp, getValidCoordinates } from "./tracking-helpers";

export interface LeafletLiveMapCanvasProps {
  markers: readonly LiveTechnicianLocationViewModel[];
  selectedTechnicianId: string | null;
  canViewTicket?: boolean;
  onSelectTechnician: (technicianId: string) => void;
  onSelectTicket?: (ticketId: string, ticketNumber: string) => void;
}

function createTechnicianDivIcon(isOnline: boolean, isSelected: boolean): L.DivIcon {
  return createCircleDivIcon({
    className: "alfahd-leaflet-tech-marker",
    backgroundColor: isOnline ? "#059669" : "#64748b",
    size: isSelected ? 22 : 16,
    boxShadow: isSelected ? "0 0 0 4px rgba(13,148,136,0.35)" : "0 2px 6px rgba(0,0,0,0.25)",
  });
}

function buildTechnicianPopup(
  item: LiveTechnicianLocationViewModel,
  canInteractiveTicket: boolean,
  onSelectTicketRef: RefObject<((ticketId: string, ticketNumber: string) => void) | undefined>
): HTMLElement {
  const { activeTicketId, activeTicketNumber } = item;
  const ticketLine: PopupLine =
    activeTicketId && activeTicketNumber
      ? canInteractiveTicket
        ? {
            text: `التذكرة النشطة: ${activeTicketNumber}`,
            testId: `tracking-popup-ticket-${item.technicianId}`,
            onClick: () => onSelectTicketRef.current?.(activeTicketId, activeTicketNumber),
          }
        : {
            text: `التذكرة النشطة: ${activeTicketNumber}`,
          }
      : { text: "لا توجد تذكرة نشطة" };

  return buildPopupElement([
    { text: item.name, strong: true },
    { text: item.isOnline ? "الحالة: متصل الآن" : "الحالة: غير متصل" },
    { text: item.isCheckedIn ? "الحضور: مسجل حضور" : "الحضور: غير مسجل حضور" },
    ticketLine,
    { text: `آخر تحديث: ${formatTrackingTimestamp(item.lastUpdatedAt)}` },
  ]);
}

export function LeafletLiveMapCanvas({
  markers,
  selectedTechnicianId,
  canViewTicket = false,
  onSelectTechnician,
  onSelectTicket,
}: LeafletLiveMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const markersByIdRef = useRef<Map<string, L.Marker>>(new Map());
  const hasInitialFitRef = useRef(false);
  const initialPreselectedTechIdRef = useRef<string | null>(selectedTechnicianId);
  const selectedTechIdRef = useRef<string | null>(selectedTechnicianId);
  const lastPannedTechIdRef = useRef<string | null>(null);
  const lastPopupTechIdRef = useRef<string | null>(null);
  const onSelectRef = useRef(onSelectTechnician);
  const onSelectTicketRef = useRef(onSelectTicket);
  const canInteractiveTicket = canViewTicket && Boolean(onSelectTicket);

  useEffect(() => {
    onSelectRef.current = onSelectTechnician;
  }, [onSelectTechnician]);

  useEffect(() => {
    onSelectTicketRef.current = onSelectTicket;
  }, [onSelectTicket]);

  useEffect(() => {
    selectedTechIdRef.current = selectedTechnicianId;
    if (selectedTechnicianId !== initialPreselectedTechIdRef.current) {
      initialPreselectedTechIdRef.current = null;
    }
  }, [selectedTechnicianId]);

  // 1. Map initialization & cleanup
  const instanceRef = useLeafletMap(containerRef, {
    onMount: () => {
      hasInitialFitRef.current = false;
      initialPreselectedTechIdRef.current = selectedTechIdRef.current;
      lastPannedTechIdRef.current = null;
      lastPopupTechIdRef.current = null;
    },
    onCleanup: () => {
      markersByIdRef.current.clear();
      hasInitialFitRef.current = false;
      initialPreselectedTechIdRef.current = null;
      lastPannedTechIdRef.current = null;
      lastPopupTechIdRef.current = null;
    },
  });

  // 2. Marker creation & in-place position/status updates (never resets viewport)
  useEffect(() => {
    const mounted = instanceRef.current;
    if (!mounted) return;

    const { layerGroup, map } = mounted;
    const located = markers.flatMap((item) => {
      const coords = getValidCoordinates(item.lat, item.lng);
      return coords ? [{ item, coords }] : [];
    });
    const activeIds = new Set(located.map(({ item }) => item.technicianId));
    const markersMap = markersByIdRef.current;

    for (const [techId, existingMarker] of markersMap.entries()) {
      if (!activeIds.has(techId)) {
        layerGroup.removeLayer(existingMarker);
        markersMap.delete(techId);
      }
    }

    for (const { item, coords } of located) {
      const isSelected = item.technicianId === selectedTechnicianId;
      const icon = createTechnicianDivIcon(item.isOnline, isSelected);
      const popupEl = buildTechnicianPopup(item, canInteractiveTicket, onSelectTicketRef);
      let marker = markersMap.get(item.technicianId);

      if (marker) {
        marker.setLatLng(coords);
        marker.setIcon(icon);
        marker.setPopupContent(popupEl);
      } else {
        marker = L.marker(coords, {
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
      }

      if (isSelected && lastPopupTechIdRef.current !== selectedTechnicianId) {
        marker.openPopup();
        lastPopupTechIdRef.current = selectedTechnicianId;
      }
    }

    if (!selectedTechnicianId || !activeIds.has(selectedTechnicianId)) {
      map.closePopup();
      lastPopupTechIdRef.current = null;
    }
  }, [markers, selectedTechnicianId, canInteractiveTicket, instanceRef]);

  // 3. Initial viewport framing — runs strictly once when valid coordinates first arrive
  useEffect(() => {
    const mounted = instanceRef.current;
    if (!mounted || hasInitialFitRef.current) return;

    const latLngs = markers
      .map((m) => getValidCoordinates(m.lat, m.lng))
      .filter((coords): coords is [number, number] => coords !== null);

    if (latLngs.length === 0) return;

    if (latLngs.length >= 2) {
      const bounds = L.latLngBounds(latLngs);
      mounted.map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
    } else {
      mounted.map.setView(latLngs[0], 14);
    }

    hasInitialFitRef.current = true;
    // Preserve initial overview when selection was pre-populated on mount.
    if (
      selectedTechIdRef.current &&
      initialPreselectedTechIdRef.current === selectedTechIdRef.current
    ) {
      lastPannedTechIdRef.current = selectedTechIdRef.current;
      initialPreselectedTechIdRef.current = null;
    }
  }, [markers, instanceRef]);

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
    const coords = getValidCoordinates(selected?.lat, selected?.lng);
    if (!coords) {
      lastPannedTechIdRef.current = null;
      return;
    }

    mounted.map.panTo(coords);
    lastPannedTechIdRef.current = selectedTechnicianId;
  }, [markers, selectedTechnicianId, instanceRef]);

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
