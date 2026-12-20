<svg class="panel-skeleton" viewBox="0 0 100 150" fill="none" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet">
  <rect x="2"  y="2"  width="62" height="88" rx="1"/>
  <rect x="68" y="2"  width="30" height="42" rx="1"/>
  <rect x="68" y="48" width="30" height="42" rx="1"/>
  <rect x="2"  y="94" width="44" height="54" rx="1"/>
  <rect x="50" y="94" width="48" height="54" rx="1"/>
</svg>

<style>
  /* One opacity fade per placeholder runs on the GPU; animating stroke-dashoffset re-laid out the page every frame. */
  .panel-skeleton { width: 100%; height: 100%; animation: ps-shimmer 2s ease-in-out infinite; }
  rect { stroke: var(--border-strong); stroke-width: 0.8; fill: none; }
  @keyframes ps-shimmer {
    0%, 100% { opacity: 0.25; }
    50%      { opacity: 0.55; }
  }
</style>
