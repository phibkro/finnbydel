import { useEffect, useId, useRef, useState } from "react";
import type { MultiPolygon, Polygon } from "geojson";
import type { LatLngBoundsLiteral, LeafletMouseEvent, Map as LeafletMap } from "leaflet";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerIconRetina from "leaflet/dist/images/marker-icon-2x.png";
import "leaflet/dist/leaflet.css";

import { api, type Bydel, type Coordinates, type Municipality } from "@/lib/api";
import type { SupportedCity } from "@/lib/cities";

const norway: LatLngBoundsLiteral = [[57.8, 4], [71.3, 31.5]];
const cityBounds: Record<SupportedCity, LatLngBoundsLiteral> = {
  Oslo: [[59.81, 10.56], [60.06, 10.99]],
  Bergen: [[60.23, 5.12], [60.56, 5.52]],
  Trondheim: [[63.30, 10.14], [63.49, 10.63]],
  Stavanger: [[58.87, 5.51], [59.09, 5.92]],
};

const mapButton = "rounded border border-current/25 px-2.5 py-1 hover:bg-blue-dark/10 disabled:opacity-50 aria-pressed:bg-blue-light dark:hover:bg-white/15 dark:aria-pressed:bg-white/20";

type SearchMapProps = {
  city?: SupportedCity;
  address?: Coordinates;
  district?: { name: string; geometry?: Polygon | MultiPolygon };
};

type PinResult =
  | { status: "loading" }
  | { status: "done"; municipality: Municipality | null }
  | { status: "error" };

