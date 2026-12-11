// Design checks panel: live list of electrical / layout issues; click one to select the element.
import { useMemo } from 'react';
import { useProject } from '../model/store';
import { checkProject, type Severity } from '../model/rules';
import { useUI } from './uiStore';

const ICON: Record<Severity, string> = { error: '⛔', warning: '⚠', info: 'ℹ' };

export function ChecksTab() {
  const project = useProject((s) => s.project);
  const ui = useUI();
  const issues = useMemo(() => checkProject(project, ui.levelId), [project, ui.levelId]);
  const counts = { error: 0, warning: 0, info: 0 };
  for (const i of issues) counts[i.severity]++;
  return (
    <div className="section checks">
      <div className="section-title">Design checks</div>
      <div className="hint">
        {counts.error} errors · {counts.warning} warnings · {counts.info} notes. Based on common Singapore practice:
        confirm electrical work with your Licensed Electrical Worker.
      </div>
      {issues.length === 0 && <div className="checks-ok">No issues found.</div>}
      {issues.map((i) => (
        <button
          key={i.id}
          className={`check-item ${i.severity}`}
          onClick={() => i.target && ui.select({ type: i.target.type, id: i.target.id })}
          title={i.detail}
        >
          <span className="check-icon">{ICON[i.severity]}</span>
          <span>
            <span className="check-title">{i.title}</span>
            <span className="check-detail">{i.detail}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
