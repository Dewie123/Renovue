// Help → About: version, release channel and update status, with a "Check for updates" button.
import { Info } from 'lucide-react';
import { Dialog } from './Dialog';
import { checkForUpdates, describeUpdates, installUpdate, useAppInfo } from './updates';

const CHANNEL_LABEL = { production: 'Production', test: 'Test', dev: 'Development' } as const;

export function AboutDialog({ onClose }: { onClose: () => void }) {
  const { version, channel, updates } = useAppInfo();
  const busy = updates.state === 'checking' || updates.state === 'downloading';
  return (
    <Dialog
      title="About Renovue" icon={<Info size={18} />} onClose={onClose}
      actions={<>
        {channel !== 'dev' && updates.state === 'ready'
          ? <button className="primary" onClick={() => void installUpdate()}>Restart and update</button>
          : channel !== 'dev' && updates.state !== 'disabled' && <button disabled={busy} onClick={() => void checkForUpdates()}>Check for updates</button>}
        <button className={channel === 'dev' || updates.state !== 'ready' ? 'primary' : ''} onClick={onClose}>Close</button>
      </>}
    >
      <div className="about">
        <img src="./favicon.png" alt="" width={48} height={48} />
        <div>
          <div className="about-name">Renovue {channel !== 'production' && <span className={`channel-badge ${channel}`}>{channel === 'test' ? 'TEST' : 'DEV'}</span>}</div>
          <div className="about-row">Version <b>{version}</b> · {CHANNEL_LABEL[channel]}</div>
          <div className="about-row">{describeUpdates(updates)}</div>
          {channel === 'test' && <p className="hint">This is the Test app. It gets every test build and keeps its own data, separate from Renovue.</p>}
        </div>
      </div>
    </Dialog>
  );
}
