import { useEffect, useRef, useState } from 'react';

/**
 * Numeric text field that behaves like a normal text box while you type.
 *
 * A controlled <input type="number"> that commits on every keystroke fights the user: clearing
 * the box commits 0 (or gets clamped back), "4" moves a wall to 4 mm before "4200" is finished,
 * and every intermediate value lands in the undo history. Here the text is a local draft while
 * the field has focus. It is committed on Enter, on blur or by the arrow keys (±step,
 * Shift ×10). Escape reverts. Empty or invalid text reverts to the last good value.
 * Simple arithmetic is accepted ("3600+150", "2400/2") so site measurements can be typed as read.
 */
export function NumberField({ value, onCommit, step = 1, min, max, decimals = 2, className, title, disabled, placeholder }: {
  value: number | undefined;
  onCommit: (v: number) => void;
  step?: number; min?: number; max?: number; decimals?: number;
  className?: string; title?: string; disabled?: boolean; placeholder?: string;
}) {
  const show = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? '' : String(Math.round(v * 10 ** decimals) / 10 ** decimals));
  const [draft, setDraft] = useState(show(value));
  const editing = useRef(false);

  // Follow external changes (undo, drag in the plan) unless the user is mid-edit.
  useEffect(() => { if (!editing.current) setDraft(show(value)); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  const clamp = (v: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
  const commit = (text: string) => {
    const v = evaluate(text);
    if (v === null) { setDraft(show(value)); return; }
    const c = clamp(v);
    setDraft(show(c));
    if (value === undefined || Math.abs(c - value) > 1e-9) onCommit(c);
  };

  return (
    <input
      type="text" inputMode="decimal" className={`numfield ${className ?? ''}`} title={title} disabled={disabled} placeholder={placeholder}
      value={draft}
      onFocus={(e) => { editing.current = true; e.currentTarget.select(); }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={(e) => { editing.current = false; commit(e.currentTarget.value); }}
      onKeyDown={(e) => {
        e.stopPropagation(); // keep plan/viewport shortcuts (W, D, Delete…) out of the field
        if (e.key === 'Enter') { commit(e.currentTarget.value); e.currentTarget.select(); }
        else if (e.key === 'Escape') { setDraft(show(value)); e.currentTarget.blur(); }
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const base = evaluate(e.currentTarget.value) ?? value ?? 0;
          commit(String(base + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1)));
        }
      }}
    />
  );
}

/** Parse a number or a simple + − × ÷ expression; null if it is not one. */
export function evaluate(text: string): number | null {
  const s = text.replace(/,/g, '').replace(/[×x]/g, '*').replace(/÷/g, '/').trim();
  if (!s) return null;
  if (!/^[-+*/().\d\s]+$/.test(s)) return null;
  // Tokenise and evaluate with precedence (no eval()).
  const toks = s.match(/\d*\.?\d+|[-+*/()]/g);
  if (!toks) return null;
  let i = 0;
  const expr = (): number => {
    let v = term();
    while (toks[i] === '+' || toks[i] === '-') { const op = toks[i++]; const r = term(); v = op === '+' ? v + r : v - r; }
    return v;
  };
  const term = (): number => {
    let v = factor();
    while (toks[i] === '*' || toks[i] === '/') { const op = toks[i++]; const r = factor(); v = op === '*' ? v * r : v / r; }
    return v;
  };
  const factor = (): number => {
    const t = toks[i++];
    if (t === '-') return -factor();
    if (t === '+') return factor();
    if (t === '(') { const v = expr(); if (toks[i++] !== ')') throw new Error('paren'); return v; }
    const n = Number(t);
    if (t === undefined || !Number.isFinite(n)) throw new Error('num');
    return n;
  };
  try {
    const v = expr();
    return i === toks.length && Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}
