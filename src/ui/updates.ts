// App version, release channel and automatic updates, as seen by the page.
// The work happens in electron/main.cjs (electron-updater); this mirrors its status and shows the
// "Update ready" notice. In a plain browser (pnpm dev) there are no updates: channel 'dev'.
import { create } from 'zustand';
import { toast } from './Toast';
import { confirmDiscard } from './fileio';

export type Channel = 'production' | 'test' | 'dev';
export interface UpdateStatus {
  state: 'idle' | 'disabled' | 'checking' | 'none' | 'downloading' | 'ready' | 'error';
  version: string | null;
  percent: number;
  message: string;
}
interface Bridge {
  appInfo: () => Promise<{ version: string; channel: Channel; updates: UpdateStatus }>;
  checkForUpdates: () => Promise<UpdateStatus>;
  installUpdate: () => void;
  onUpdateStatus: (cb: (s: UpdateStatus) => void) => void;
}
declare const __APP_VERSION__: string;
const bridge = (window as unknown as { renoview?: Partial<Bridge> }).renoview;
const hasUpdater = !!bridge?.appInfo;

export const useAppInfo = create<{ version: string; channel: Channel; updates: UpdateStatus }>(() => ({
  version: __APP_VERSION__,
  channel: 'dev',
  updates: { state: 'disabled', version: null, percent: 0, message: 'Updates are off in development.' },
}));

let announced: string | null = null;
function onStatus(s: UpdateStatus) {
  useAppInfo.setState({ updates: s });
  if (s.state === 'ready' && s.version && announced !== s.version) {
    announced = s.version;
    toast(`Renovue ${s.version} is ready to install`, { ms: 0, action: { label: 'Restart now', onClick: () => void installUpdate() } });
  }
}

export async function initAppInfo() {
  if (!hasUpdater) return;
  const info = await bridge!.appInfo!();
  useAppInfo.setState({ version: info.version, channel: info.channel });
  bridge!.onUpdateStatus!(onStatus);
  onStatus(info.updates);
}

export async function checkForUpdates() {
  if (!hasUpdater) return;
  onStatus(await bridge!.checkForUpdates!());
}

/** Restart into the downloaded update, after offering to save unsaved work. */
export async function installUpdate() {
  if (!hasUpdater || useAppInfo.getState().updates.state !== 'ready') return;
  if (!(await confirmDiscard('restarting to update'))) return;
  bridge!.installUpdate!();
}

export function describeUpdates(u: UpdateStatus): string {
  switch (u.state) {
    case 'disabled': return u.message || 'Updates are off.';
    case 'checking': return 'Checking for updates…';
    case 'none': return 'You have the latest version.';
    case 'downloading': return `Downloading ${u.version ?? 'update'}… ${u.percent}%`;
    case 'ready': return `Version ${u.version} is downloaded and ready to install.`;
    case 'error': return `Could not check for updates: ${u.message}`;
    default: return 'Updates are checked shortly after start.';
  }
}
