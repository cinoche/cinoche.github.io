<script lang="ts">
  // Line icons in the spirit of SF Symbols (24 px grid, round caps and joins)
  const paths = {
    back: 'M15 5l-7 7 7 7',
    forward: 'M9 5l7 7-7 7',
    search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L21 21',
    clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5V12l3.5 2',
    plus: 'M12 5v14M5 12h14',
    minus: 'M5 12h14',
    expand: 'M10 4H4v6M4 4l7 7M14 20h6v-6M20 20l-7-7',
    locate: 'M3.5 11.5l16-7.5-7.5 16-1.8-6.7z',
  } as const

  let {
    name,
    size = 28,
  }: {
    name: keyof typeof paths
    size?: number
  } = $props()
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill={name === 'locate' ? 'currentColor' : 'none'}
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d={paths[name]} />
</svg>
