import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { MenuEntry } from '../../core/services';

/** Compass slots of the radial part, filled in this order (as Inventor's marking menu). */
const SLOTS = [
  { id: 'n', angle: -90, at: [0, -60] },
  { id: 'e', angle: 0, at: [40, 0] },
  { id: 's', angle: 90, at: [0, 60] },
  { id: 'w', angle: 180, at: [-40, 0] },
  { id: 'ne', angle: -45, at: [30, -28] },
  { id: 'se', angle: 45, at: [30, 28] },
  { id: 'sw', angle: 135, at: [-30, 28] },
  { id: 'nw', angle: -135, at: [-30, -28] },
] as const;

/** Pointer travel (px) after which a direction is chosen. */
export const GESTURE_DISTANCE = 30;

/** Index of the slot whose direction is closest to the pointer offset, among `count` used slots. */
export function slotForOffset(dx: number, dy: number, count: number): number | null {
  if (Math.hypot(dx, dy) < GESTURE_DISTANCE || count === 0) return null;
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  let best: number | null = null;
  let bestDiff = Infinity;
  SLOTS.slice(0, count).forEach((slot, i) => {
    const diff = Math.abs(((angle - slot.angle + 540) % 360) - 180);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  });
  return bestDiff <= 67.5 ? best : null;
}

/**
 * Inventor-style marking menu: up to eight commands around the cursor, the rest in an
 * overflow list below. Click an entry, or keep the right button pressed, move in its
 * direction and release (marking gesture).
 */
export function MarkingMenu({ menu, onClose }: { menu: { entries: MenuEntry[]; x: number; y: number }; onClose: () => void }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState<number | null>(null);
  const radial = menu.entries.slice(0, SLOTS.length);
  const overflow = menu.entries.slice(SLOTS.length);

  const run = (entry: MenuEntry) => {
    onClose();
    entry.run();
  };

  // Keep the whole menu inside the graphics window.
  useLayoutEffect(() => {
    const el = ref.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    const box = parent.getBoundingClientRect();
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const child of el.querySelectorAll<HTMLElement>('.mm-item, .mm-overflow')) {
      const r = child.getBoundingClientRect();
      minX = Math.min(minX, r.left);
      minY = Math.min(minY, r.top);
      maxX = Math.max(maxX, r.right);
      maxY = Math.max(maxY, r.bottom);
    }
    if (minX === Infinity) return;
    const margin = 4;
    const dx = minX < box.left + margin ? box.left + margin - minX : maxX > box.right - margin ? box.right - margin - maxX : 0;
    const dy = minY < box.top + margin ? box.top + margin - minY : maxY > box.bottom - margin ? box.bottom - margin - maxY : 0;
    if (dx || dy) setShift({ x: dx, y: dy });
  }, []);

  useEffect(() => {
    const parent = ref.current?.parentElement;
    const origin = () => {
      const box = parent?.getBoundingClientRect();
      return { x: (box?.left ?? 0) + menu.x, y: (box?.top ?? 0) + menu.y };
    };
    let gesture = true; // right button still down from opening the menu
    const onMove = (e: PointerEvent) => {
      if (!gesture || (e.buttons & 2) === 0) return;
      const o = origin();
      setActive(slotForOffset(e.clientX - o.x, e.clientY - o.y, radial.length));
    };
    const onUp = (e: PointerEvent) => {
      if (e.button !== 2 || !gesture) return;
      gesture = false;
      const o = origin();
      const slot = slotForOffset(e.clientX - o.x, e.clientY - o.y, radial.length);
      if (slot !== null) run(radial[slot]!);
      else setActive(null);
    };
    const close = () => onClose();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey, true);
    };
    // The menu is re-mounted (keyed) for every opening.
  }, []);

  const cx = menu.x + shift.x;
  const cy = menu.y + shift.y;
  return (
    <div
      ref={ref}
      className="marking-menu"
      role="menu"
      data-testid="marking-menu"
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="mm-center" style={{ left: menu.x, top: menu.y }} aria-hidden="true" />
      {radial.map((entry, i) => {
        const slot = SLOTS[i]!;
        return (
          <button
            key={entry.label}
            type="button"
            role="menuitem"
            className={`mm-item mm-${slot.id}${active === i ? ' active' : ''}`}
            data-slot={slot.id}
            style={{ left: cx + slot.at[0], top: cy + slot.at[1] }}
            onClick={() => run(entry)}
          >
            {entry.label}
          </button>
        );
      })}
      {overflow.length > 0 && (
        <div className="mm-overflow" role="group" aria-label={t('shell.menu.more')} style={{ left: cx, top: cy + 96 }}>
          {overflow.map((entry) => (
            <button key={entry.label} type="button" role="menuitem" className={entry.separatorBefore ? 'separated' : undefined} onClick={() => run(entry)}>
              {entry.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
