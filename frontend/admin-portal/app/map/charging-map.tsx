"use client";
import { useEffect, useRef, useState } from "react";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import { ChargePoint, statusClass } from "./types";

export default function ChargingMap({
  points,
  selected,
  onSelect,
  fitKey,
  stale,
}: {
  points: ChargePoint[];
  selected: string | null;
  onSelect: (id: string) => void;
  fitKey: number;
  stale: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layers = useRef<L.LayerGroup | null>(null);
  const markers = useRef(new Map<string, L.Marker>());
  const fitted = useRef(false);
  const lastFit = useRef(fitKey);
  const [tilesFailed, setTilesFailed] = useState(false);
  useEffect(() => {
    if (!container.current) return;
    const instance = L.map(container.current).setView([54.2, -2.5], 6);
    map.current = instance;
    layers.current = L.layerGroup().addTo(instance);
    const tile = L.tileLayer(
      process.env.NEXT_PUBLIC_MAP_TILE_URL ??
        "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19,
      },
    ).addTo(instance);
    tile.on("tileerror", () => setTilesFailed(true));
    tile.on("tileload", () => setTilesFailed(false));
    const observer = new ResizeObserver(() => instance.invalidateSize());
    observer.observe(container.current);
    return () => {
      observer.disconnect();
      instance.remove();
      map.current = null;
      fitted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!map.current || !layers.current) return;
    layers.current.clearLayers();
    markers.current.clear();
    for (const point of points) {
      const marker = L.marker([point.latitude, point.longitude], {
        title: `${point.id} · ${stale ? "Status unconfirmed" : point.status}`,
        alt: `Select ${point.id}`,
        keyboard: true,
        icon: L.divIcon({
          className: `charge-pin ${stale ? "offline" : statusClass(point.status)} ${selected === point.id ? "chosen" : ""}`,
          html: '<span aria-hidden="true">ϟ</span>',
          iconSize: [38, 46],
          iconAnchor: [19, 46],
        }),
      }).addTo(layers.current);
      marker.on("click", () => onSelect(point.id));
      markers.current.set(point.id, marker);
    }
    if (points.length && (!fitted.current || lastFit.current !== fitKey)) {
      const bounds = L.latLngBounds(
        points.map((p) => [p.latitude, p.longitude] as L.LatLngTuple),
      );
      map.current.fitBounds(bounds, { padding: [60, 60], maxZoom: 14 });
      fitted.current = true;
    }
    lastFit.current = fitKey;
  }, [points, selected, onSelect, fitKey, stale]);
  useEffect(() => {
    const marker = selected ? markers.current.get(selected) : null;
    if (marker) map.current?.panTo(marker.getLatLng());
  }, [selected]);
  return (
    <div className="map-canvas-wrap">
      <div
        ref={container}
        className="map-canvas"
        role="region"
        aria-label="Charging point map"
      />
      {tilesFailed && (
        <div className="tile-warning" role="status">
          Map background unavailable. Charging points and the station list still
          work.
        </div>
      )}
    </div>
  );
}
