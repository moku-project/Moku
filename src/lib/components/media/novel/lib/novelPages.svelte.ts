const PAGE_SIDE = 24;

// Page mode lays each chapter out as CSS columns so a page is one column wide; scroll mode reads positions as offsetTop.
export class NovelPages {
  textW = $state(0);
  step  = $state(0);

  constructor(private paged: () => boolean, private pageWidthRem: () => number) {}

  measure(el: HTMLElement) {
    const rem   = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const textW = Math.max(1, Math.min(this.pageWidthRem() * rem, el.clientWidth - 2 * PAGE_SIDE));
    this.textW = textW;
    this.step  = textW + 2 * PAGE_SIDE;
  }

  columnStyle(): string {
    return ` width: ${this.textW}px; column-width: ${this.textW}px; column-gap: ${2 * PAGE_SIDE}px;`;
  }

  along(el: HTMLElement, node: HTMLElement): number {
    if (!this.paged()) return node.offsetTop;
    return node.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft;
  }

  pageOf(el: HTMLElement, x: number): number {
    if (!this.step) return 0;
    return Math.max(0, Math.floor((x - (el.clientWidth - this.textW) / 2 + 1) / this.step));
  }

  pageCount(el: HTMLElement): number {
    if (!this.step) return 1;
    return Math.ceil((el.scrollWidth - el.clientWidth) / this.step) + 1;
  }

  current(el: HTMLElement): number {
    return this.step ? Math.round(el.scrollLeft / this.step) : 0;
  }

  // The first page of sections[idx], and the first page after it.
  span(el: HTMLElement, sections: HTMLElement[], idx: number): [number, number] {
    const start = this.pageOf(el, this.along(el, sections[idx]));
    const end   = idx + 1 < sections.length ? this.pageOf(el, this.along(el, sections[idx + 1])) : this.pageCount(el);
    return [start, end];
  }

  go(el: HTMLElement, page: number, smooth = false) {
    if (!this.step) return;
    const max  = el.scrollWidth - el.clientWidth;
    const left = Math.min(Math.max(0, page) * this.step, max);
    el.scrollTo({ left, behavior: smooth ? "smooth" : "auto" });
  }

  jumpTo(el: HTMLElement, pos: number) {
    if (this.paged()) this.go(el, this.pageOf(el, pos));
    else el.scrollTop = pos;
  }
}
