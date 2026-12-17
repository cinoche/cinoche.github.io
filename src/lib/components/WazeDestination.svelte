<script lang="ts">
  import { i18n } from '../i18n.svelte'
  import { searchPlace } from '../geocode'
  import { navigateTo } from '../tesla'
  import { addRecent, navigateUrl, type LatLon } from '../waze'
  import Icon from './Icon.svelte'

  const RECENTS_KEY = 'cinoche-waze-recents'
  const SEARCH_TIMEOUT_MS = 8000
  const CLOSE_DRAG_PX = 80
  const TAP_SLOP_PX = 6

  let {
    open = $bindable(),
    near,
  }: {
    open: boolean
    // the car, to bias the search towards what is close
    near: LatLon
  } = $props()

  function loadRecents(): string[] {
    try {
      const v = JSON.parse(localStorage.getItem(RECENTS_KEY) ?? '[]')
      return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 5) : []
    } catch {
      return []
    }
  }

  let recents = $state(loadRecents())
  let value = $state('')
  let busy = $state(false)
  let error = $state<'none' | 'failed' | null>(null)
  let input: HTMLInputElement | undefined = $state()
  // height the on-screen keyboard covers, when the browser overlays it
  let keyboard = $state(0)
  let dragY = $state(0)
  let dragStart: number | null = null

  $effect(() => {
    if (!open) return
    error = null
    input?.focus({ preventScroll: true })
    const vv = window.visualViewport
    if (!vv) return
    const measure = () => (keyboard = Math.max(0, window.innerHeight - vv.height - vv.offsetTop))
    measure()
    vv.addEventListener('resize', measure)
    vv.addEventListener('scroll', measure)
    return () => {
      vv.removeEventListener('resize', measure)
      vv.removeEventListener('scroll', measure)
      keyboard = 0
    }
  })

  async function go(text: string) {
    const q = text.trim()
    if (!q || busy) return
    busy = true
    error = null
    try {
      const target = await searchPlace(q, near, i18n.locale, AbortSignal.timeout(SEARCH_TIMEOUT_MS))
      if (!target) {
        error = 'none'
        return
      }
      recents = addRecent(recents, q)
      localStorage.setItem(RECENTS_KEY, JSON.stringify(recents))
      navigateTo(navigateUrl(target))
    } catch {
      error = 'failed'
    } finally {
      busy = false
    }
  }

  // swipe the header down to close; a tap on the grabber closes too
  function dragDown(e: PointerEvent) {
    dragStart = e.clientY
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }

  function dragMove(e: PointerEvent) {
    if (dragStart !== null) dragY = Math.max(0, e.clientY - dragStart)
  }

  function dragUp() {
    if (dragStart === null) return
    dragStart = null
    const dy = dragY
    dragY = 0
    if (dy > CLOSE_DRAG_PX || dy <= TAP_SLOP_PX) open = false
  }
</script>

<svelte:window onkeydown={(e) => open && e.key === 'Escape' && (open = false)} />

