import { describe, expect, it } from 'vitest';
import { sampleProject } from './sample';
import { useProject } from './store';

describe('project store update', () => {
  it('ignores a value returned by the recipe (Object.assign arrow)', () => {
    useProject.getState().load(sampleProject());
    const st = useProject.getState();
    // The exact shape the time-of-day slider used: returns the draft sub-object.
    expect(() => st.update('Change natural light', (d) => Object.assign(d.environment.daylight, { hour: 8 }), 'daylight')).not.toThrow();
    expect(useProject.getState().project.environment.daylight.hour).toBe(8);
  });

  it('coalesces a slider drag into one undo step', () => {
    useProject.getState().load(sampleProject());
    const h0 = useProject.getState().project.environment.daylight.hour;
    for (const h of [8, 9, 10, 11]) useProject.getState().update('Change natural light', (d) => void (d.environment.daylight.hour = h), 'daylight');
    expect(useProject.getState().project.environment.daylight.hour).toBe(11);
    useProject.getState().undo();
    expect(useProject.getState().project.environment.daylight.hour).toBe(h0);
  });
});
