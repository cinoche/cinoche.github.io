// Photon (komoot) geocoding for the Waze view. Photon answers with
// `Access-Control-Allow-Origin: *`, so the browser calls it directly; it
// receives the car's position.
import type { Locale } from './i18n.svelte'
import type { LatLon } from './waze'

const PHOTON = 'https://photon.komoot.io'

interface Feature {
  properties: Record<string, string | undefined>
  geometry: { coordinates: [number, number] }
}

export interface Place {
  street: string
  city: string
}

async function photon(url: string, signal?: AbortSignal): Promise<Feature[]> {
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`Photon ${res.status}`)
  return ((await res.json()) as { features?: Feature[] }).features ?? []
}

// Nearest named road. osm_tag=highway skips postcodes and buildings; the bus
// stops it also returns carry a `street`, roads do not.
export async function reverseStreet(
  c: LatLon,
  locale: Locale,
  signal?: AbortSignal,
): Promise<Place | null> {
  const q = `lat=${c.lat.toFixed(5)}&lon=${c.lon.toFixed(5)}&lang=${locale}&osm_tag=highway&limit=3`
  const features = await photon(`${PHOTON}/reverse?${q}`, signal)
  const f = features.find((x) => !x.properties.street) ?? features[0]
  const street = f?.properties.street ?? f?.properties.name
  if (!f || !street) return null
  const p = f.properties
  return { street, city: p.city ?? p.district ?? p.county ?? '' }
}
