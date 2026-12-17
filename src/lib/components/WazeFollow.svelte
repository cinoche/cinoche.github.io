<script lang="ts">
  import { untrack } from 'svelte'
  import { i18n } from '../i18n.svelte'
  import { reverseStreet, type Place } from '../geocode'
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
    speedKmh,
    type LatLon,
    type TimedFix,
  } from '../waze'
  import Icon from './Icon.svelte'
  import WazeDestination from './WazeDestination.svelte'

  const REFRESH_MS = 10_000
  const MOVE_THRESHOLD_M = 25
  const STALE_S = 30
  // the iframe's load event fires before the map tiles paint
  const SETTLE_MS = 700
  // street name lookups: only after the car moved this far, abort after this long
  const LOOKUP_MOVE_M = 50
  const LOOKUP_TIMEOUT_MS = 8000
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
  let speed = $state<number | null>(null)
  let place = $state<Place | null>(null)
  let destOpen = $state(false)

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

  // the fix the speed is measured from (kept until a newer one is >= 2 s later)
  let speedAnchor: TimedFix | null = null

  function onFix(p: GeolocationPosition) {
    denied = false
    fix = {
      lat: p.coords.latitude,
      lon: p.coords.longitude,
      accuracy: p.coords.accuracy,
      at: Date.now(),
    }
    const cur = { lat: fix.lat, lon: fix.lon, t: p.timestamp || fix.at }
    const v = speedKmh(p.coords.speed, speedAnchor, cur)
    if (v !== null) speed = v
    if (!speedAnchor || cur.t - speedAnchor.t >= 2000) speedAnchor = cur
  }

  // Street name: on the first fix, then once the car moved > LOOKUP_MOVE_M
  // since the last lookup. Failures are silent: the last name stays.
  let lookupAt: LatLon | null = null
  let lookupTried = false
  let lookupCtl: AbortController | null = null

  async function lookupPlace() {
    if (!fix || lookupCtl) return
    if (lookupAt && distanceM(lookupAt, fix) <= LOOKUP_MOVE_M) return
    const at = { lat: fix.lat, lon: fix.lon }
    const ctl = new AbortController()
    lookupCtl = ctl
    const timer = setTimeout(() => ctl.abort(), LOOKUP_TIMEOUT_MS)
    try {
      const found = await reverseStreet(at, i18n.locale, ctl.signal)
      lookupAt = at
      if (found) place = found
    } catch {
      /* keep the last name; the next tick tries again */
    } finally {
      clearTimeout(timer)
      if (lookupCtl === ctl) lookupCtl = null
    }
  }

  function onGeoError(e: GeolocationPositionError) {
    denied = e.code === e.PERMISSION_DENIED
  }

  // watchPosition only calls back when the position changes, so a parked car
  // gets no fix and its age would climb: ask for a fresh one on every tick
  function tick() {
    tickStart = Date.now()
    void lookupPlace() // from the latest fix, even if the getCurrentPosition below fails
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
        if (!lookupTried) {
          lookupTried = true
          void lookupPlace()
        }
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
      lookupCtl?.abort()
    }
  })

  const ageS = $derived(fix ? Math.max(0, Math.round((now - fix.at) / 1000)) : 0)
  const stale = $derived(fix !== null && ageS > STALE_S)
  const age = $derived(ageS < 60 ? `${ageS} s` : `${Math.floor(ageS / 60)} min`)
  const speedText = $derived(speed === null || stale ? '—' : String(Math.round(speed)))
  const clockText = $derived(
    new Date(now).toLocaleTimeString(i18n.locale, { hour: '2-digit', minute: '2-digit' }),
  )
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
    <a class="glass back" href="/" aria-label={i18n.t('waze.back')} title={i18n.t('waze.back')}
      ><Icon name="back" size={32} /></a
    >
    <div class="glass card" class:warn={!chip || stale}>
      <div class="place">
        <div class="where">
          {#if place}
            <div class="street">{place.street}</div>
            {#if place.city}<div class="city">{place.city}</div>{/if}
          {/if}
        </div>
        <div class="clock">{clockText}</div>
      </div>
      {#if chip}
        <div class="gps">
          <span class="chip">{chip}</span>
          <span class="detail">{detail}</span>
        </div>
        <span class="bar" aria-hidden="true"
          ><span style:width="{(remainingMs / REFRESH_MS) * 100}%"></span></span
        >
      {/if}
      {#if message}<span class="msg">{message}</span>{/if}
    </div>
  </div>

  <div class="glass zoom">
    <button
      onclick={() => setZoom(1)}
      disabled={zoom >= MAX_ZOOM}
      aria-label={i18n.t('waze.zoomIn')}
      title={i18n.t('waze.zoomIn')}><Icon name="plus" size={30} /></button
    >
    <button
      onclick={() => setZoom(-1)}
      disabled={zoom <= MIN_ZOOM}
      aria-label={i18n.t('waze.zoomOut')}
      title={i18n.t('waze.zoomOut')}><Icon name="minus" size={30} /></button
    >
  </div>

  <div class="glass bottom">
    <div class="speed" class:stale={speedText === '—'}>
      <span class="value">{speedText}</span>
      <span class="unit">km/h</span>
    </div>
    <button class="whereto" onclick={() => (destOpen = true)}>
      <Icon name="search" size={30} />{i18n.t('waze.whereTo')}
    </button>
    <div class="side">
      <a class="tinted" href={deepLink}><Icon name="locate" size={20} />{i18n.t('waze.openFull')}</a>
      {#if showFullscreen}
        <button
          class="tinted square"
          onclick={goFullscreen}
          aria-label={i18n.t('fullscreen')}
          title={i18n.t('fullscreen')}><Icon name="expand" size={26} /></button
        >
      {/if}
    </div>
  </div>

  <WazeDestination bind:open={destOpen} near={fix ?? shown} />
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

  /* iOS look (Apple Maps / CarPlay), scoped to this view: frosted glass, system
     colours, SF-style type. Dark is the default, light follows the system. */
  .waze {
    --glass: rgba(28, 28, 30, 0.72);
    /* the modal sheet sits over busy content: a thicker material */
    --glass-thick: rgba(28, 28, 30, 0.96);
    --hairline: rgba(255, 255, 255, 0.12);
    --shadow: 0 8px 32px rgba(0, 0, 0, 0.35);
    --label: #fff;
    --label2: rgba(235, 235, 245, 0.6);
    --fill: rgba(118, 118, 128, 0.24);
    --separator: rgba(84, 84, 88, 0.65);
    --blue: #0a84ff;
    --red: #ff453a;
    --orange: #ff9f0a;

    font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', Inter,
      system-ui, sans-serif;
    color: var(--label);
    color-scheme: dark;
  }

  @media (prefers-color-scheme: light) {
    .waze {
      --glass: rgba(255, 255, 255, 0.72);
      --glass-thick: rgba(255, 255, 255, 0.96);
      --hairline: rgba(0, 0, 0, 0.1);
      --shadow: 0 8px 32px rgba(0, 0, 0, 0.18);
      --label: #000;
      --label2: rgba(60, 60, 67, 0.6);
      --fill: rgba(118, 118, 128, 0.12);
      --separator: rgba(60, 60, 67, 0.29);
      --blue: #007aff;
      --red: #ff3b30;
      --orange: #ff9500;

      color-scheme: light;
    }
  }

  .glass {
    background: var(--glass);
    backdrop-filter: blur(30px) saturate(180%);
    -webkit-backdrop-filter: blur(30px) saturate(180%);
    border: 0.5px solid var(--hairline);
    border-radius: 22px;
    box-shadow: var(--shadow);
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

  .back {
    display: flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 64px;
    height: 64px;
    color: var(--blue);
  }

  .zoom {
    top: 50%;
    right: 16px;
    transform: translateY(-50%);
    flex-direction: column;
    gap: 0;
    overflow: hidden;
  }

  .zoom button {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 64px;
    height: 64px;
    color: var(--blue);
  }

  .zoom button + button {
    border-top: 0.5px solid var(--separator);
  }

  /* Lifted above the embed's "powered by" line and attribution (the bottom
     ~40 px) and inset from its reCAPTCHA badge (bottom left) and its own
     locate and zoom buttons (bottom right). */
  .bottom {
    left: 84px;
    right: 84px;
    bottom: 48px;
    align-items: center;
    padding: 12px 12px 12px 24px;
    gap: 16px;
  }

  .speed {
    display: flex;
    flex-direction: column;
    align-items: center;
    min-width: 104px;
    line-height: 1;
  }

  .speed .value {
    font-size: 56px;
    font-weight: 700;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
  }

  .speed .unit {
    margin-top: 6px;
    font-size: 15px;
    font-weight: 500;
    color: var(--label2);
  }

  .speed.stale .value {
    color: var(--label2);
  }

  .whereto {
    flex: 1;
    min-width: 0;
    min-height: 72px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    padding: 0 24px;
    font-size: 28px;
    font-weight: 600;
    color: #fff;
    background: var(--blue);
    border-radius: 999px;
  }

  .side {
    display: flex;
    gap: 8px;
  }

  /* secondary actions: tinted rounded squares */
  .tinted {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-width: 64px;
    min-height: 64px;
    padding: 0 16px;
    font-size: 16px;
    font-weight: 600;
    line-height: 1.15;
    text-align: center;
    color: var(--blue);
    background: var(--fill);
    border-radius: 16px;
  }

  .tinted.square {
    padding: 0;
  }

  .whereto,
  .tinted,
  .back,
  .zoom button {
    transition:
      transform 150ms ease-out,
      opacity 150ms ease-out;
  }

  .whereto:active,
  .tinted:active,
  .back:active,
  .zoom button:active:not(:disabled) {
    transform: scale(0.97);
  }

  .zoom button:disabled {
    opacity: 0.35;
    cursor: default;
  }

  .card {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 64px;
    justify-content: center;
    padding: 16px;
    width: min(440px, calc(100vw - 108px));
  }

  .place {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  .where {
    min-width: 0;
  }

  .street {
    font-size: 28px;
    font-weight: 600;
    line-height: 1.15;
    letter-spacing: -0.01em;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .city {
    font-size: 17px;
    color: var(--label2);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .clock {
    margin-left: auto;
    font-size: 28px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .gps {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: 12px;
    padding-top: 8px;
    border-top: 0.5px solid var(--separator);
    font-variant-numeric: tabular-nums;
  }

  .chip {
    font-size: 16px;
    font-weight: 600;
  }

  .detail {
    font-size: 14px;
    color: var(--label2);
  }

  .bar {
    display: block;
    height: 3px;
    border-radius: 2px;
    background: var(--fill);
    overflow: hidden;
  }

  .bar > span {
    display: block;
    height: 100%;
    background: var(--blue);
    /* matches the 250 ms clock, so the bar empties smoothly */
    transition: width 250ms linear;
  }

  .card.warn {
    border-color: var(--orange);
  }

  .msg {
    font-size: 17px;
    line-height: 1.35;
    color: var(--label2);
  }

  .card.warn .msg {
    color: var(--label);
  }

  @media (prefers-reduced-motion: reduce) {
    .whereto,
    .tinted,
    .back,
    .zoom button,
    .bar > span {
      transition-duration: 0.01ms;
    }
  }
</style>
