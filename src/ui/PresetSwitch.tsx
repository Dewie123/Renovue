// Quick preset switcher in the 3D pane bar, for flipping between design options while looking
// at the same shot. Hidden until the project has presets.
import { Layers } from 'lucide-react';
import { useProject } from '../model/store';
import { matchingPreset } from '../model/designPresets';
import { switchToPreset } from './PresetsTab';
import { Sep } from './PaneBar';

export function PresetSwitch() {
  const project = useProject((s) => s.project);
  if (!project.presets.length) return null;
  const cur = matchingPreset(project);
  return (
    <>
      <Sep />
      <label className="pb-preset" title="Switch design preset (Alt+1…9)">
        <Layers size={14} />
        <select className="pb-select" value={cur?.id ?? ''} onChange={(e) => void switchToPreset(e.target.value)}>
          {!cur && <option value="" disabled>Unsaved</option>}
          {project.presets.map((p, i) => <option key={p.id} value={p.id}>{i < 9 ? `${i + 1}. ` : ''}{p.name}</option>)}
        </select>
      </label>
    </>
  );
}
