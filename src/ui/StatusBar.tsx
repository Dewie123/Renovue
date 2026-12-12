import { useProject } from '../model/store';
import { useUI } from './uiStore';

/** One line on how to use the active tool (tool settings float at the top of the plan). */
const TOOL_HINTS: Record<string, string> = {
  select: 'Click anything in the plan or 3D view to see its properties. Drag to move; drag a wall end to reshape. Del deletes, Esc deselects.',
  wall: 'Click to start a wall, click for each corner; type a length + Enter for an exact size; double-click or Esc to finish. Hold Alt for no snapping.',
  room: 'Drag a rectangle to draw a room with its four walls. Hold Alt for no snapping.',
  roomLabel: 'Click inside a room, type its name and press Enter. A room that already has a name is renamed.',
  door: 'Choose the door at the top of the plan, then click on a wall to place it.',
  window: 'Choose the window at the top of the plan, then click on a wall to place it.',
  opening: 'Click on a wall to cut an opening with no door (an archway or pass-through).',
  light: 'Click in the plan to place the fitting chosen in the Lighting panel.',
  electrical: 'Choose the point at the top of the plan, then click near a wall to place it.',
  builtin: 'Pick an item in the Carpentry panel, then click in the plan. Near a wall it backs onto it; R rotates.',
  measure: 'Click two points to measure between them. Hold Alt for free points.',
};

export function StatusBar() {
  const tool = useUI((s) => s.tool);
  const { past, dirty, filePath } = useProject();
  return (
    <div className="statusbar">
      <span>{TOOL_HINTS[tool]}</span>
      <span className="spacer" />
      <span>{past.length ? `Last: ${past[past.length - 1].label}` : 'No changes yet'}</span>
      <span>{filePath ? filePath.split(/[\\/]/).pop() : 'Unsaved project'}{dirty ? ' •' : ''}</span>
    </div>
  );
}
