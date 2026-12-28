import type { FeatureCollection, MultiPolygon, Polygon, Position } from "geojson";
import raw from "../data/oslo-2028.json";

export const OSLO_2028_SOURCE =
  "https://www.oslo.kommune.no/statistikk/slik-regner-du-om-statistikk-til-de-nye-bydelene/";

type District = { code: string; name: string };
export const futureDistricts = raw as FeatureCollection<Polygon | MultiPolygon, District>;

// Sign-casting is only for the preview. Points on a shared boundary may be
// ambiguous; callers show no name when more than one shape claims the point.
function ringContains(ring: Position[], lon: number, lat: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x, y] = ring[i]!;
    const [previousX, previousY] = ring[j]!;
    if ((y! > lat) !== (previousY! > lat)
      && lon < (previousX! - x!) * (lat - y!) / (previousY! - y!) + x!) inside = !inside;
  }
  return inside;
}

export function districtAt(lon: number, lat: number): District | undefined {
  const hits = futureDistricts.features.filter(({ geometry }) => {
    const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
    return polygons.some(([outer, ...holes]) =>
      !!outer && ringContains(outer, lon, lat) && !holes.some((ring) => ringContains(ring, lon, lat)));
  });
  return hits.length === 1 ? hits[0]?.properties : undefined;
}
