// Rendered photos kept with the project. Adding or deleting one is not an undo step (undoing a
// wall should never take a finished picture with it, and the pictures would bloat the history);
// it just marks the file as changed so it is saved.
import { nanoid } from 'nanoid';
import type { Photo, Project } from './types';
import { useProject } from './store';

/** The most photos one project keeps; the oldest are dropped beyond this. */
export const MAX_PHOTOS = 30;

/** The project with a photo added at the front (pure). */
export function withPhoto(p: Project, photo: Photo): Project {
  return { ...p, photos: [photo, ...p.photos].slice(0, MAX_PHOTOS) };
}

/** The project without the photo of that id (pure). */
export function withoutPhoto(p: Project, id: string): Project {
  return { ...p, photos: p.photos.filter((x) => x.id !== id) };
}

/** The next free name: "Photo 1", "Photo 2", ... */
export function nextPhotoName(p: Project): string {
  const used = new Set(p.photos.map((x) => x.name));
  for (let i = p.photos.length + 1; ; i++) if (!used.has(`Photo ${i}`)) return `Photo ${i}`;
}

export function addPhoto(src: string, width: number, height: number): Photo {
  const { project } = useProject.getState();
  const photo: Photo = {
    id: `photo-${nanoid(8)}`, name: nextPhotoName(project), createdAt: Date.now(), width, height, src,
    presetName: project.presets.find((x) => x.id === project.activePresetId)?.name,
  };
  useProject.setState({ project: withPhoto(project, photo), dirty: true });
  return photo;
}

export function removePhoto(id: string) {
  const { project } = useProject.getState();
  useProject.setState({ project: withoutPhoto(project, id), dirty: true });
}
