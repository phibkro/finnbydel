import { useEffect, useId, useRef, useState } from "react";
import type { Map as LeafletMap } from "leaflet";
import { api, type Bydel, type Coordinates } from "@/lib/api";
import { districtAt, futureDistricts, OSLO_2028_SOURCE } from "@/lib/oslo-2028";
import "leaflet/dist/leaflet.css";

type Props = { address?: Coordinates; currentDistrict?: string };
const colors = ["#395abb", "#8f3387", "#0c7462", "#b44816", "#ad1f58", "#74600e", "#146c97", "#594a9c"];

export default function Oslo2028Comparison({ address, currentDistrict }: Props) {
  const today = useRef<HTMLDivElement>(null);
  const future = useRef<HTMLDivElement>(null);
  const title = useId();
  const [current, setCurrent] = useState<Bydel[]>();
  const [currentError, setCurrentError] = useState(false);
  const [mapError, setMapError] = useState(false);
  const lat = address?.lat;
  const lon = address?.lon;
  const newDistrict = lat !== undefined && lon !== undefined ? districtAt(lon, lat) : undefined;

  useEffect(() => {
    const controller = new AbortController();
    void api.districts("Oslo", controller.signal).then(
      (data) => { if (!controller.signal.aborted) setCurrent(data); },
      () => { if (!controller.signal.aborted) setCurrentError(true); },
    );
    return () => controller.abort();
  }, []);

  useEffect(() => {
    let maps: LeafletMap[] = [];
    let disposed = false;
    let resize: ResizeObserver | undefined;
    let removeSync: (() => void) | undefined;
    void import("leaflet").then((L) => {
      if (disposed || !today.current || !future.current) return;
      const center = lat !== undefined && lon !== undefined ? L.latLng(lat, lon) : L.latLng(59.927, 10.760);
      const zoom = lat !== undefined ? 12 : 10;
      for (const element of [today.current, future.current]) {
        const map = L.map(element, { scrollWheelZoom: false, minZoom: 8, maxZoom: 16 }).setView(center, zoom);
        maps.push(map);
        L.tileLayer("https://cache.kartverket.no/v1/wmts/1.0.0/topograatone/default/webmercator/{z}/{y}/{x}.png", {
          noWrap: true, maxNativeZoom: 18, attribution: "Kartverket",
        }).addTo(map);
      }
      const [left, right] = maps;
      if (!left || !right) return;
      let syncing = false;
      const sync = (from: LeafletMap, to: LeafletMap) => {
        if (syncing) return;
        const next = from.getCenter();
        if (to.getZoom() !== from.getZoom() || !to.getCenter().equals(next)) {
          syncing = true;
          try { to.setView(next, from.getZoom(), { animate: false }); }
          finally { syncing = false; }
        }
      };
      const moveLeft = () => sync(left, right);
      const moveRight = () => sync(right, left);
      left.on("moveend", moveLeft);
      right.on("moveend", moveRight);
      removeSync = () => {
        left.off("moveend", moveLeft);
        right.off("moveend", moveRight);
      };

      for (const [index, item] of (current ?? []).entries()) {
        if (!item.geometry) continue;
        const label = document.createElement("span");
        label.textContent = item.name;
        const selected = item.name === currentDistrict;
        L.geoJSON(item.geometry, { style: {
          color: colors[index % colors.length], weight: selected ? 3 : 1.25,
          fillOpacity: selected ? 0.4 : 0.15,
        } }).bindTooltip(label, { sticky: true }).addTo(left);
      }
      const displayShapes = [...futureDistricts.features].sort((a, b) =>
        Number(a.properties.code === newDistrict?.code) - Number(b.properties.code === newDistrict?.code));
      for (const shape of displayShapes) {
        const label = document.createElement("span");
        label.textContent = shape.properties.name;
        const selected = shape.properties.code === newDistrict?.code;
        L.geoJSON(shape, { style: {
          color: shape.properties.code === "99" ? "#526154" : colors[(Number(shape.properties.code) - 1) % colors.length],
          weight: selected ? 3 : 1.25, fillOpacity: selected ? 0.4 : 0.15,
        } }).bindTooltip(label, { sticky: true }).addTo(right);
      }
      if (lat !== undefined && lon !== undefined) {
        for (const map of maps) L.circleMarker(center, {
          radius: 6, color: "#fff", weight: 2, fillColor: "#a61765", fillOpacity: 1, interactive: false,
        }).addTo(map);
      }
      resize = new ResizeObserver(() => {
        for (const map of maps) map.invalidateSize({ pan: false, debounceMoveend: true });
      });
      for (const map of maps) resize.observe(map.getContainer());
    }).catch(() => { if (!disposed) setMapError(true); });
    return () => {
      disposed = true;
      resize?.disconnect();
      removeSync?.();
      maps.forEach((map) => { map.stop(); map.remove(); });
      maps = [];
    };
  }, [lat, lon, current, currentDistrict, newDistrict?.code]);

  return (
    <section aria-labelledby={title} className="w-full space-y-3">
      <h2 id={title} className="text-xl font-semibold">Sammenlign bydelsgrensene i Oslo</h2>
      <p className="text-sm">Panorering og zoom følger hverandre. De nye grensene vises som en foreløpig forhåndsvisning.</p>
      {mapError && <p role="status">Kunne ikke laste kartene.</p>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <h3 className="mb-1 font-semibold">Dagens bydeler</h3>
          <div ref={today} aria-label="Kart over dagens bydeler" className="isolate h-64 rounded border border-current/25 bg-blue-light sm:h-80" />
          {currentError && <p role="status" className="text-sm">Kunne ikke laste dagens bydelsgrenser.</p>}
          {address && currentDistrict && <p className="mt-1 text-sm">Valgt adresse: <strong>{currentDistrict}</strong></p>}
        </div>
        <div>
          <h3 className="mb-1 font-semibold">Fra 1. januar 2028</h3>
          <div ref={future} aria-label="Kart over foreløpige bydeler fra 2028" className="isolate h-64 rounded border border-current/25 bg-blue-light sm:h-80" />
          {address && <p className="mt-1 text-sm">Valgt adresse: {newDistrict
            ? <strong>{newDistrict.name} (foreløpig)</strong>
            : "Ingen entydig bydel i kartgrunnlaget"}</p>}
        </div>
      </div>
      <p className="text-xs">Kilde for 2028: <a className="underline" href={OSLO_2028_SOURCE}>Oslo kommune</a>. Visningen bruker kartpolygoner, ikke kommunens adresseliste.</p>
    </section>
  );
}
