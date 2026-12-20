import type { LibraryCardSize } from '#lib/types/settings.ts'

// Narrowest a library card is laid out at; the grid stretches cards to fill each row.
export const CARD_WIDTHS: Record<LibraryCardSize, number> = { small: 115, medium: 145, large: 185, huge: 230 }

export function cardWidth(size: LibraryCardSize | undefined): number {
  return CARD_WIDTHS[size ?? 'medium']
}

// Browse grids keep their own denser widths, scaled by the same amount.
export function cardScale(size: LibraryCardSize | undefined): number {
  return cardWidth(size) / CARD_WIDTHS.medium
}
