// Printable renovation report as one self-contained HTML document (inline CSS + inline SVG), so it
// can be printed to PDF by Electron (webContents.printToPDF) or by the browser's print dialog.
import type { Project } from '../model/types';
import { fmt, money } from './common';
import { computeElectrical, sideText, type ElectricalSchedule } from './electrical';
import { planSvg, escapeXml as x } from './planSvg';
import { computeTakeoff, orderQuantityText, TAKEOFF_ASSUMPTIONS, UNIT_LABEL, type Takeoff } from './takeoff';

export interface ReportOptions {
  includePlan?: boolean;
  includeTakeoff?: boolean;
  includeElectrical?: boolean;
  includeChecks?: boolean;
  /** Date string printed in the header (injected for deterministic tests). */
  date?: string;
}

const CSS = `
@page { size: A4; margin: 12mm; }
* { box-sizing: border-box; }
body { font: 9.5pt/1.35 'Segoe UI', Arial, sans-serif; color: #111; margin: 0; background: #fff; }
h1 { font-size: 17pt; margin: 0 0 2px; }
h2 { font-size: 12.5pt; margin: 18px 0 6px; border-bottom: 1.5px solid #111; padding-bottom: 2px; }
h3 { font-size: 10.5pt; margin: 12px 0 4px; }
.meta { color: #555; margin-bottom: 10px; }
table { width: 100%; border-collapse: collapse; margin: 4px 0 8px; page-break-inside: auto; }
tr { page-break-inside: avoid; }
thead { display: table-header-group; }
th, td { border: 0.6pt solid #bbb; padding: 2.5px 4px; text-align: left; vertical-align: top; }
th { background: #f1f3f5; font-weight: 600; }
td.n, th.n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
tr.total td { font-weight: 700; background: #f8f9fa; }
.surfaces { color: #555; font-size: 8pt; }
.plan { page-break-inside: avoid; border: 0.6pt solid #bbb; }
.plan svg { width: 100%; height: auto; max-height: 235mm; display: block; }
.legend { font-size: 8pt; color: #444; margin-top: 4px; }
.legend span { margin-right: 12px; }
.sev { font-weight: 700; text-transform: uppercase; font-size: 8pt; }
.sev.error { color: #b91c1c; } .sev.warning { color: #b45309; } .sev.info { color: #1d4ed8; }
.note { color: #555; font-size: 8.5pt; }
ul.note { padding-left: 16px; margin: 4px 0; }
.page-break { page-break-before: always; }
`;

export function takeoffTableHtml(t: Takeoff): string {
  const rows = t.rows.map((r) => `<tr>
    <td><b>${x(r.name)}</b>${r.supplier ? `<br><span class="surfaces">${x(r.supplier)}${r.code ? ` · ${x(r.code)}` : ''}</span>` : ''}
      <div class="surfaces">${r.surfaces.map((s) => `${x(s.label)}: ${s.areaM2.toFixed(2)} m²`).join('<br>')}</div></td>
    <td class="n">${r.wallM2 ? r.wallM2.toFixed(2) : ''}</td>
    <td class="n">${r.floorM2 ? r.floorM2.toFixed(2) : ''}</td>
    <td class="n">${r.ceilingM2 ? r.ceilingM2.toFixed(2) : ''}</td>
    <td class="n">${r.areaM2.toFixed(2)}</td>
    <td class="n">${x(orderQuantityText(r))}${r.wastePct ? `<br><span class="surfaces">incl. ${r.wastePct}% waste</span>` : ''}</td>
    <td class="n">${r.price !== undefined ? `${money(r.price)}/${UNIT_LABEL[r.priceUnit ?? 'm2']}` : ''}</td>
    <td class="n">${r.cost !== undefined ? money(r.cost) : `<span class="surfaces">${x(r.costNote ?? '')}</span>`}</td>
  </tr>`).join('');
  return `<table>
    <thead><tr><th>Material / surfaces</th><th class="n">Wall m²</th><th class="n">Floor m²</th><th class="n">Ceiling m²</th><th class="n">Net m²</th><th class="n">Order</th><th class="n">Rate</th><th class="n">Cost</th></tr></thead>
    <tbody>${rows}
    <tr class="total"><td>Total</td><td class="n">${t.totals.wallM2.toFixed(2)}</td><td class="n">${t.totals.floorM2.toFixed(2)}</td><td class="n">${t.totals.ceilingM2.toFixed(2)}</td><td></td><td></td><td></td><td class="n">${money(t.totals.cost)}</td></tr>
    </tbody></table>
    ${t.totals.unpricedRows ? `<div class="note">${t.totals.unpricedRows} material(s) have no price yet; set prices in Material Studio to complete the estimate.</div>` : ''}`;
}

function skirtingHtml(t: Takeoff): string {
  return `<table><thead><tr><th>Room</th><th class="n">Perimeter m</th><th class="n">Less doors/openings m</th><th class="n">Skirting m</th></tr></thead><tbody>
    ${t.skirting.rooms.map((s) => `<tr><td>${x(s.roomName)}</td><td class="n">${s.perimeterM.toFixed(2)}</td><td class="n">${s.deductM.toFixed(2)}</td><td class="n">${s.lengthM.toFixed(2)}</td></tr>`).join('')}
    <tr class="total"><td>Total</td><td></td><td></td><td class="n">${t.skirting.totalM.toFixed(2)}</td></tr></tbody></table>`;
}

