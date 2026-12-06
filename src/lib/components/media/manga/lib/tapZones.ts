import type { MessageKey } from "#lib/i18n/index.svelte.ts";
import type { TapZoneInvert, TapZoneLayout } from "#lib/types/settings.ts";

export type TapZoneAction = "previous" | "next" | "menu" | "none";
type TapZoneRegion = TapZoneAction | "left" | "right";

export interface TapZoneCell {
  column: number;
  row: number;
  action: TapZoneAction;
}

export const TAP_ZONE_LAYOUT_OPTIONS: [TapZoneLayout, MessageKey][] = [
  ["default", "settings.reader.tapZoneDefault"],
  ["l-shaped", "settings.reader.tapZoneL"],
  ["kindle-ish", "settings.reader.tapZoneKindle"],
  ["edge", "settings.reader.tapZoneEdge"],
  ["right-left", "settings.reader.tapZoneRightLeft"],
  ["disabled", "settings.reader.tapZoneDisabled"],
];

export const TAP_ZONE_INVERT_OPTIONS: [TapZoneInvert, MessageKey][] = [
  ["none", "settings.reader.tapZoneInvertNone"],
  ["horizontal", "settings.reader.tapZoneInvertHorizontal"],
  ["vertical", "settings.reader.tapZoneInvertVertical"],
  ["both", "settings.reader.tapZoneInvertBoth"],
];

const ZONE_GRIDS: Record<TapZoneLayout, TapZoneRegion[][]> = {
  default: [
    ["previous", "menu", "next"],
    ["previous", "menu", "next"],
    ["previous", "menu", "next"],
  ],
  "l-shaped": [
    ["previous", "previous", "previous"],
    ["previous", "menu", "next"],
    ["next", "next", "next"],
  ],
  "kindle-ish": [
    ["menu", "menu", "menu"],
    ["previous", "next", "next"],
    ["previous", "next", "next"],
  ],
  edge: [
    ["next", "next", "next"],
    ["next", "menu", "next"],
    ["next", "previous", "next"],
  ],
  "right-left": [
    ["left", "menu", "right"],
    ["left", "menu", "right"],
    ["left", "menu", "right"],
  ],
  disabled: [
    ["none", "none", "none"],
    ["none", "none", "none"],
    ["none", "none", "none"],
  ],
};

function actionFor(region: TapZoneRegion, rtl: boolean): TapZoneAction {
  if (region === "left") return rtl ? "next" : "previous";
  if (region === "right") return rtl ? "previous" : "next";
  return region;
}

// A layout name this version doesn't know (a newer version's, say) reads as the default.
const gridFor = (layout: TapZoneLayout) => ZONE_GRIDS[layout] ?? ZONE_GRIDS.default;

function sourceCell(column: number, row: number, invert: TapZoneInvert): [number, number] {
  const horizontal = invert === "horizontal" || invert === "both";
  const vertical = invert === "vertical" || invert === "both";
  return [horizontal ? 2 - column : column, vertical ? 2 - row : row];
}

export function getTapZoneAction(
  layout: TapZoneLayout,
  invert: TapZoneInvert,
  x: number,
  y: number,
  rtl: boolean,
): TapZoneAction {
  const column = Math.max(0, Math.min(2, Math.floor(x * 3)));
  const row = Math.max(0, Math.min(2, Math.floor(y * 3)));
  const [sourceColumn, sourceRow] = sourceCell(column, row, invert);
  return actionFor(gridFor(layout)[sourceRow][sourceColumn], rtl);
}

export function getTapZoneCells(layout: TapZoneLayout, invert: TapZoneInvert, rtl: boolean): TapZoneCell[] {
  return Array.from({ length: 9 }, (_, index) => {
    const column = index % 3;
    const row = Math.floor(index / 3);
    const [sourceColumn, sourceRow] = sourceCell(column, row, invert);
    return {
      column,
      row,
      action: actionFor(gridFor(layout)[sourceRow][sourceColumn], rtl),
    };
  });
}
