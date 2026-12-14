// Platform-neutral map model shared by the native map and the web preview.
import { colors } from '../../design/theme';
import type { LatLng } from '../../api/carrier';

export type PinKind = 'pickup' | 'delivery' | 'vehicle';
export type MapPin = LatLng & { id: string; kind: PinKind; title: string; subtitle?: string };
export type MapLink = { id: string; from: LatLng; to: LatLng };
export type RouteMapProps = {
  pins: MapPin[]; links?: MapLink[]; trail?: LatLng[]; height?: number;
  onPinPress?(pin: MapPin): void; accessibilityLabel: string; testID?: string;
  /** Text labels beside pins in the browser preview. Off for dense maps that have a list below. */
  labels?: boolean;
};
// Getters: the pins follow the current colour theme.
export const pinColors: Record<PinKind, string> = { get pickup() { return colors.success; }, get delivery() { return colors.brand; }, vehicle: '#e8590c' };
export const pinLabels: Record<PinKind, string> = { pickup: 'Pickup', delivery: 'Delivery', vehicle: 'Vehicle' };

export const validPoint = (lat: unknown, lng: unknown): LatLng | null =>
  typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0)
    ? { latitude: lat, longitude: lng } : null;

/** A region that contains every point with a margin; a single point gets a city-sized window. */
export function regionFor(points: LatLng[]) {
  if (!points.length) return null;
  const lats = points.map(point => point.latitude); const lngs = points.map(point => point.longitude);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  return {
    latitude: (minLat + maxLat) / 2, longitude: (minLng + maxLng) / 2,
    latitudeDelta: Math.max(0.08, (maxLat - minLat) * 1.4), longitudeDelta: Math.max(0.08, (maxLng - minLng) * 1.4),
  };
}

/** Equirectangular projection into a width × height box (web preview; no map tiles, no network). */
export function projector(points: LatLng[], width: number, height: number, padding = 28) {
  const region = regionFor(points);
  if (!region || width <= 0 || height <= 0) return null;
  // Longitude degrees shrink with latitude; scale them so shapes are not stretched.
  const xScale = Math.cos((region.latitude * Math.PI) / 180);
  const spanX = region.longitudeDelta * xScale, spanY = region.latitudeDelta;
  const scale = Math.min((width - padding * 2) / spanX, (height - padding * 2) / spanY);
  return (point: LatLng) => ({
    x: width / 2 + (point.longitude - region.longitude) * xScale * scale,
    y: height / 2 - (point.latitude - region.latitude) * scale,
  });
}
