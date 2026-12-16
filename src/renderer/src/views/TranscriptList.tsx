import React from 'react';
import { Virtuoso, type VirtuosoHandle } from 'react-virtuoso';
import type { TranscriptEvent } from '@shared/types';

const column: React.CSSProperties = { maxWidth: 820, margin: '0 auto', padding: '0 20px' };
const Header = ({ context }: any) => <div style={{ ...column, paddingTop: 20, paddingBottom: context.header ? 14 : 0 }}>{context.header}</div>;
const Footer = ({ context }: any) => <div ref={context.footerRef} style={{ ...column, paddingBottom: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>{context.footer}</div>;
// Module-level so Virtuoso is handed the same object on every render.
const components = { Header, Footer };

/**
 * A conversation as a virtual list: only the messages near the viewport exist in the DOM, however long the session is.
 * It starts at the bottom, follows new messages while you are at the bottom, and keeps your place when earlier
 * messages are loaded above (`firstIndex` is the index of `items[0]` in the whole conversation).
 */
export function TranscriptList({ items, firstIndex = 0, renderItem, header, footer, onStartReached, focusIndex }: {
  items: TranscriptEvent[];
  firstIndex?: number;
  renderItem(m: TranscriptEvent, index: number): React.ReactNode;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  onStartReached?(): void;
  /** A message to scroll to and briefly highlight, e.g. the one a search result points at. */
  focusIndex?: number;
}) {
  const ref = React.useRef<VirtuosoHandle>(null);
  // Only the first render's value matters to Virtuoso, and a fresh object each render is a change it has to look at.
  const initial = React.useMemo(() => (focusIndex != null ? { index: focusIndex, align: 'center' as const } : { index: 'LAST' as const, align: 'end' as const }), []);
  // Following new output stops the moment you scroll up (wheel or touch), and resumes only once you are back at the bottom.
  // The list follows by itself rather than through Virtuoso's `followOutput`: given anything but `false`, Virtuoso also
  // scrolls to the end on its own when it sees you leave the bottom as content grows or the viewport shrinks, without
  // asking, which pulled a phone back down mid-scroll while a reply streamed in.
  const follow = React.useRef(initial.index === 'LAST');
  const node = React.useRef<HTMLElement | null>(null);
  const pin = React.useCallback(() => { const el = node.current; if (el && follow.current && el.scrollHeight - el.scrollTop - el.clientHeight > 1) el.scrollTop = el.scrollHeight; }, []);
  const resize = React.useRef<ResizeObserver | null>(null);
  const footerEl = React.useRef<HTMLElement | null>(null);
  const footerRef = React.useCallback((el: HTMLElement | null) => { footerEl.current = el; if (el) resize.current?.observe(el); }, []);
  const cleanup = React.useRef<(() => void) | null>(null);
  const scroller = React.useCallback((el: HTMLElement | Window | null) => {
    cleanup.current?.(); cleanup.current = null; node.current = null; resize.current = null;
    if (!el || el === window) return;
    const n = node.current = el as HTMLElement;
    let y = 0, top = n.scrollTop;
    const onWheel = (e: WheelEvent) => { if (e.deltaY < 0) follow.current = false; };
    const onStart = (e: TouchEvent) => { y = e.touches[0]?.clientY ?? 0; };
    const onMove = (e: TouchEvent) => { const t = e.touches[0]?.clientY ?? y; if (t > y + 2) follow.current = false; y = t; };
    // Keyboard and scrollbar. Ignored at the bottom, where the list itself nudges the position as messages are measured.
    const onScroll = () => { if (n.scrollTop < top - 1 && n.scrollHeight - n.scrollTop - n.clientHeight > 40) follow.current = false; top = n.scrollTop; };
    n.addEventListener('wheel', onWheel, { passive: true });
    n.addEventListener('touchstart', onStart, { passive: true });
    n.addEventListener('touchmove', onMove, { passive: true });
    n.addEventListener('scroll', onScroll, { passive: true });
    // A taller footer or a shorter viewport (the keyboard opening, the composer growing) keeps a following list at the end.
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(pin);
    ro?.observe(n);
    if (footerEl.current) ro?.observe(footerEl.current);
    resize.current = ro;
    cleanup.current = () => { ro?.disconnect(); n.removeEventListener('wheel', onWheel); n.removeEventListener('touchstart', onStart); n.removeEventListener('touchmove', onMove); n.removeEventListener('scroll', onScroll); };
  }, [pin]);
  React.useEffect(() => () => cleanup.current?.(), []);
  const [lit, setLit] = React.useState<number | undefined>(focusIndex);
  React.useEffect(() => {
    if (focusIndex == null || !items.length) { setLit(undefined); return; }
    setLit(focusIndex);
    follow.current = false;
    ref.current?.scrollToIndex({ index: focusIndex, align: 'center' });
    const t = setTimeout(() => setLit(undefined), 2600);
    return () => clearTimeout(t);
  }, [focusIndex, items.length ? 1 : 0]);
  const context = React.useMemo(() => ({ header, footer, footerRef }), [header, footer, footerRef]);
  return (
    <Virtuoso
      ref={ref}
      // Remount once the first messages arrive so the list opens at the bottom.
      key={items.length ? 'ready' : 'empty'}
      style={{ height: '100%' }}
      data={items}
      firstItemIndex={firstIndex}
      initialTopMostItemIndex={initial}
      scrollerRef={scroller}
      followOutput={false}
      totalListHeightChanged={pin}
      atBottomStateChange={(atBottom) => { if (atBottom) { follow.current = true; pin(); } }}
      atBottomThreshold={40}
      increaseViewportBy={{ top: 600, bottom: 600 }}
      startReached={onStartReached}
      context={context}
      components={components}
      computeItemKey={(index) => index}
      itemContent={(index, m) => <div style={{ ...column, paddingBottom: 14 }}><div style={{ borderRadius: 'var(--radius-md)', transition: 'background var(--dur-slow)', background: index === lit ? 'var(--status-working-bg)' : 'transparent' }}>{renderItem(m, index)}</div></div>}
    />
  );
}
