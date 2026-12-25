/**
 * Maps for the Greek book. The land is Natural Earth (public domain), clipped
 * and simplified once into land.json; every map is equirectangular, scaled by
 * the cosine of its middle latitude, so distances read true near the centre.
 */
import land from './land.json';

export type MapName = keyof typeof land;

export function useMap(name: MapName) {
  const m = land[name];
  const [x0, y0, x1, y1] = m.box as [number, number, number, number];
  const xy = (lon: number, lat: number): [number, number] => [
    +(((lon - x0) / (x1 - x0)) * m.w).toFixed(1),
    +(((y1 - lat) / (y1 - y0)) * m.h).toFixed(1),
  ];
  return { w: m.w, h: m.h, d: m.d, xy };
}
