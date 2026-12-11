// Export dialog: quantity takeoff & cost, electrical schedule, and downloads (DXF, CSV, PDF report).
import { useEffect, useMemo, useState } from 'react';
import { useProject } from '../model/store';
import { useUI } from './uiStore';
import { computeTakeoff, orderQuantityText, takeoffCsv, TAKEOFF_ASSUMPTIONS, UNIT_LABEL } from '../export/takeoff';
import { computeElectrical, electricalCsv, sideText } from '../export/electrical';
import { projectToDxf } from '../export/dxf';
import { planSvg } from '../export/planSvg';
import { buildReportHtml } from '../export/report';
import { fmt, money, safeFileName, toCsv } from '../export/common';
import { savePdf, saveTextFile } from '../export/save';

type Tab = 'quantities' | 'electrical' | 'downloads';

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const project = useProject((s) => s.project);
  const levelId = useUI((s) => s.levelId);
  const [tab, setTab] = useState<Tab>('quantities');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState({ includePlan: true, includeTakeoff: true, includeElectrical: true, includeChecks: true });
  const takeoff = useMemo(() => computeTakeoff(project), [project]);
  const elec = useMemo(() => computeElectrical(project), [project]);
  const previewSvg = useMemo(() => (tab === 'downloads' ? planSvg(project, levelId) : ''), [tab, project, levelId]);
  const base = safeFileName(project.name);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const run = async (label: string, fn: () => Promise<string | null>) => {
    setBusy(true);
    setStatus(`${label}…`);
    try {
      const res = await fn();
      setStatus(res ? `Saved ${res}` : `${label}: done`);
    } catch (e) {
      setStatus(`${label} failed: ${String(e)}`);
    } finally {
      setBusy(false);
    }
  };
  const saveTakeoffCsv = () => run('Quantities CSV', () => saveTextFile(`${base}-quantities.csv`, toCsv(takeoffCsv(takeoff)), 'text/csv', 'CSV spreadsheet'));
  const saveElecCsv = () => run('Electrical CSV', () => saveTextFile(`${base}-electrical.csv`, toCsv(electricalCsv(elec)), 'text/csv', 'CSV spreadsheet'));
  const saveDxf = () => run('DXF plan', () => saveTextFile(`${base}-plan.dxf`, projectToDxf(project, levelId), 'application/dxf', 'DXF drawing'));
  const savePlanSvg = () => run('SVG plan', () => saveTextFile(`${base}-plan.svg`, planSvg(project, levelId), 'image/svg+xml', 'SVG image'));
  const saveReport = () => run('PDF report', () => savePdf(`${base}-report.pdf`, buildReportHtml(project, report)));

  const counts = { error: 0, warning: 0, info: 0 };
  for (const i of elec.issues) counts[i.severity]++;

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal export-dialog" role="dialog" aria-label="Export">
        <div className="modal-head">
          <span className="modal-title">Export – {project.name}</span>
          <div className="modal-tabs">
            <button className={tab === 'quantities' ? 'active' : ''} onClick={() => setTab('quantities')}>Quantities &amp; cost</button>
            <button className={tab === 'electrical' ? 'active' : ''} onClick={() => setTab('electrical')}>Electrical schedule</button>
            <button className={tab === 'downloads' ? 'active' : ''} onClick={() => setTab('downloads')}>Downloads</button>
          </div>
          <button onClick={onClose} title="Close (Esc)">✕</button>
        </div>

        <div className="modal-body">
          {tab === 'quantities' && (
            <>
              <div className="export-actions">
                <span className="hint">Scheme: <b>{takeoff.schemeName}</b>. Prices are set per material in Material Studio.</span>
                <button onClick={saveTakeoffCsv} disabled={busy}>Download CSV</button>
              </div>
              <table className="export-table">
                <thead>
                  <tr>
                    <th>Material</th><th className="n">Wall m²</th><th className="n">Floor m²</th><th className="n">Ceiling m²</th>
                    <th className="n">Net m²</th><th className="n">Order</th><th className="n">Rate</th><th className="n">Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {takeoff.rows.map((r) => (
                    <tr key={r.materialId}>
                      <td>
                        <details>
                          <summary>{r.name}</summary>
                          {r.surfaces.map((s) => (
                            <div key={s.key} className="export-surface">
                              {s.label}: {s.areaM2.toFixed(2)} m²
                              {s.openingsM2 ? ` (gross ${s.grossM2?.toFixed(2)}, openings −${s.openingsM2.toFixed(2)})` : ''}
                              {!s.assigned && <span className="muted"> · default</span>}
                            </div>
                          ))}
                        </details>
                      </td>
                      <td className="n">{r.wallM2 ? r.wallM2.toFixed(2) : ''}</td>
                      <td className="n">{r.floorM2 ? r.floorM2.toFixed(2) : ''}</td>
                      <td className="n">{r.ceilingM2 ? r.ceilingM2.toFixed(2) : ''}</td>
                      <td className="n">{r.areaM2.toFixed(2)}</td>
                      <td className="n">{orderQuantityText(r)}{r.wastePct ? <div className="muted">incl. {r.wastePct}% waste</div> : null}</td>
                      <td className="n">{r.price !== undefined ? `${money(r.price)}/${UNIT_LABEL[r.priceUnit ?? 'm2']}` : ''}</td>
                      <td className="n">{r.cost !== undefined ? money(r.cost) : <span className="muted">{r.costNote}</span>}</td>
                    </tr>
                  ))}
                  <tr className="total">
                    <td>Total</td>
                    <td className="n">{takeoff.totals.wallM2.toFixed(2)}</td>
                    <td className="n">{takeoff.totals.floorM2.toFixed(2)}</td>
                    <td className="n">{takeoff.totals.ceilingM2.toFixed(2)}</td>
                    <td /><td /><td />
                    <td className="n">{money(takeoff.totals.cost)}</td>
                  </tr>
                </tbody>
              </table>
              {takeoff.totals.unpricedRows > 0 && (
                <div className="hint">{takeoff.totals.unpricedRows} material(s) have no usable price, so the total is incomplete.</div>
              )}
              <div className="section-title">Skirting</div>
              <table className="export-table">
                <thead><tr><th>Room</th><th className="n">Perimeter m</th><th className="n">Less doors m</th><th className="n">Skirting m</th></tr></thead>
                <tbody>
                  {takeoff.skirting.rooms.map((s) => (
                    <tr key={s.roomId}><td>{s.roomName}</td><td className="n">{s.perimeterM.toFixed(2)}</td><td className="n">{s.deductM.toFixed(2)}</td><td className="n">{s.lengthM.toFixed(2)}</td></tr>
                  ))}
                  <tr className="total"><td>Total</td><td /><td /><td className="n">{takeoff.skirting.totalM.toFixed(2)}</td></tr>
                </tbody>
              </table>
              {takeoff.excluded.length > 0 && (
                <div className="hint">
                  {takeoff.excluded.length} outside wall faces ({fmt(takeoff.excluded.reduce((a, e) => a + e.areaM2, 0))} m²) are not counted. Assign them a material in the scheme to include them.
                </div>
              )}
              {takeoff.openRooms.length > 0 && <div className="warn">Not measured (walls not closed): {takeoff.openRooms.join(', ')}</div>}
              <details className="hint">
                <summary>Assumptions</summary>
                <ul>{TAKEOFF_ASSUMPTIONS.map((a) => <li key={a}>{a}</li>)}</ul>
              </details>
            </>
          )}

          {tab === 'electrical' && (
            <>
              <div className="export-actions">
                <span className="hint">
                  {elec.points.length} points · {elec.lights.length} lights · {counts.error} errors · {counts.warning} warnings · {counts.info} notes
                </span>
                <button onClick={saveElecCsv} disabled={busy}>Download CSV</button>
              </div>
              <table className="export-table">
                <thead><tr><th>Ref</th><th>Sym</th><th>Type</th><th>Label</th><th className="n">AFFL mm</th><th>Wall / side / offset</th><th>Controls</th></tr></thead>
                <tbody>
                  {elec.rooms.map((g) => [
                    <tr key={`room-${g.roomName}`} className="group"><td colSpan={7}>{g.roomName}</td></tr>,
                    ...g.points.map((p) => (
                      <tr key={p.id}>
                        <td>{p.ref}</td><td><b>{p.symbol}</b></td><td>{p.typeLabel}</td><td>{p.label}</td>
                        <td className="n">{p.elevationMm}</td><td>{sideText(p)}</td><td>{p.controls.join(', ')}</td>
                      </tr>
                    )),
                  ])}
                </tbody>
              </table>
              <div className="export-cols">
                <div>
                  <div className="section-title">Counts</div>
                  <table className="export-table">
                    <tbody>
                      {elec.counts.map((c) => <tr key={c.kind}><td><b>{c.symbol}</b></td><td>{c.label}</td><td className="n">{c.count}</td></tr>)}
                    </tbody>
                  </table>
                </div>
                <div>
                  <div className="section-title">Lights</div>
                  <table className="export-table">
                    <thead><tr><th>Ref</th><th>Room</th><th>Fitting</th><th className="n">lm</th><th className="n">CCT</th><th className="n">Beam</th><th>Switch</th></tr></thead>
                    <tbody>
                      {elec.lights.map((l) => (
                        <tr key={l.id}>
                          <td>{l.ref}</td><td>{l.roomName}</td><td>{l.typeLabel}{l.name ? ` – ${l.name}` : ''}</td>
                          <td className="n">{l.lumens}</td><td className="n">{l.cct} K</td><td className="n">{l.beamAngle}°</td><td>{l.switches.join(', ') || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="section-title">Design checks</div>
              {elec.issues.length === 0 && <div className="hint">No issues found.</div>}
              {elec.issues.map((i) => (
                <div key={i.id} className={`export-issue ${i.severity}`}><b>{i.title}</b> — {i.detail}</div>
              ))}
            </>
          )}

          {tab === 'downloads' && (
            <div className="export-downloads">
              <div className="export-cards">
                <div className="export-card">
                  <div className="section-title">Plan drawing</div>
                  <div className="hint">DXF (AutoCAD R12, mm) for your designer or contractor's CAD. Layers: WALLS, OPENINGS, ROOMS, DIMENSIONS, ELECTRICAL, LIGHTS.</div>
                  <button onClick={saveDxf} disabled={busy}>Save DXF</button>{' '}
                  <button onClick={savePlanSvg} disabled={busy}>Save SVG</button>
                </div>
                <div className="export-card">
                  <div className="section-title">Spreadsheets</div>
                  <div className="hint">CSV files open in Excel, Numbers or Google Sheets.</div>
                  <button onClick={saveTakeoffCsv} disabled={busy}>Quantities CSV</button>{' '}
                  <button onClick={saveElecCsv} disabled={busy}>Electrical CSV</button>
                </div>
                <div className="export-card">
                  <div className="section-title">Report</div>
                  {([
                    ['includePlan', 'Plan with dimensions & symbols'],
                    ['includeTakeoff', 'Quantities & cost'],
                    ['includeElectrical', 'Electrical & lighting schedule'],
                    ['includeChecks', 'Design checks'],
                  ] as const).map(([k, label]) => (
                    <label key={k} className="check">
                      <input type="checkbox" checked={report[k]} onChange={(e) => setReport({ ...report, [k]: e.target.checked })} /> {label}
                    </label>
                  ))}
                  <button className="primary" onClick={saveReport} disabled={busy}>Print / Save PDF</button>
                </div>
              </div>
              <div className="export-preview" dangerouslySetInnerHTML={{ __html: previewSvg }} />
            </div>
          )}
        </div>
        <div className="modal-foot hint">{status || 'All exports are generated on this computer; nothing is uploaded.'}</div>
      </div>
    </div>
  );
}