<div class="root" class:open inert={!open}>
  <button class="scrim" tabindex="-1" aria-label={i18n.t('close')} onclick={() => (open = false)}
  ></button>
  <div
    class="panel"
    class:dragging={dragY > 0}
    style:bottom="{keyboard + 8}px"
    style:--drag="{dragY}px"
    role="dialog"
    aria-modal="true"
    aria-label={i18n.t('waze.whereTo')}
  >
    <div
      class="head"
      role="presentation"
      onpointerdown={dragDown}
      onpointermove={dragMove}
      onpointerup={dragUp}
      onpointercancel={() => {
        dragStart = null
        dragY = 0
      }}
    >
      <span class="grabber" aria-hidden="true"></span>
    </div>

    <form
      onsubmit={(e) => {
        e.preventDefault()
        void go(value)
      }}
    >
      <label class="field">
        <Icon name="search" size={24} />
        <input
          bind:this={input}
          bind:value
          type="text"
          placeholder={i18n.t('waze.whereTo')}
          aria-label={i18n.t('waze.whereTo')}
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          enterkeyhint="go"
        />
      </label>
      <button type="submit" class="go" disabled={busy}>
        {busy ? '…' : i18n.t('url.go')}
      </button>
    </form>

    {#if error}
      <p class="error" role="alert">
        {i18n.t(error === 'none' ? 'waze.noMatch' : 'waze.searchFailed')}
      </p>
    {/if}

    {#if recents.length}
      <h2>{i18n.t('waze.recents')}</h2>
      <ul>
        {#each recents as r (r)}
          <li>
            <button
              type="button"
              class="recent"
              disabled={busy}
              onclick={() => {
                value = r
                void go(r)
              }}
            >
              <span class="lead"><Icon name="clock" size={22} /></span>
              <span class="text">{r}</span>
              <span class="trail"><Icon name="forward" size={20} /></span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</div>

<style>
  .root {
    position: fixed;
    inset: 0;
    z-index: 10;
    visibility: hidden;
    /* hide only after the slide-out finishes */
    transition: visibility 0s linear 300ms;
  }

  .root.open {
    visibility: visible;
    transition-delay: 0s;
  }

  .scrim {
    position: absolute;
    inset: 0;
    width: 100%;
    background: rgba(0, 0, 0, 0.3);
    opacity: 0;
    transition: opacity 300ms ease-out;
    cursor: default;
  }

  .root.open .scrim {
    opacity: 1;
  }

  .panel {
    position: absolute;
    left: 50%;
    width: min(680px, calc(100% - 16px));
    max-height: calc(100% - 16px);
    overflow-y: auto;
    padding: 0 16px 16px;
    background: var(--glass-thick);
    backdrop-filter: blur(30px) saturate(180%);
    -webkit-backdrop-filter: blur(30px) saturate(180%);
    border: 0.5px solid var(--hairline);
    border-radius: 22px;
    box-shadow: var(--shadow);
    color: var(--label);
    transform: translate(-50%, var(--drag, 0px));
    transition: transform 300ms cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  .panel.dragging {
    transition: none;
  }

  .root:not(.open) .panel {
    transform: translate(-50%, calc(100% + 24px));
  }

  .head {
    display: flex;
    justify-content: center;
    align-items: center;
    height: 36px;
    margin: 0 -16px;
    touch-action: none;
    cursor: grab;
  }

  .grabber {
    width: 40px;
    height: 5px;
    border-radius: 3px;
    background: var(--label2);
    opacity: 0.6;
  }

  form {
    display: flex;
    gap: 12px;
  }

  .field {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 64px;
    padding: 0 18px;
    color: var(--label2);
    background: var(--fill);
    border-radius: 16px;
  }

  input {
    flex: 1;
    min-width: 0;
    padding: 0;
    font-size: 24px;
    color: var(--label);
    background: none;
    border: 0;
    outline: none;
  }

  input::placeholder {
    color: var(--label2);
  }

  .go {
    min-width: 104px;
    min-height: 64px;
    padding: 0 28px;
    font-size: 22px;
    font-weight: 600;
    color: #fff;
    background: var(--blue);
    border-radius: 999px;
  }

  button {
    transition:
      transform 150ms ease-out,
      opacity 150ms ease-out;
  }

  button:active:not(:disabled) {
    transform: scale(0.97);
  }

  button:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .error {
    margin: 14px 4px 0;
    font-size: 19px;
    color: var(--orange);
  }

  h2 {
    margin: 20px 16px 8px;
    font-size: 15px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.02em;
    color: var(--label2);
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    overflow: hidden;
    background: var(--fill);
    border-radius: 16px;
  }

  li {
    position: relative;
  }

  /* hairline inset to where the text starts, like an iOS grouped list */
  li + li::before {
    content: '';
    position: absolute;
    top: 0;
    left: 56px;
    right: 0;
    border-top: 0.5px solid var(--separator);
  }

  .recent {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    min-height: 64px;
    padding: 0 16px 0 0;
    font-size: 21px;
    text-align: left;
    color: var(--label);
  }

  .lead {
    flex: none;
    width: 44px;
    display: flex;
    justify-content: center;
    margin-left: 6px;
    color: var(--label2);
  }

  .text {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .trail {
    display: flex;
    color: var(--label2);
    opacity: 0.6;
  }

  @media (prefers-reduced-motion: reduce) {
    .root,
    .scrim,
    .panel,
    button {
      transition-duration: 0.01ms;
      transition-delay: 0s;
    }
  }
</style>
