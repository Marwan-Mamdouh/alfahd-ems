"use client";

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

export function buildPopupElement(
  lines: ReadonlyArray<{ text: string; strong?: boolean; dir?: "ltr" | "rtl" }>
): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.setAttribute("dir", "rtl");
  wrapper.style.fontFamily = "inherit";
  wrapper.style.fontSize = "12px";
  wrapper.style.lineHeight = "1.5";

  for (const line of lines) {
    const el = document.createElement(line.strong ? "strong" : "div");
    if (line.strong) {
      el.style.display = "block";
    }
    if (line.dir) {
      el.setAttribute("dir", line.dir);
    }
    el.textContent = line.text;
    wrapper.appendChild(el);
  }

  return wrapper;
}
