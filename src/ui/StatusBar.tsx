import { useProject } from '../model/store';
import { useUI } from './uiStore';

const TOOL_HINTS: Record<string, string> = {
  select: 'Click to select. Drag walls or endpoints to move. Delete removes the selection.',
  wall: 'Click to start a wall, click to add corners, type a length + Enter for exact size, Esc/double-click to finish. Snaps to the grid; hold Alt for free.',
  room: 'Drag a rectangle to create a room with four walls. Snaps to the grid; hold Alt for free.',
  roomLabel: 'Click inside a closed area to name it as a room.',
  door: 'Click on a wall to place a door.',
  window: 'Click on a wall to place a window.',
  opening: 'Click on a wall to place an opening without a door.',
  light: 'Click to place a light fitting.',
  electrical: 'Click on a wall to place an electrical point.',
  measure: 'Click two points to measure.',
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