export function electricalTableHtml(s: ElectricalSchedule): string {
  const byRoom = s.rooms.map((g) => `<tr><th colspan="7">${x(g.roomName)}</th></tr>` + g.points.map((p) => `<tr>
    <td>${p.ref}</td><td><b>${x(p.symbol)}</b></td><td>${x(p.typeLabel)}</td><td>${x(p.label)}</td>
    <td class="n">${p.elevationMm}</td><td>${x(sideText(p))}</td><td>${x(p.controls.join(', '))}</td></tr>`).join('')).join('');
  return `<table><thead><tr><th>Ref</th><th>Sym</th><th>Type</th><th>Label</th><th class="n">AFFL mm</th><th>Wall / side / offset</th><th>Controls</th></tr></thead><tbody>${byRoom}</tbody></table>`;
}

export function lightsTableHtml(s: ElectricalSchedule): string {
  return `<table><thead><tr><th>Ref</th><th>Room</th><th>Fitting</th><th class="n">Lumens</th><th class="n">CCT</th><th class="n">CRI</th><th class="n">Beam</th><th>Switched by</th></tr></thead><tbody>
    ${s.lights.map((l) => `<tr><td>${l.ref}</td><td>${x(l.roomName)}</td><td>${x(l.typeLabel)}${l.name ? ` – ${x(l.name)}` : ''}${l.lengthM ? ` (${l.lengthM.toFixed(2)} m)` : ''}</td>
      <td class="n">${fmt(l.lumens, 0)}</td><td class="n">${l.cct} K</td><td class="n">${l.cri}</td><td class="n">${l.beamAngle}°</td><td>${x(l.switches.join(', ') || '—')}</td></tr>`).join('')}
  </tbody></table>`;
}

function countsHtml(s: ElectricalSchedule): string {
  return `<table><thead><tr><th>Sym</th><th>Type</th><th class="n">Qty</th></tr></thead><tbody>
    ${s.counts.map((c) => `<tr><td><b>${x(c.symbol)}</b></td><td>${x(c.label)}</td><td class="n">${c.count}</td></tr>`).join('')}
    ${s.lightCounts.map((c) => `<tr><td>◯</td><td>${x(c.label)} (total ${fmt(c.lumens, 0)} lm)</td><td class="n">${c.count}</td></tr>`).join('')}
  </tbody></table>`;
}

function issuesHtml(s: ElectricalSchedule): string {
  if (!s.issues.length) return '<p>No issues found.</p>';
  return `<table><thead><tr><th>Severity</th><th>Issue</th><th>Detail</th></tr></thead><tbody>
    ${s.issues.map((i) => `<tr><td><span class="sev ${i.severity}">${i.severity}</span></td><td>${x(i.title)}</td><td>${x(i.detail)}</td></tr>`).join('')}
  </tbody></table>`;
}

export function buildReportHtml(project: Project, opts: ReportOptions = {}): string {
  const o = { includePlan: true, includeTakeoff: true, includeElectrical: true, includeChecks: true, ...opts };
  const takeoff = computeTakeoff(project);
  const elec = computeElectrical(project);
  const date = o.date ?? new Date().toLocaleDateString('en-SG', { year: 'numeric', month: 'short', day: 'numeric' });
  const body: string[] = [];
  body.push(`<h1>${x(project.name)}</h1><div class="meta">Renovation report · Scheme: ${x(takeoff.schemeName)} · ${x(date)} · Generated by 3Drenoview</div>`);

  if (o.includePlan) {
    for (const level of project.levels) {
      body.push(`<h2>Plan – ${x(level.name)}</h2><div class="plan">${planSvg(project, level.id)}</div>
        <div class="legend"><span><b>Grey</b> walls</span><span style="color:#0e7490">Openings &amp; door swings</span><span style="color:#b91c1c">Dimensions (mm)</span>
        <span style="color:#b45309">◯ Lights</span><span style="color:#7c3aed">Electrical symbols (see schedule)</span></div>`);
    }
  }
  if (o.includeTakeoff) {
    body.push(`<h2 class="${o.includePlan ? 'page-break' : ''}">Quantities &amp; cost estimate</h2>${takeoffTableHtml(takeoff)}`);
    body.push(`<h3>Skirting</h3>${skirtingHtml(takeoff)}`);
    if (takeoff.excluded.length) body.push(`<div class="note">${takeoff.excluded.length} outside wall faces (${fmt(takeoff.excluded.reduce((a, e) => a + e.areaM2, 0), 2)} m²) are not included.</div>`);
    if (takeoff.openRooms.length) body.push(`<div class="note">Not measured (walls not closed): ${x(takeoff.openRooms.join(', '))}.</div>`);
    body.push(`<h3>Assumptions</h3><ul class="note">${TAKEOFF_ASSUMPTIONS.map((a) => `<li>${x(a)}</li>`).join('')}</ul>`);
  }
  if (o.includeElectrical) {
    body.push(`<h2 class="page-break">Electrical schedule</h2>${electricalTableHtml(elec)}`);
    body.push(`<h3>Counts</h3>${countsHtml(elec)}`);
    body.push(`<h3>Lighting schedule</h3>${lightsTableHtml(elec)}`);
    body.push('<div class="note">Heights are to the centre of the plate above finished floor level (AFFL). Offsets are measured along the wall from its start point. Confirm all electrical work with your Licensed Electrical Worker (LEW).</div>');
  }
  if (o.includeChecks) body.push(`<h2>Design checks</h2>${issuesHtml(elec)}`);

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${x(project.name)} – renovation report</title><style>${CSS}</style></head><body>${body.join('\n')}</body></html>`;
}
