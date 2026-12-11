import { describe, expect, it } from 'vitest';
import { sampleProject } from './sample';
import { checkProject } from './rules';

const L1 = 'level-1';

describe('design checks', () => {
  it('the sample flat has no errors or warnings', () => {
    const issues = checkProject(sampleProject(), L1);
    expect(issues.filter((i) => i.severity !== 'info')).toEqual([]);
  });

  it('flags a socket inside the bathroom', () => {
    const p = sampleProject();
    // w-bath: L side = kitchen, R side = bathroom.
    p.electrical['x'] = { id: 'x', levelId: L1, kind: 'socket-13a', wallId: 'w-bath', offset: 1500, side: 'R', elevation: 300, controls: [], label: '' };
    const issues = checkProject(p, L1);
    expect(issues.some((i) => i.id === 'e-wet-x' && i.severity === 'warning')).toBe(true);
  });

  it('flags overlapping plates and points off the wall', () => {
    const p = sampleProject();
    p.electrical['a'] = { id: 'a', levelId: L1, kind: 'socket-13a', wallId: 'w-left', offset: 4230, side: 'L', elevation: 300, controls: [], label: '' };
    p.electrical['b'] = { id: 'b', levelId: L1, kind: 'data', wallId: 'w-left', offset: 30, side: 'L', elevation: 300, controls: [], label: '' };
    const ids = checkProject(p, L1).map((i) => i.id);
    expect(ids.some((id) => id.startsWith('e-ovl-') && id.includes('a'))).toBe(true);
    expect(ids).toContain('e-off-b');
  });

  it('flags a point that clashes with a door', () => {
    const p = sampleProject();
    // Main door on w-left is centred at offset 1500, 900 wide.
    p.electrical['d'] = { id: 'd', levelId: L1, kind: 'switch-1g', wallId: 'w-left', offset: 1700, side: 'L', elevation: 1350, controls: [], label: '' };
    expect(checkProject(p, L1).map((i) => i.id)).toContain('e-open-d-o-main');
  });

  it('flags lights without switches and unenclosed rooms', () => {
    const p = sampleProject();
    for (const e of Object.values(p.electrical)) e.controls = [];
    p.rooms['r-x'] = { id: 'r-x', levelId: L1, name: 'Store', seed: { x: 20000, y: 20000 }, ceilingHeight: 2600, floorOffset: 0, skirting: { height: 80, depth: 12, materialId: 'skirting-white' } };
    const issues = checkProject(p, L1);
    expect(issues.filter((i) => i.id.startsWith('l-nosw-')).length).toBe(Object.keys(p.lights).length);
    expect(issues.find((i) => i.id === 'r-open-r-x')?.severity).toBe('error');
  });
});
