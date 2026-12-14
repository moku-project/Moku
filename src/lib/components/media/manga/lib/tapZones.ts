import type { MessageKey } from "#lib/i18n/index.svelte.ts";
import type { TapZoneLayout } from "#lib/types/settings.ts";

export type TapZoneAction = "previous" | "next" | "menu" | "none";
type TapZoneRegion = "back" | "forward" | "menu" | "none";

export interface TapZoneCell {
  column: number;
  row: number;
  action: TapZoneAction;
}

export const TAP_ZONE_LAYOUT_OPTIONS: [TapZoneLayout, MessageKey][] = [
  ["default", "settings.reader.tapZoneSides"],
  ["kindle", "settings.reader.tapZoneKindle"],
  ["disabled", "settings.reader.tapZoneDisabled"],
];

const ZONE_GRIDS: Record<TapZoneLayout, TapZoneRegion[][]> = {
  default: [
    ["back", "menu", "forward"],
    ["back", "menu", "forward"],
    ["back", "menu", "forward"],
  ],
  kindle: [
    ["menu", "menu", "menu"],
    ["back", "forward", "forward"],
    ["back", "forward", "forward"],
  ],
  disabled: [
    ["none", "none", "none"],
    ["none", "none", "none"],
    ["none", "none", "none"],
  ],
};

function cellAction(layout: TapZoneLayout, column: number, row: number, rtl: boolean): TapZoneAction {
  const region = (ZONE_GRIDS[layout] ?? ZONE_GRIDS.default)[row][rtl ? 2 - column : column];
  if (region === "back") return "previous";
  if (region === "forward") return "next";
  return region;
}

export function getTapZoneAction(layout: TapZoneLayout, x: number, y: number, rtl: boolean): TapZoneAction {
  const column = Math.max(0, Math.min(2, Math.floor(x * 3)));
  const row = Math.max(0, Math.min(2, Math.floor(y * 3)));
  return cellAction(layout, column, row, rtl);
}

export function getTapZoneCells(layout: TapZoneLayout, rtl: boolean): TapZoneCell[] {
  return Array.from({ length: 9 }, (_, index) => {
    const column = index % 3;
    const row = Math.floor(index / 3);
    return { column, row, action: cellAction(layout, column, row, rtl) };
  });
}
