<script lang="ts">
  import { untrack } from 'svelte'
  import { i18n } from '../i18n.svelte'
  import { goFullscreen, shouldPromptFullscreen } from '../tesla'
  import {
    DEFAULT_CENTER,
    DEFAULT_ZOOM,
    MAX_ZOOM,
    MIN_ZOOM,
    clampZoom,
    distanceM,
    embedUrl,
    fullWazeUrl,
    type LatLon,
  } from '../waze'

  const REFRESH_MS = 10_000
  const MOVE_THRESHOLD_M = 25
  const STALE_S = 30
  // the iframe's load event fires before the map tiles paint
  const SETTLE_MS = 700
  const ZOOM_KEY = 'cinoche-waze-zoom'
  const LAST_KEY = 'cinoche-waze-last'

  interface Fix extends LatLon {
    accuracy: number
    at: number
  }

  function loadLast(): LatLon {
    try {
      const v = JSON.parse(localStorage.getItem(LAST_KEY) ?? 'null')
      if (Number.isFinite(v?.lat) && Number.isFinite(v?.lon)) return { lat: v.lat, lon: v.lon }
    } catch {
      /* fall through to the default */
    }
    return DEFAULT_CENTER
  }

  function loadZoom(): number {
    const z = Number(localStorage.getItem(ZOOM_KEY))
    return z ? clampZoom(z) : DEFAULT_ZOOM
  }

  const hasGeo = 'geolocation' in navigator
  const showFullscreen = shouldPromptFullscreen()

  const initialZoom = loadZoom()
  const initialCentre = loadLast()

  let zoom = $state(initialZoom)
  let fix = $state<Fix | null>(null)
  let denied = $state(false)
  let now = $state(Date.now())
  // start of the current 10 s check; the countdown, the progress bar and the
  // check itself all derive from it, so they cannot drift apart
  let tickStart = $state(Date.now())
  let lastCheck = $state<'recentred' | 'still' | null>(null)

  // what the visible map is centred on; `live` once centred on a real fix
  let shown = $state({ ...initialCentre, zoom: initialZoom, live: false })

  // two stacked iframes: the new map loads in the hidden one, then they swap
  let slots = $state([
    // untrack: only the first language and position matter here
    { src: embedUrl(initialCentre, initialZoom, false, untrack(() => i18n.locale)) },
    { src: '' },
  ])
  let active = $state(0)
  let pending: number | null = null

  function recentre(c: LatLon, live: boolean) {
    const next = 1 - active
    slots[next].src = embedUrl(c, zoom, live, i18n.locale)
    pending = next
    shown = { ...c, zoom, live }
    if (live) localStorage.setItem(LAST_KEY, JSON.stringify(c))
  }

  function refresh() {
    const zoomChanged = zoom !== shown.zoom
    const moved = fix !== null && (!shown.live || distanceM(shown, fix) > MOVE_THRESHOLD_M)
    if (!zoomChanged && !moved) {
      if (fix) lastCheck = 'still'
      return
    }
    lastCheck = 'recentred'
    if (fix) recentre(fix, true)
    else recentre(shown, shown.live)
  }

  function onFix(p: GeolocationPosition) {
    denied = false
    fix = {
      lat: p.coords.latitude,
      lon: p.coords.longitude,
      accuracy: p.coords.accuracy,
      at: Date.now(),
    }
  }

  function onGeoError(e: GeolocationPositionError) {
    denied = e.code === e.PERMISSION_DENIED
  }

  // watchPosition only calls back when the position changes, so a parked car
  // gets no fix and its age would climb: ask for a fresh one on every tick
  function tick() {
    tickStart = Date.now()
    navigator.geolocation.getCurrentPosition(
      (p) => {
        onFix(p)
        refresh()
      },
      (e) => {
        onGeoError(e)
        refresh()
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 9000,
      },
    )
  }

  function onLoad(i: number) {
    if (pending !== i) return
    const src = slots[i].src
    setTimeout(() => {
      if (pending === i && slots[i].src === src) {
        active = i
        pending = null
      }
    }, SETTLE_MS)
  }

  function setZoom(delta: number) {
    const z = clampZoom(zoom + delta)
    if (z === zoom) return
    zoom = z
    localStorage.setItem(ZOOM_KEY, String(z))
    refresh()
  }

  $effect(() => {
    if (!hasGeo) return
    const id = navigator.geolocation.watchPosition(
      (p) => {
        onFix(p)
        if (!shown.live) refresh() // first fix: don't wait for the next tick
      },
      onGeoError,
      { enableHighAccuracy: true, maximumAge: 0 },
    )
    tickStart = Date.now()
    // one clock drives the display and the check
    const clock = setInterval(() => {
      now = Date.now()
      if (now - tickStart >= REFRESH_MS) tick()
    }, 250)
    return () => {
      navigator.geolocation.clearWatch(id)
      clearInterval(clock)
    }
  })

  const ageS = $derived(fix ? Math.max(0, Math.round((now - fix.at) / 1000)) : 0)
  const stale = $derived(fix !== null && ageS > STALE_S)
  const age = $derived(ageS < 60 ? `${ageS} s` : `${Math.floor(ageS / 60)} min`)
  const remainingMs = $derived(Math.max(0, tickStart + REFRESH_MS - now))
  const countdownS = $derived(Math.min(REFRESH_MS / 1000, Math.max(1, Math.ceil(remainingMs / 1000))))
  const chip = $derived(
    fix
      ? `GPS ±${Math.round(fix.accuracy)} m · ${i18n.t('waze.next').replace('{s}', String(countdownS))}`
      : null,
  )
  const detail = $derived(
    fix
      ? [
          i18n.t('waze.fixAgo').replace('{age}', age),
          lastCheck ? i18n.t(lastCheck === 'still' ? 'waze.still' : 'waze.recentred') : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : null,
  )
  const message = $derived(
    !hasGeo
      ? i18n.t('waze.nogeo')
      : denied
        ? i18n.t('waze.denied')
        : !fix
          ? i18n.t('waze.waiting')
          : stale
            ? i18n.t('waze.stale')
            : null,
  )
  const deepLink = $derived(fullWazeUrl(fix ?? shown, zoom))
</script>

<div class="waze">
  {#each slots as slot, i (i)}
    <iframe
      class:visible={i === active}
      title={i18n.t('waze.title')}
      src={slot.src || undefined}
      onload={() => onLoad(i)}
      allow="geolocation"
    ></iframe>
  {/each}

  <div class="topleft">
    <a class="btn icon" href="/" aria-label={i18n.t('waze.back')} title={i18n.t('waze.back')}>←</a>
    <div class="status" class:warn={!chip || stale}>
      {#if chip}
        <span class="chip">{chip}</span>
        <span class="detail">{detail}</span>
        <span class="bar" aria-hidden="true"
          ><span style:width="{(remainingMs / REFRESH_MS) * 100}%"></span></span
        >
      {/if}
      {#if message}<span class="msg">{message}</span>{/if}
    </div>
  </div>

  <div class="zoom">
    <button
      class="btn icon"
      onclick={() => setZoom(1)}
      disabled={zoom >= MAX_ZOOM}
      aria-label={i18n.t('waze.zoomIn')}
      title={i18n.t('waze.zoomIn')}>+</button
    >
    <button
      class="btn icon"
      onclick={() => setZoom(-1)}
      disabled={zoom <= MIN_ZOOM}
      aria-label={i18n.t('waze.zoomOut')}
      title={i18n.t('waze.zoomOut')}>−</button
    >
  </div>

  <div class="bottom">
    <a class="btn primary" href={deepLink}>{i18n.t('waze.openFull')}</a>
    {#if showFullscreen}
      <button class="btn" onclick={goFullscreen}>⛶ {i18n.t('fullscreen')}</button>
    {/if}
  </div>
</div>

<style>
  .waze {
    position: fixed;
    inset: 0;
    background: var(--bg);
    overflow: hidden;
  }

  iframe {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border: 0;
    /* the hidden one must keep its size, or the map would load at 0x0 */
    opacity: 0;
    pointer-events: none;
  }

  iframe.visible {
    opacity: 1;
    pointer-events: auto;
    z-index: 1;
  }

  .topleft,
  .zoom,
  .bottom {
    position: absolute;
    z-index: 2;
    display: flex;
    gap: 12px;
  }

  .topleft {
    /* below the embed's own header and search box, which stay usable */
    top: 110px;
    left: 16px;
    align-items: flex-start;
    max-width: calc(100% - 32px);
  }

  .zoom {
    top: 50%;
    right: 16px;
    transform: translateY(-50%);
    flex-direction: column;
  }

  .bottom {
    left: 16px;
    bottom: 16px;
  }

  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 72px;
    min-height: 72px;
    padding: 0 28px;
    font-size: 20px;
    font-weight: 600;
    color: var(--text);
    text-decoration: none;
    background: rgba(21, 27, 41, 0.88);
    backdrop-filter: blur(12px);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
    cursor: pointer;
  }

  .btn:hover:not(:disabled),
  .btn:focus-visible {
    border-color: var(--accent);
    outline: none;
  }

  .btn:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .btn.icon {
    padding: 0;
    font-size: 36px;
    line-height: 1;
  }

  .btn.primary {
    background: var(--accent);
    border-color: var(--accent);
    color: #fff;
  }

  .status {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-height: 72px;
    justify-content: center;
    padding: 8px 18px;
    max-width: 520px;
    font-size: 20px;
    background: rgba(21, 27, 41, 0.88);
    backdrop-filter: blur(12px);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
  }

  .chip {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .detail {
    font-size: 14px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }

  .bar {
    display: block;
    height: 4px;
    border-radius: 2px;
    background: var(--border);
    overflow: hidden;
  }

  .bar > span {
    display: block;
    height: 100%;
    background: var(--accent);
    /* matches the 250 ms clock, so the bar empties smoothly */
    transition: width 250ms linear;
  }

  .status.warn {
    border-color: #d9a441;
  }

  .msg {
    color: var(--muted);
    line-height: 1.35;
  }

  .status.warn .msg {
    color: var(--text);
  }
</style>
