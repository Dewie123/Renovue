// Header strip for a view pane (2D plan, 3D view): the controls that act on that view live
// in that view, so with both open each one is adjusted in place without a trip to a menu.
import type { ReactNode } from 'react';
import { useUI } from './uiStore';

export function PaneBar({ title, pane, left, right }: {
  /** The view this bar belongs to (gives it a maximise button); none for the compare view. */
  title: string; pane?: 'plan' | '3d'; left?: ReactNode; right?: ReactNode;
}) {
  const layout = useUI((s) => s.layout);
  const set = useUI((s) => s.set);
  const maximised = layout === pane;
  return (
    <div className="pane-bar">
      <span className="pane-title">{title}</span>
      <div className="pane-controls">{left}</div>
      <div className="pane-controls right">
        {right}
        {pane && <button
          className="pb-btn icon"
          onClick={() => set({ layout: maximised ? 'split' : pane })}
          title={maximised ? 'Show 2D plan and 3D side by side' : `Maximise the ${title.toLowerCase()}`}
        >{maximised ? '⧉' : '⤢'}</button>}
      </div>
    </div>
  );
}

/** Two or three mutually exclusive choices shown as one joined button group. */
export function Segmented<T extends string>({ value, options, onChange, title }: {
  value: T; options: { v: T; label: string; title?: string }[]; onChange: (v: T) => void; title?: string;
}) {
  return (
    <div className="pb-seg" role="radiogroup" title={title}>
      {options.map((o) => (
        <button
          key={o.v} role="radio" aria-checked={value === o.v} className={value === o.v ? 'on' : ''}
          onClick={() => onChange(o.v)} title={o.title}
        >{o.label}</button>
      ))}
    </div>
  );
}

/** A toggle shown as a pressed / unpressed button. */
export function Toggle({ on, onClick, children, title, accent }: {
  on: boolean; onClick: () => void; children: ReactNode; title?: string; accent?: boolean;
}) {
  return (
    <button className={`pb-btn${on ? (accent ? ' on accent' : ' on') : ''}`} aria-pressed={on} onClick={onClick} title={title}>
      {children}
    </button>
  );
}

export const Sep = () => <span className="pb-sep" />;
