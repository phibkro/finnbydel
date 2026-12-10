import { useEffect, useRef, useState } from "react";
import type { MultiPolygon, Polygon } from "geojson";
import type { LatLngBoundsLiteral, Map as LeafletMap } from "leaflet";
import "leaflet/dist/leaflet.css";

import type { SupportedCity } from "@/lib/cities";

const norway: LatLngBoundsLiteral = [[57.8, 4], [71.3, 31.5]];
const cityBounds: Record<SupportedCity, LatLngBoundsLiteral> = {
  Oslo: [[59.81, 10.56], [60.06, 10.99]],
  Bergen: [[60.23, 5.12], [60.56, 5.52]],
  Trondheim: [[63.30, 10.14], [63.49, 10.63]],
  Stavanger: [[58.87, 5.51], [59.09, 5.92]],
};

type AddressPoint = { lat: number; lon: number };

type SearchMapProps = {
  city?: SupportedCity;
  address?: AddressPoint;
  district?: { name: string; geometry?: Polygon | MultiPolygon };
};

export default function SearchMap({ city, address, district }: SearchMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<{
    leaflet: typeof import("leaflet");
    map: LeafletMap;
  }>();
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let map: LeafletMap | undefined;
    let disposed = false;

    void import("leaflet").then((leaflet) => {
      if (disposed || !container.current) return;
      map = leaflet.map(container.current, {
        attributionControl: false,
        zoomControl: false,
        dragging: false,
        touchZoom: false,
        doubleClickZoom: false,
        scrollWheelZoom: false,
        boxZoom: false,
        keyboard: false,
        zoomSnap: 0,
      }).fitBounds(norway, { padding: [12, 12] });

      let hasTiles = false;
      leaflet.tileLayer(
        "https://cache.kartverket.no/v1/wmts/1.0.0/topograatone/default/webmercator/{z}/{y}/{x}.png",
        { noWrap: true, maxNativeZoom: 18 },
      )
        .on("tileload", () => {
          hasTiles = true;
          setUnavailable(false);
        })
        .on("load", () => setUnavailable(!hasTiles))
        .addTo(map);

      setView({ leaflet, map });
    }).catch(() => {
      if (!disposed) setUnavailable(true);
    });

    return () => {
      disposed = true;
      map?.remove();
    };
  }, []);

  const lat = address?.lat;
  const lon = address?.lon;
  const geometry = district?.geometry;
  const districtName = district?.name;
  useEffect(() => {
    if (!view || !city) return;
    const { leaflet, map } = view;
    const overlays = leaflet.featureGroup().addTo(map);
    const bounds = leaflet.latLngBounds(cityBounds[city]);
    const point = lat !== undefined && lon !== undefined
      ? leaflet.latLng(lat, lon)
      : undefined;

    if (geometry) {
      leaflet.geoJSON(geometry, {
        interactive: false,
        style: {
          color: "#1f42aa",
          weight: 3,
          fillColor: "#4a6fe3",
          fillOpacity: 0.28,
        },
      }).addTo(overlays);
    }

    if (point) {
      leaflet.circleMarker(point, {
        interactive: false,
        radius: 6,
        color: "#fff",
        weight: 2,
        fillColor: "#a61765",
        fillOpacity: 1,
      }).addTo(overlays);
    }

    const overlayBounds = overlays.getBounds();
    let target = bounds;
    if ((geometry || districtName) && overlayBounds.isValid()) {
      target = overlayBounds;
    } else if (point) {
      target.extend(point);
    }
    const options = { padding: leaflet.point(24, 24), maxZoom: geometry ? 15 : 14 };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      map.fitBounds(target, { ...options, animate: false });
    } else {
      map.flyToBounds(target, { ...options, duration: 0.85 });
    }

    return () => {
      map.stop();
      overlays.remove();
    };
  }, [view, city, lat, lon, geometry, districtName]);

  return (
    <figure className="w-full overflow-hidden rounded-xl border border-purple-dark/15 bg-gray-light dark:border-white/20 dark:bg-gray-dark">
      <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5 text-sm">
        <ol className="flex flex-wrap items-center gap-2">
          <li aria-current={city ? undefined : "step"} className={city ? "opacity-65" : "font-semibold"}>Norge</li>
          {city && (
            <li aria-current={district ? undefined : "step"} className={district ? "opacity-65" : "font-semibold"}>
              <span aria-hidden="true" className="me-2">›</span>{city}
            </li>
          )}
          {district && (
            <li aria-current="step" className="font-semibold">
              <span aria-hidden="true" className="me-2">›</span>{district.name}
            </li>
          )}
        </ol>
        <a className="text-xs underline opacity-75" href="https://kartverket.no">Kart © Kartverket</a>
      </figcaption>
      <div className="relative isolate">
        <div ref={container} aria-hidden="true" className="h-72 bg-[#e5edf0] sm:h-88" />
        {unavailable && (
          <p className="absolute inset-x-0 bottom-3 z-[500] mx-auto w-fit rounded bg-white px-3 py-1 text-sm text-purple-dark">
            Kunne ikke laste kartgrunnlaget.
          </p>
        )}
      </div>
    </figure>
  );
}
