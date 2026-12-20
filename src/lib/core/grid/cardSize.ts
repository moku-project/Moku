// The Card size setting: the smallest width a library card is laid out at. Other grids keep their own proportions by scaling with it.
export const CARD_SIZE_DEFAULT = 145
export const CARD_SIZE_MIN     = 100
export const CARD_SIZE_MAX     = 300

export const CARD_SIZE_PRESETS = [
  { size: 110, label: "settings.library.cardSizeSmall" },
  { size: 145, label: "settings.library.cardSizeMedium" },
  { size: 190, label: "settings.library.cardSizeLarge" },
  { size: 250, label: "settings.library.cardSizeHuge" },
] as const

export function clampCardSize(size: number | undefined): number {
  if (size == null || !Number.isFinite(size)) return CARD_SIZE_DEFAULT
  return Math.min(CARD_SIZE_MAX, Math.max(CARD_SIZE_MIN, Math.round(size)))
}

// A grid's own minimum width, scaled by how far Card size is from the default.
export function scaledCardWidth(base: number, size: number | undefined): number {
  return Math.round(base * clampCardSize(size) / CARD_SIZE_DEFAULT)
}
