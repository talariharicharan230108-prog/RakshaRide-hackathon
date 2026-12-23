import { useState } from 'react';
import { Database, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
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

  return (
    <div className="page-content">
      <Card
        title="Privacy by Design"
        subtitle={`Pilot zone: ${APP_CONFIG.pilotZone.city}, ${APP_CONFIG.pilotZone.area}`}
        headerRight={
          <Badge tone="smooth" icon={<ShieldCheck size={13} />}>
            Local-first
          </Badge>
        }
      >
        <div className="stack-sm small">
          <div className="row-between">
            <span className="muted">Start/end geofence trim</span>
            <strong className="tabular">{APP_CONFIG.privacy.geofenceTrimMeters} m enforced</strong>
          </div>
          <div className="row-between">
            <span className="muted">k-anonymity gate</span>
            <strong className="tabular">
              ≥{APP_CONFIG.privacy.kAnonymityMinEvents} events & ≥{APP_CONFIG.privacy.kAnonymityMinRiders} riders
            </strong>
          </div>
          <div className="row-between">
            <span className="muted">Names / phone / raw GPS</span>
            <strong>Never collected</strong>
          </div>
          <div className="row-between">
            <span className="muted">Network state</span>
            <Badge tone={isOnline ? 'smooth' : 'caution'}>{isOnline ? 'Online' : 'Offline'}</Badge>
          </div>
        </div>
      </Card>

      <Card title="Consent & Preferences" subtitle="Sync is strictly opt-in and OFF by default.">
        <div className="stack-sm">
          <Toggle
            id="opt-in-sync"
            label="Opt-in anonymous sync"
            description="Default OFF. When ON, sends 300 m-trimmed summaries & events to the hardened FastAPI backend; Delete My Data sends your local deletion token."
            checked={settings.optInSync}
            onChange={(checked) => onUpdateSettings({ optInSync: checked })}
          />
          <Toggle
            id="theme-toggle"
            label="Light theme"
            description="Switch off for dark night-riding cockpit (recommended)."
            checked={settings.theme === 'light'}
            onChange={(isLight) => onUpdateSettings({ theme: isLight ? 'light' : 'dark' })}
          />
        </div>
      </Card>

      <Card title="Pseudonymous Identity" subtitle="Stored locally only. Rotatable anytime.">
        <div className="stack-sm">
          <div
            style={{
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-sm)',
              padding: 12,
            }}
          >
            <div className="small muted">Rotating rider ID</div>
            <div className="mono" style={{ wordBreak: 'break-all', marginTop: 2 }}>
              {settings.riderPseudoId}
            </div>
            <div className="small muted" style={{ marginTop: 8 }}>
              Deletion token fingerprint (local key)
            </div>
            <div className="mono" style={{ marginTop: 2 }}>
              {shortDisplayFingerprint(settings.deletionTokenLocal)}
            </div>
          </div>

          <BigButton
            variant="secondary"
            size="md"
            icon={<RefreshCw size={17} />}
            onClick={onRotatePseudoId}
          >
            Rotate Pseudonymous ID
          </BigButton>
        </div>
      </Card>

      <Card
        title="Demo & Local Storage"
        subtitle={`${rideCount} stored ride${rideCount === 1 ? '' : 's'} (${simulatedCount} SIMULATED).`}
      >
        <div className="stack-sm">
          <BigButton
            variant="secondary"
            size="md"
            icon={<Database size={17} />}
            onClick={onLoadDemoRides}
          >
            Load SIMULATED Demo Rides (5)
          </BigButton>
          <BigButton
            variant="danger"
            size="md"
            icon={<Trash2 size={17} />}
            onClick={() => setConfirmDeleteOpen(true)}
          >
            Delete My Data
          </BigButton>
        </div>
      </Card>

      <ConfirmModal
        open={confirmDeleteOpen}
        title="Delete all local ride data?"
        description="This immediately clears all rides, nudges, traces, and rotates your local pseudonymous rider ID and deletion token. This cannot be undone."
        confirmLabel="Delete All"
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
