import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, ClipboardList, Gauge, PlayCircle, Shield, WifiOff } from 'lucide-react';
import { APP_CONFIG } from './lib/config';
import { generatePseudoRiderId } from './lib/privacy';
import { generateDemoRideSet } from './lib/simulator';
import {
  loadRides,
  loadSettings,
  saveRides,
  saveSettings,
  updateNudgeFeedback,
  wipeAllLocalData,
} from './lib/storage';
import type { NudgeFeedback, PrivacySettings, RideRecord } from './lib/types';
import { Badge, Toast } from './components/ui';
import { RideView } from './views/RideView';
import { SummaryView } from './views/SummaryView';
import { CoachView } from './views/CoachView';
import { ReplayView } from './views/ReplayView';
import { PrivacyView } from './views/PrivacyView';

type TabId = 'ride' | 'summary' | 'coach' | 'replay' | 'privacy';

const TABS: ReadonlyArray<{ id: TabId; label: string; icon: typeof Gauge }> = [
  { id: 'ride', label: 'Ride', icon: Gauge },
  { id: 'summary', label: 'Summary', icon: ClipboardList },
  { id: 'coach', label: 'Coach', icon: BarChart3 },
  { id: 'replay', label: 'Replay', icon: PlayCircle },
  { id: 'privacy', label: 'Privacy', icon: Shield },
];

export function App() {
  const [settings, setSettings] = useState<PrivacySettings>(() => loadSettings());
  const [rides, setRides] = useState<RideRecord[]>(() => {
    const existing = loadRides();
    if (existing.length > 0) return existing;
    const seeded = generateDemoRideSet(loadSettings().riderPseudoId);
    saveRides(seeded);
    return seeded;
  });
  const [activeTab, setActiveTab] = useState<TabId>('ride');
  const [selectedRideId, setSelectedRideId] = useState<string | null>(() => rides[0]?.id ?? null);
  const [hudActive, setHudActive] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMsg(message);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = window.setTimeout(() => setToastMsg(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toastMsg]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', settings.theme === 'dark' ? '#070B14' : '#F1F5F9');
    }
  }, [settings.theme]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const simulatedCount = useMemo(() => rides.filter((r) => r.is_simulated).length, [rides]);

  const handleRideCompleted = useCallback(
    (ride: RideRecord) => {
      setRides((prev) => {
        const next = [ride, ...prev];
        saveRides(next);
        return next;
      });
      setSelectedRideId(ride.id);
      setActiveTab('summary');
      showToast(
        ride.distanceKm < APP_CONFIG.scoring.minDistanceKm
          ? 'Ride saved (under 1 km — score withheld)'
          : 'Ride saved — viewing summary',
      );
    },
    [showToast],
  );

  const handleRateNudge = useCallback(
    (rideId: string, nudgeId: string, feedback: NudgeFeedback) => {
      setRides((prev) => updateNudgeFeedback(prev, rideId, nudgeId, feedback));
    },
    [],
  );

  const handleUpdateSettings = useCallback((patch: Partial<PrivacySettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const handleRotatePseudoId = useCallback(() => {
    handleUpdateSettings({
      riderPseudoId: generatePseudoRiderId(),
      riderIdRotatedAt: Date.now(),
    });
    showToast('Generated new pseudonymous rider ID');
  }, [handleUpdateSettings, showToast]);

  const handleLoadDemoRides = useCallback(() => {
    const seeded = generateDemoRideSet(settings.riderPseudoId);
    setRides(seeded);
    saveRides(seeded);
    setSelectedRideId(seeded[0]?.id ?? null);
    showToast('Loaded 5 SIMULATED demo rides');
  }, [settings.riderPseudoId, showToast]);

  const handleDeleteAllData = useCallback(() => {
    const { removedRides, settings: fresh } = wipeAllLocalData();
    setRides([]);
    setSelectedRideId(null);
    setSettings(fresh);
    showToast(`Deleted ${removedRides} local ride${removedRides === 1 ? '' : 's'} & rotated keys`);
  }, [showToast]);

  return (
    <div className={`app-shell ${hudActive ? 'app-shell--hud' : ''}`}>
      {!hudActive && (
        <header className="top-bar">
          <div className="brand-group">
            <span className="brand-dot" aria-hidden="true" />
            <div style={{ minWidth: 0 }}>
              <div className="brand-title">{APP_CONFIG.appName}</div>
              <div className="brand-zone">
                {APP_CONFIG.pilotZone.city}, {APP_CONFIG.pilotZone.area}
              </div>
            </div>
          </div>

          <div className="top-bar-badges">
            {!isOnline && (
              <Badge tone="caution" icon={<WifiOff size={12} aria-hidden="true" />}>
                Offline
              </Badge>
            )}
            {simulatedCount > 0 && activeTab !== 'privacy' && (
              <Badge tone="simulated">SIMULATED</Badge>
            )}
          </div>
        </header>
      )}

      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        {activeTab === 'ride' && (
          <RideView
            riderPseudoId={settings.riderPseudoId}
            isOnline={isOnline}
            onHudActiveChange={setHudActive}
            onRideCompleted={handleRideCompleted}
          />
        )}
        {activeTab === 'summary' && (
          <SummaryView
            rides={rides}
            selectedRideId={selectedRideId}
            onSelectRide={setSelectedRideId}
            onRateNudge={handleRateNudge}
            onGoToRide={() => setActiveTab('ride')}
          />
        )}
        {activeTab === 'coach' && (
          <CoachView rides={rides} onGoToPrivacy={() => setActiveTab('privacy')} />
        )}
        {activeTab === 'replay' && (
          <ReplayView rides={rides} onGoToRide={() => setActiveTab('ride')} />
        )}
        {activeTab === 'privacy' && (
          <PrivacyView
            settings={settings}
            rideCount={rides.length}
            simulatedCount={simulatedCount}
            isOnline={isOnline}
            onUpdateSettings={handleUpdateSettings}
            onRotatePseudoId={handleRotatePseudoId}
            onLoadDemoRides={handleLoadDemoRides}
            onDeleteAllData={handleDeleteAllData}
          />
        )}
      </main>

      {!hudActive && (
        <nav className="bottom-nav" aria-label="Primary navigation">
          {TABS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                className={`nav-tab ${active ? 'nav-tab--active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveTab(id)}
              >
                <Icon size={20} strokeWidth={active ? 2.4 : 2} aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {toastMsg && !hudActive && <Toast message={toastMsg} />}
    </div>
  );
}
export default App;
