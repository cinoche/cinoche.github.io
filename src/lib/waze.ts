// Helpers for the Waze follow view: embed URL, deep link and distance.
export const MIN_ZOOM = 3
export const MAX_ZOOM = 17
export const DEFAULT_ZOOM = 15

// Montréal, shown until the first GPS fix when nothing was stored
export const DEFAULT_CENTER = { lat: 45.5017, lon: -73.5673 }

export interface LatLon {
  lat: number
  lon: number
}

export const clampZoom = (z: number): number => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(z)))

// Waze's official embed has no JS API: re-centring means loading a new URL.
export function embedUrl(c: LatLon, zoom: number, pin: boolean, locale: 'fr' | 'en'): string {
  const lang = locale === 'fr' ? 'fr/' : ''
  const q = `zoom=${clampZoom(zoom)}&lat=${c.lat.toFixed(5)}&lon=${c.lon.toFixed(5)}&pin=${pin ? 1 : 0}`
  return `https://embed.waze.com/${lang}iframe?${q}`
}

// Opens the full Waze live map at that spot, for search and directions
export function fullWazeUrl(c: LatLon, zoom: number): string {
  return `https://www.waze.com/ul?ll=${c.lat.toFixed(5)},${c.lon.toFixed(5)}&z=${clampZoom(zoom)}`
}

// Great-circle distance in metres (haversine)
export function distanceM(a: LatLon, b: LatLon): number {
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLon = (b.lon - a.lon) * rad
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.sqrt(h))
}

// Full Waze with directions to a point. `ul?q=` is not used: on a desktop-class
// browser (the car's included) it only shows the "Don't have Waze yet?" page.
export function navigateUrl(c: LatLon): string {
  return `https://www.waze.com/ul?ll=${c.lat.toFixed(6)},${c.lon.toFixed(6)}&navigate=yes`
}

export interface TimedFix extends LatLon {
  t: number // ms
}

// Successive fixes closer than this are too noisy to give a speed
export const MIN_SPEED_DT_MS = 2000

// km/h from the browser's own speed (m/s) when it gives one, else from the
// distance between two fixes at least MIN_SPEED_DT_MS apart; null = no new value
export function speedKmh(
  reported: number | null | undefined,
  prev: TimedFix | null,
  cur: TimedFix,
): number | null {
  if (typeof reported === 'number' && Number.isFinite(reported) && reported >= 0) {
    return reported * 3.6
  }
  const dt = prev ? cur.t - prev.t : 0
  if (!prev || dt < MIN_SPEED_DT_MS) return null
  return (distanceM(prev, cur) / (dt / 1000)) * 3.6
}

export const MAX_RECENTS = 5

// Newest first, one entry per destination (case-insensitive), capped
export function addRecent(list: string[], q: string): string[] {
  const text = q.trim()
  if (!text) return list
  const key = text.toLowerCase()
  return [text, ...list.filter((x) => x.toLowerCase() !== key)].slice(0, MAX_RECENTS)
}
