import { useState } from 'react';
import { ChevronDown, ChevronUp, Database, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { APP_CONFIG } from '../lib/config';
import { shortDisplayFingerprint } from '../lib/privacy';
import type { PrivacySettings } from '../lib/types';
import { Badge, BigButton, Card, ConfirmModal, Toggle } from '../components/ui';

interface PrivacyViewProps {
  settings: PrivacySettings;
  rideCount: number;
  simulatedCount: number;
  isOnline: boolean;
  onUpdateSettings: (patch: Partial<PrivacySettings>) => void;
  onRotatePseudoId: () => void;
  onLoadDemoRides: () => void;
  onDeleteAllData: () => void;
}

export function PrivacyView({
  settings,
  rideCount,
  simulatedCount,
  isOnline,
  onUpdateSettings,
  onRotatePseudoId,
  onLoadDemoRides,
  onDeleteAllData,
}: PrivacyViewProps) {
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [showTech, setShowTech] = useState(false);

  return (
    <div className="page-content">
      <Card
        title="How we protect you"
        subtitle={`Pilot area: ${APP_CONFIG.pilotZone.city}, ${APP_CONFIG.pilotZone.area}`}
        headerRight={
          <Badge tone="smooth" icon={<ShieldCheck size={13} />}>
            On your phone
          </Badge>
        }
      >
        <div className="stack-md">
          <div className="privacy-callout">
            <ShieldCheck size={18} color="var(--accent)" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.94rem' }}>Home &amp; office hidden</div>
              <div className="small muted">
                First and last 300 m of every trip are removed so your exact start/end is never
                saved.
              </div>
            </div>
          </div>

          <div className="privacy-callout">
            <ShieldCheck size={18} color="var(--accent)" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.94rem' }}>Private group view</div>
              <div className="small muted">
                Hidden until at least 5 trips by 3 different riders — so nobody can be tracked.
              </div>
            </div>
          </div>

          <div className="row-between small">
            <span className="muted">Name, phone, email</span>
            <strong>Never asked</strong>
          </div>
          <div className="row-between small">
            <span className="muted">Internet status</span>
            <Badge tone={isOnline ? 'smooth' : 'caution'}>
              {isOnline ? 'Online' : 'Offline — still works'}
            </Badge>
          </div>
        </div>
      </Card>

      <Card title="Sharing & display" subtitle="You stay in control. Sharing is OFF by default.">
        <div className="stack-sm">
          <Toggle
            id="opt-in-sync"
            label="Share anonymous road alerts"
            description="Helps warn other riders about bad junctions. No name, phone, or home location."
            checked={settings.optInSync}
            onChange={(checked) => onUpdateSettings({ optInSync: checked })}
          />
          <Toggle
            id="theme-toggle"
            label="Light screen mode"
            description="Keep off for dark night-riding screen (easier on eyes)."
            checked={settings.theme === 'light'}
            onChange={(isLight) => onUpdateSettings({ theme: isLight ? 'light' : 'dark' })}
          />
        </div>
      </Card>

      <Card
        title="Anonymous Rider Code"
        subtitle="A random code on your phone instead of your name. Change it anytime."
      >
        <div className="stack-sm">
          <div
            style={{
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              padding: 12,
            }}
          >
            <div className="small muted">Your current code</div>
            <div className="mono" style={{ wordBreak: 'break-all', marginTop: 3 }}>
              {settings.riderPseudoId}
            </div>
          </div>

          <BigButton
            variant="secondary"
            size="md"
            icon={<RefreshCw size={17} />}
            onClick={onRotatePseudoId}
          >
            Get a New Code
          </BigButton>

          <button
            type="button"
            className="rr-btn rr-btn--ghost rr-btn--block"
            style={{ minHeight: 38, justifyContent: 'space-between', padding: '0 10px' }}
            aria-expanded={showTech}
            onClick={() => setShowTech((v) => !v)}
          >
            <span className="small">Privacy details</span>
            {showTech ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
          {showTech && (
            <div className="small muted stack-sm" style={{ padding: '0 4px' }}>
              <div>
                Erase key (proves only you can delete your data):{' '}
                <span className="mono">{shortDisplayFingerprint(settings.deletionTokenLocal)}</span>
              </div>
              <div>
                Technical terms: 300 m geofence trimming on-device and k-anonymity (5 events / 3
                riders) on the server.
              </div>
            </div>
          )}
        </div>
      </Card>

      <Card
        title="Your saved trips"
        subtitle={`${rideCount} saved trip${rideCount === 1 ? '' : 's'}${simulatedCount > 0 ? ` (${simulatedCount} demo / simulated)` : ''}.`}
      >
        <div className="stack-sm">
          <BigButton
            variant="secondary"
            size="md"
            icon={<Database size={17} />}
            onClick={onLoadDemoRides}
          >
            Load 5 Demo Trips (Simulated)
          </BigButton>
          <BigButton
            variant="danger"
            size="md"
            icon={<Trash2 size={17} />}
            onClick={() => setConfirmDeleteOpen(true)}
          >
            Erase All My Data
          </BigButton>
        </div>
      </Card>

      <ConfirmModal
        open={confirmDeleteOpen}
        title="Erase all your saved data?"
        description="This removes all trips, alerts, and gives you a fresh anonymous rider code. You cannot undo this."
        confirmLabel="Erase Everything"
        cancelLabel="Keep Data"
        danger
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => {
          setConfirmDeleteOpen(false);
          onDeleteAllData();
        }}
      />
    </div>
  );
}