export default function SearchMap({ city, address, district }: SearchMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const pinHelpId = useId();
  const [view, setView] = useState<{
    leaflet: typeof import("leaflet");
    map: LeafletMap;
  }>();
  const [unavailable, setUnavailable] = useState(false);
  const [grayscale, setGrayscale] = useState(false);
  const [manualFrame, setManualFrame] = useState<{
    target: "country" | "city";
    address: Coordinates | undefined;
  }>();
  const [districts, setDistricts] = useState<{ city: SupportedCity; data: Bydel[] }>();
  const [pinMode, setPinMode] = useState(false);
  const [pin, setPin] = useState<Coordinates>();
  const [pinResult, setPinResult] = useState<PinResult>();

  const frame = manualFrame?.address === address ? manualFrame?.target : undefined;
  const showCountry = !city || frame === "country";
  const mapCity = showCountry ? undefined : city;
  const geometry = showCountry ? undefined : district?.geometry;
  const districtName = showCountry ? undefined : district?.name;
  const lat = showCountry ? undefined : address?.lat;
  const lon = showCountry ? undefined : address?.lon;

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
        minZoom: 3,
        maxZoom: 18,
      }).fitBounds(norway, { padding: [12, 12] });

      // Keep the city-wide layer underneath the selected bydel and its address.
      map.createPane("bydeler").style.zIndex = "350";
      setView({ leaflet, map });
    }).catch(() => {
      if (!disposed) setUnavailable(true);
    });

    return () => {
      disposed = true;
      map?.remove();
    };
  }, []);

  useEffect(() => {
    if (!view) return;
    const { leaflet, map } = view;
    const layerName = grayscale ? "topograatone" : "topo";
    let hasTiles = false;
    setUnavailable(false);
    const tiles = leaflet.tileLayer(
      `https://cache.kartverket.no/v1/wmts/1.0.0/${layerName}/default/webmercator/{z}/{y}/{x}.png`,
      { noWrap: true, maxNativeZoom: 18 },
    )
      .on("tileload", () => {
        if (!hasTiles) setUnavailable(false);
        hasTiles = true;
      })
      .on("load", () => setUnavailable(!hasTiles))
      .addTo(map);
    return () => {
      tiles.remove().off();
    };
  }, [view, grayscale]);

  useEffect(() => {
    if (!city) return;
    const request = new AbortController();
    void api.districts(city, request.signal).then(
      (data) => {
        if (!request.signal.aborted) setDistricts({ city, data });
      },
      () => {
        if (!request.signal.aborted) setDistricts(undefined);
      },
    );
    return () => request.abort();
  }, [city]);

  useEffect(() => {
    if (!view || !mapCity || districts?.city !== mapCity) return;
    const { leaflet, map } = view;
    const boundaries = leaflet.layerGroup().addTo(map);
    for (const bydel of districts.data) {
      if (!bydel.geometry) continue;
      const label = document.createElement("span");
      label.textContent = bydel.name;
      leaflet.geoJSON(bydel.geometry, {
        pane: "bydeler",
        style: { color: "#475e9a", weight: 1.5, opacity: 0.75, fillOpacity: 0.12 },
      }).bindTooltip(label, { sticky: true }).addTo(boundaries);
    }
    return () => {
      boundaries.remove();
    };
  }, [view, mapCity, districts]);

  useEffect(() => {
    if (!view) return;
    const { leaflet, map } = view;
    const overlays = leaflet.featureGroup().addTo(map);
    const bounds = leaflet.latLngBounds(mapCity ? cityBounds[mapCity] : norway);
    const point = lat !== undefined && lon !== undefined
      ? leaflet.latLng(lat, lon)
      : undefined;

    if (geometry) {
      leaflet.geoJSON(geometry, {
        interactive: false,
        style: { color: "#1f42aa", weight: 3, fillColor: "#4a6fe3", fillOpacity: 0.28 },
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
    if (frame !== "city" && (geometry || districtName) && overlayBounds.isValid()) {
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
  }, [view, mapCity, manualFrame, frame, lat, lon, geometry, districtName]);

  useEffect(() => {
    if (!view || !pinMode) return;
    const { leaflet, map } = view;
    const element = map.getContainer();
    const zoom = leaflet.control.zoom({ zoomInTitle: "Zoom inn", zoomOutTitle: "Zoom ut" }).addTo(map);
    const placePin = ({ lat, lng }: { lat: number; lng: number }) => {
      setPinResult({ status: "loading" });
      setPin({ lat, lon: lng });
    };
    const onClick = (event: LeafletMouseEvent) => placePin(event.latlng);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Enter" && event.target === element) {
        event.preventDefault();
        placePin(map.getCenter());
      }
    };

    map.dragging.enable();
    map.touchZoom.enable();
    map.keyboard.enable();
    map.on("click", onClick);
    element.addEventListener("keydown", onKey);
    return () => {
      zoom.remove();
      map.dragging.disable();
      map.touchZoom.disable();
      map.keyboard.disable();
      map.off("click", onClick);
      element.removeEventListener("keydown", onKey);
    };
  }, [view, pinMode]);

  useEffect(() => {
    if (!view || !pin) return;
    const { leaflet, map } = view;
    const marker = leaflet.marker([pin.lat, pin.lon], {
      interactive: false,
      keyboard: false,
      icon: leaflet.icon({
        iconUrl: markerIcon.src,
        iconRetinaUrl: markerIconRetina.src,
        iconSize: [25, 41],
        iconAnchor: [12, 41],
      }),
    }).addTo(map);
    return () => {
      marker.remove();
    };
  }, [view, pin]);

  useEffect(() => {
    if (!pin) return;
    const request = new AbortController();
    void api.municipality(pin, request.signal).then(
      ({ municipality }) => {
        if (!request.signal.aborted) setPinResult({ status: "done", municipality });
      },
      () => {
        if (!request.signal.aborted) setPinResult({ status: "error" });
      },
    );
    return () => request.abort();
  }, [pin]);

  return (
    <figure className="w-full overflow-hidden rounded-xl border border-purple-dark/15 bg-gray-light dark:border-white/20 dark:bg-gray-dark">
      <figcaption className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setManualFrame({ target: "country", address })} className={mapButton} aria-current={showCountry ? "step" : undefined}>
            Norge
          </button>
          {city && (
            <button type="button" onClick={() => setManualFrame({ target: "city", address })} className="px-1 py-1 hover:underline" aria-current={mapCity && (frame === "city" || !districtName) ? "step" : undefined}>
              {city}
            </button>
          )}
          {districtName && <span aria-current={frame === "city" ? undefined : "step"} className="font-semibold">› {districtName}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" aria-pressed={grayscale} onClick={() => setGrayscale(!grayscale)} className={mapButton}>
            Gråtoner
          </button>
          <button type="button" aria-pressed={pinMode} disabled={!view} className={mapButton}
            onClick={() => {
              setPinMode(!pinMode);
              if (pinMode) {
                setPin(undefined);
                setPinResult(undefined);
              }
            }}>
            Sett kartnål
          </button>
        </div>
      </figcaption>
      <div className="relative isolate">
        <div ref={container} aria-hidden={!pinMode} aria-label={pinMode ? "Kart for kommuneoppslag" : undefined}
          aria-describedby={pinMode ? pinHelpId : undefined} role={pinMode ? "region" : undefined}
          tabIndex={pinMode ? 0 : -1} style={pinMode ? { cursor: "crosshair" } : undefined}
          className="h-72 bg-[#e5edf0] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-dark sm:h-88" />
        {unavailable && (
          <p className="absolute inset-x-0 bottom-3 z-[500] mx-auto w-fit rounded bg-white px-3 py-1 text-sm text-purple-dark">
            Kunne ikke laste kartgrunnlaget.
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-4 py-2 text-sm">
        {pinMode && (
          <div>
            <p id={pinHelpId}>Klikk på kartet. Med tastatur kan du flytte kartet med piltastene og sette nålen med Enter.</p>
            <p role="status" className="mt-1 font-semibold">
              {pinResult?.status === "loading" && "Finner kommune…"}
              {pinResult?.status === "done" && (pinResult.municipality
                ? `Kommune: ${pinResult.municipality.name} (${pinResult.municipality.code})`
                : "Fant ingen norsk kommune ved nålen.")}
              {pinResult?.status === "error" && "Kunne ikke slå opp kommunen. Prøv igjen."}
            </p>
          </div>
        )}
        <a className="ms-auto text-xs underline opacity-75" href="https://kartverket.no">Kart og kommunedata © Kartverket</a>
      </div>
    </figure>
  );
}
