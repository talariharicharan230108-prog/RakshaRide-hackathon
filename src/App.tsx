import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, ClipboardList, Gauge, Map, PlayCircle, Shield, WifiOff } from 'lucide-react';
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
import { DashboardView } from './views/DashboardView';

type TabId = 'ride' | 'summary' | 'coach' | 'replay' | 'privacy';

const TABS: ReadonlyArray<{ id: TabId; label: string; icon: typeof Gauge }> = [
  { id: 'ride', label: 'Ride', icon: Gauge },
  { id: 'summary', label: 'Trips', icon: ClipboardList },
  { id: 'coach', label: 'Tips', icon: BarChart3 },
  { id: 'replay', label: 'Replay', icon: PlayCircle },
  { id: 'privacy', label: 'Safety', icon: Shield },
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
  const [showDashboard, setShowDashboard] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.location.search.includes('view=dashboard') ||
      window.location.hash === '#dashboard'
    );
  });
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
          ? 'Trip saved — ride at least 1 km next time to see your score'
          : 'Trip saved — here is your summary',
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
    showToast('Your anonymous rider code has been changed');
  }, [handleUpdateSettings, showToast]);

  const handleLoadDemoRides = useCallback(() => {
    const seeded = generateDemoRideSet(settings.riderPseudoId);
    setRides(seeded);
    saveRides(seeded);
    setSelectedRideId(seeded[0]?.id ?? null);
    showToast('Loaded 5 demo trips (simulated)');
  }, [settings.riderPseudoId, showToast]);

  const handleDeleteAllData = useCallback(async () => {
    const prevId = settings.riderPseudoId;
    const prevToken = settings.deletionTokenLocal;
    let remoteMsg = '';
    if (settings.optInSync) {
      try {
        const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';
        const res = await fetch(`${apiBase}/api/v1/data`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rider_pseudo_id: prevId, deletion_token: prevToken }),
          signal: AbortSignal.timeout(2500),
        });
        if (res.ok) remoteMsg = ' and from server';
      } catch {
        remoteMsg = ' (offline — cleared on phone)';
      }
    }
    const { removedRides, settings: fresh } = wipeAllLocalData();
    setRides([]);
    setSelectedRideId(null);
    setSettings(fresh);
    showToast(`Erased ${removedRides} trip${removedRides === 1 ? '' : 's'}${remoteMsg}`);
  }, [settings.deletionTokenLocal, settings.optInSync, settings.riderPseudoId, showToast]);

  if (showDashboard) {
    return (
      <DashboardView
        onBackToCockpit={() => {
          setShowDashboard(false);
          window.history.replaceState(null, '', window.location.pathname);
        }}
      />
    );
  }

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
              <Badge tone="simulated" title="Simulated demo data">
                DEMO DATA
              </Badge>
            )}
            <button
              type="button"
              className="fleet-link-btn"
              onClick={() => {
                setShowDashboard(true);
                window.history.replaceState(null, '', `${window.location.pathname}?view=dashboard`);
              }}
              aria-label="Open City Safety Map"
            >
              <Map size={12} aria-hidden="true" />
              <span>City Map</span>
            </button>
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
