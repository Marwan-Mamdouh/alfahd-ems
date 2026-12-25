"use client";

import { useEffect, useRef, type RefObject } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  OSM_ATTRIBUTION,
  OSM_TILE_URL,
} from "./leaflet-constants";

export interface MountedLeafletMap {
  map: L.Map;
  layerGroup: L.LayerGroup;
  destroy: () => void;
}

export interface UseLeafletMapCallbacks {
  onMount?: () => void;
  onCleanup?: () => void;
}

export interface CircleDivIconOptions {
  className: string;
  backgroundColor: string;
  size?: number;
  boxShadow?: string;
}

export interface PopupLine {
  text: string;
  strong?: boolean;
  dir?: "ltr" | "rtl";
  onClick?: () => void;
  testId?: string;
  className?: string;
}

export function mountLeafletMap(container: HTMLElement): MountedLeafletMap {
  const map = L.map(container, {
    center: DEFAULT_MAP_CENTER,
    zoom: DEFAULT_MAP_ZOOM,
    zoomControl: true,
  });

  L.tileLayer(OSM_TILE_URL, {
    attribution: OSM_ATTRIBUTION,
    maxZoom: 19,
  }).addTo(map);

  const layerGroup = L.layerGroup().addTo(map);

  let resizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(container);
  }
  map.invalidateSize();

  const destroy = () => {
    resizeObserver?.disconnect();
    resizeObserver = null;
    layerGroup.clearLayers();
    map.remove();
  };

  return { map, layerGroup, destroy };
}

/**
 * Shared lifecycle hook that mounts a Leaflet map with OpenStreetMap tiles
 * on a container ref and destroys it cleanly on unmount.
 */
export function useLeafletMap(
  containerRef: RefObject<HTMLDivElement | null>,
  callbacks?: UseLeafletMapCallbacks
): RefObject<MountedLeafletMap | null> {
  const instanceRef = useRef<MountedLeafletMap | null>(null);
  const onMountRef = useRef(callbacks?.onMount);
  const onCleanupRef = useRef(callbacks?.onCleanup);

  useEffect(() => {
    onMountRef.current = callbacks?.onMount;
    onCleanupRef.current = callbacks?.onCleanup;
  }, [callbacks?.onMount, callbacks?.onCleanup]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || instanceRef.current) return;

    const mounted = mountLeafletMap(container);
    instanceRef.current = mounted;
    onMountRef.current?.();

    return () => {
      onCleanupRef.current?.();
      mounted.destroy();
      instanceRef.current = null;
    };
  }, [containerRef]);

  return instanceRef;
}

/** Creates a circular HTML marker icon shared across live and route Leaflet canvases. */
export function createCircleDivIcon({
  className,
  backgroundColor,
  size = 16,
  boxShadow = "0 2px 6px rgba(0,0,0,0.25)",
}: CircleDivIconOptions): L.DivIcon {
  return L.divIcon({
    className,
    html: `<span style="display:block;width:${size}px;height:${size}px;border-radius:9999px;background:${backgroundColor};border:2.5px solid #ffffff;box-shadow:${boxShadow};"></span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

/** Builds a safe DOM popup element supporting plain lines and interactive action buttons. */
export function buildPopupElement(lines: ReadonlyArray<PopupLine>): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.setAttribute("dir", "rtl");
  wrapper.style.fontFamily = "inherit";
  wrapper.style.fontSize = "12px";
  wrapper.style.lineHeight = "1.5";
  L.DomEvent?.disableClickPropagation?.(wrapper);

  for (const line of lines) {
    if (line.onClick) {
      const handleClick = line.onClick;
      const el = document.createElement("button");
      el.type = "button";
      el.textContent = line.text;
      if (line.dir) {
        el.setAttribute("dir", line.dir);
      }
      if (line.testId) {
        el.setAttribute("data-testid", line.testId);
      }
      if (line.className) {
        el.className = line.className;
      }
      el.style.display = "block";
      el.style.background = "transparent";
      el.style.border = "0";
      el.style.padding = "0";
      el.style.color = "#0f766e";
      el.style.font = "inherit";
      el.style.fontWeight = "600";
      el.style.cursor = "pointer";
      el.style.textAlign = "start";
      el.style.textDecoration = "underline";
      el.addEventListener("click", (event) => {
        event.stopPropagation();
        handleClick();
      });
      wrapper.appendChild(el);
      continue;
    }

    const el = document.createElement(line.strong ? "strong" : "div");
    if (line.strong) {
      el.style.display = "block";
    }
    if (line.dir) {
      el.setAttribute("dir", line.dir);
    }
    if (line.testId) {
      el.setAttribute("data-testid", line.testId);
    }
    if (line.className) {
      el.className = line.className;
    }
    el.textContent = line.text;
    wrapper.appendChild(el);
  }

  return wrapper;
}
