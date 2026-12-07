// Faire glisser une ligne (avec sa poignée ≡) pour la monter ou la descendre, à la souris ou au doigt.
// Les autres lignes s'écartent pendant le glisser, comme dans l'app Mac.

import { useRef, useState } from './vendor/hooks.module.js';

export function useReorder(count, onMove) {
  const rows = useRef([]);
  const drag = useRef(null);
  const [state, setState] = useState(null); // { from, dy, to }

  function targetFor(d, dy) {
    const center = d.rects[d.from].top + d.rects[d.from].height / 2 + dy;
    let to = 0;
    d.rects.forEach((r, i) => {
      if (i !== d.from && r.top + r.height / 2 < center) to++;
    });
    return to;
  }

  function onPointerDown(index, event) {
    if (event.button !== undefined && event.button !== 0) return;
    event.preventDefault();
    const rects = rows.current.slice(0, count).map((el) => el.getBoundingClientRect());
    if (rects.length < 2 || rects.some((r) => !r)) return;
    const gap = Math.max(0, rects[1].top - rects[0].bottom);
    drag.current = { from: index, startY: event.clientY, rects, gap, pointer: event.pointerId };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setState({ from: index, dy: 0, to: index });
  }

  function onPointerMove(event) {
    const d = drag.current;
    if (!d || event.pointerId !== d.pointer) return;
    event.preventDefault();
    const first = d.rects[0], last = d.rects[d.rects.length - 1], own = d.rects[d.from];
    const dy = Math.min(Math.max(event.clientY - d.startY, first.top - own.top - own.height * 0.4),
      last.bottom - own.bottom + own.height * 0.4);
    setState({ from: d.from, dy, to: targetFor(d, dy) });
  }

  function onPointerUp(event) {
    const d = drag.current;
    if (!d || event.pointerId !== d.pointer) return;
    drag.current = null;
    const dy = event.type === 'pointercancel' ? 0 : state?.dy ?? 0;
    const to = targetFor(d, dy);
    setState(null);
    if (to !== d.from) onMove(d.from, to);
  }

  /** Décalage vertical de la ligne `index` pendant le glisser. */
  function styleFor(index) {
    const d = drag.current;
    if (!state || !d) return '';
    if (index === state.from) return `transform: translateY(${state.dy}px); transition: none;`;
    const shift = d.rects[state.from].height + d.gap;
    let y = 0;
    if (state.from < state.to && index > state.from && index <= state.to) y = -shift;
    if (state.to < state.from && index >= state.to && index < state.from) y = shift;
    return `transform: translateY(${y}px); transition: transform 0.18s ease;`;
  }

  return {
    draggingIndex: state ? state.from : null,
    rowRef: (index) => (el) => { rows.current[index] = el; },
    styleFor,
    handleProps: (index) => ({
      onPointerDown: (e) => onPointerDown(index, e),
      onPointerMove,
      onPointerUp,
      onPointerCancel: onPointerUp,
    }),
  };
}

/** Déplace un élément d'une liste (renvoie une nouvelle liste). */
export function moved(list, from, to) {
  const copy = [...list];
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}
