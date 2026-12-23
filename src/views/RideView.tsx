import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CircleDot,
  CloudRain,
  Disc,
  Lightbulb,
  Moon,
  Play,
  Shield,
  ShieldCheck,
  Smartphone,
  Square,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { APP_CONFIG } from '../lib/config';
import { evaluateSample } from '../lib/detector';
import { formatDuration, suggestNightMode } from '../lib/format';
import {
  checkHotspotProximity,
  fetchHotspotSnapshot,
  speakCalmCue,
  type HotspotCell,
} from '../lib/hotspots';
import { haversineMeters, totalPathMeters, trimGeofenceEndpoints } from '../lib/privacy';
import { getContextLabel, resolveContextMode, roundTo } from '../lib/scoring';
import type { EventType, NudgeRecord, RideEvent, RideRecord, TelemetrySample } from '../lib/types';
import { Badge, BigButton, Card, StatusRing, Toast, Toggle } from '../components/ui';

interface RideViewProps {
  riderPseudoId: string;
  isOnline: boolean;
  onHudActiveChange: (active: boolean) => void;
  onRideCompleted: (ride: RideRecord) => void;
}

const CHECKLIST_ITEMS = [
  { key: 'helmet', label: 'Helmet strapped', icon: Shield },
  { key: 'lights', label: 'Headlight & tail light', icon: Lightbulb },
  { key: 'brakes', label: 'Brakes feel firm', icon: Disc },
  { key: 'tyres', label: 'Tyre air looks good', icon: CircleDot },
  { key: 'mount', label: 'Phone in holder', icon: Smartphone },
] as const;

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

export function RideView({
  riderPseudoId,
  isOnline,
  onHudActiveChange,
  onRideCompleted,
}: RideViewProps) {
  const autoNight = suggestNightMode(
    new Date(),
    APP_CONFIG.hud.nightStartHour,
    APP_CONFIG.hud.nightEndHour,
  );

  const [isNight, setIsNight] = useState(autoNight);
  const [isRain, setIsRain] = useState(false);
  const [useSimulated, setUseSimulated] = useState(true);
  const [checklist, setChecklist] = useState<Record<string, boolean>>({
    helmet: false,
    lights: false,
    brakes: false,
    tyres: false,
    mount: false,
  });

  // Active HUD state
  const [riding, setRiding] = useState(false);
  const [speedKmh, setSpeedKmh] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [streakSec, setStreakSec] = useState(0);
  const [hudStatus, setHudStatus] = useState<'smooth' | 'caution'>('smooth');
  const [activeNudge, setActiveNudge] = useState<string | null>(null);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [holdPct, setHoldPct] = useState(0);
  const [pendingStop, setPendingStop] = useState<RideRecord | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [hotspotCells, setHotspotCells] = useState<HotspotCell[]>([]);

  const startedAtRef = useRef<number>(0);
  const samplesRef = useRef<TelemetrySample[]>([]);
  const eventsRef = useRef<RideEvent[]>([]);
  const nudgesRef = useRef<NudgeRecord[]>([]);
  const lastTriggeredRef = useRef<Partial<Record<EventType, number>>>({});
  const lastHotspotCueRef = useRef<Record<string, number>>({});
  const lastSamplePosRef = useRef<{ lat: number; lng: number }>({
    lat: APP_CONFIG.pilotZone.center.lat,
    lng: APP_CONFIG.pilotZone.center.lng,
  });
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const cautionTimerRef = useRef<number | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const lastSpeedRef = useRef<number>(0);

  const mode = resolveContextMode(isNight, isRain);
  const checkedCount = Object.values(checklist).filter(Boolean).length;

  useEffect(() => {
    onHudActiveChange(riding);
    return () => onHudActiveChange(false);
  }, [riding, onHudActiveChange]);

  useEffect(() => {
    let active = true;
    fetchHotspotSnapshot(true)
      .then(({ snapshot }) => {
        if (active) setHotspotCells(snapshot.hotspots.cells);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const releaseWakeLock = useCallback(() => {
    if (wakeLockRef.current) {
      wakeLockRef.current.release().catch(() => undefined);
      wakeLockRef.current = null;
    }
    setWakeLockActive(false);
  }, []);

  const requestWakeLock = useCallback(async () => {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
      };
      if (nav.wakeLock && typeof nav.wakeLock.request === 'function') {
        const sentinel = await nav.wakeLock.request('screen');
        wakeLockRef.current = sentinel;
        setWakeLockActive(true);
      }
    } catch {
      setWakeLockActive(false);
    }
  }, []);

  const clearTimers = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    if (cautionTimerRef.current !== null) {
      window.clearTimeout(cautionTimerRef.current);
      cautionTimerRef.current = null;
    }
    if (watchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const ingestSample = useCallback(
    (sample: TelemetrySample) => {
      samplesRef.current.push(sample);
      setSpeedKmh(sample.speedKmh);

      const mountMode = useSimulated ? 'simulated' : checklist.mount ? 'mount' : 'pocket';
      const evt = evaluateSample(
        sample,
        mode,
        mountMode,
        lastTriggeredRef.current,
        `ride_${startedAtRef.current}`,
      );

      if (evt) {
        lastTriggeredRef.current[evt.type] = sample.offsetSec;
        eventsRef.current.push(evt);
        const nudge: NudgeRecord = {
          id: `nudge_${evt.id}`,
          eventId: evt.id,
          type: evt.type,
          timestamp: evt.timestamp,
          text: evt.message,
          feedback: null,
          is_simulated: sample.is_simulated,
        };
        nudgesRef.current.push(nudge);
        setHudStatus('caution');
        setActiveNudge(evt.message);
        setStreakSec(0);

        if (cautionTimerRef.current !== null) window.clearTimeout(cautionTimerRef.current);
        cautionTimerRef.current = window.setTimeout(() => {
          setHudStatus('smooth');
          setActiveNudge(null);
        }, 4200);
      } else if (hotspotCells.length > 0) {
        const cue = checkHotspotProximity(
          sample.lat,
          sample.lng,
          hotspotCells,
          lastHotspotCueRef.current,
          sample.timestamp,
          { radiusMeters: 280, cooldownMs: 60_000 },
        );
        if (cue) {
          lastHotspotCueRef.current[cue.cellId] = sample.timestamp;
          setHudStatus('caution');
          setActiveNudge(cue.cueText);
          speakCalmCue(cue.cueText);
          if (cautionTimerRef.current !== null) window.clearTimeout(cautionTimerRef.current);
          cautionTimerRef.current = window.setTimeout(() => {
            setHudStatus('smooth');
            setActiveNudge(null);
          }, 4200);
        }
      }
    },
    [checklist.mount, hotspotCells, mode, useSimulated],
  );

  const startRide = () => {
    setGpsError(null);
    setPendingStop(null);
    setHoldPct(0);
    startedAtRef.current = Date.now();
    samplesRef.current = [];
    eventsRef.current = [];
    nudgesRef.current = [];
    lastTriggeredRef.current = {};
    lastSpeedRef.current = 0;
    lastSamplePosRef.current = {
      lat: APP_CONFIG.pilotZone.center.lat - 0.006,
      lng: APP_CONFIG.pilotZone.center.lng - 0.006,
    };
    setElapsedSec(0);
    setStreakSec(0);
    setSpeedKmh(useSimulated ? 20 : 0);
    setHudStatus('smooth');
    setActiveNudge(null);
    setRiding(true);
    void requestWakeLock();
  };

  useEffect(() => {
    if (!riding || pendingStop) return;

    const tick = window.setInterval(() => {
      const offsetSec = Math.max(0, Math.floor((Date.now() - startedAtRef.current) / 1000));
      setElapsedSec(offsetSec);
      setStreakSec((prev) => (hudStatus === 'smooth' ? prev + 1 : 0));

      if (useSimulated) {
        const wave = Math.sin(offsetSec * 0.22) * 10;
        const speed = Math.max(12, Math.min(62, 32 + wave + (offsetSec % 17 === 0 ? 18 : 0)));
        const meters = (speed / 3.6) * 1.0;
        const nextLat = lastSamplePosRef.current.lat + meters / 111320;
        const nextLng =
          lastSamplePosRef.current.lng +
          (meters * 0.55) / (111320 * Math.cos((lastSamplePosRef.current.lat * Math.PI) / 180));
        lastSamplePosRef.current = { lat: nextLat, lng: nextLng };

        const isBrakeBeat = offsetSec > 4 && offsetSec % 14 === 0;
        const isTurnBeat = offsetSec > 8 && offsetSec % 23 === 0;
        const accelFwd = isBrakeBeat ? -3.7 : (speed - lastSpeedRef.current) / 3.6;
        lastSpeedRef.current = speed;

        ingestSample({
          offsetSec,
          timestamp: Date.now(),
          lat: Number(nextLat.toFixed(6)),
          lng: Number(nextLng.toFixed(6)),
          speedKmh: Number(speed.toFixed(1)),
          accelForwardMs2: Number(accelFwd.toFixed(2)),
          accelLateralMs2: isTurnBeat ? 3.45 : 0.4,
          accelVerticalMs2: 1.1,
          headingDeltaDeg: isTurnBeat ? 22 : 2,
          is_simulated: true,
        });
      }
    }, 1000);

    if (!useSimulated && 'geolocation' in navigator) {
      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          const offsetSec = Math.max(0, Math.floor((Date.now() - startedAtRef.current) / 1000));
          const rawSpeedMs = pos.coords.speed ?? null;
          const distM = haversineMeters(
            lastSamplePosRef.current.lat,
            lastSamplePosRef.current.lng,
            pos.coords.latitude,
            pos.coords.longitude,
          );
          const speed = rawSpeedMs !== null && rawSpeedMs >= 0 ? rawSpeedMs * 3.6 : Math.min(80, distM * 1.8);
          const accelFwd = (speed - lastSpeedRef.current) / 3.6;
          lastSpeedRef.current = speed;
          lastSamplePosRef.current = { lat: pos.coords.latitude, lng: pos.coords.longitude };

          ingestSample({
            offsetSec,
            timestamp: pos.timestamp,
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
            speedKmh: Number(speed.toFixed(1)),
            accelForwardMs2: Number(accelFwd.toFixed(2)),
            accelLateralMs2: 0,
            accelVerticalMs2: 0,
            headingDeltaDeg: 0,
            is_simulated: false,
          });
        },
        (err) => {
          setGpsError(err.message || 'Location access is off. Turn on Demo Mode to preview.');
        },
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 },
      );
    }

    return () => {
      window.clearInterval(tick);
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [riding, pendingStop, useSimulated, hudStatus, ingestSample]);

  useEffect(() => () => {
    clearTimers();
    releaseWakeLock();
  }, [clearTimers, releaseWakeLock]);

  const buildRideRecord = (): RideRecord => {
    const endedAt = Date.now();
    const durationSec = Math.max(1, Math.round((endedAt - startedAtRef.current) / 1000));
    const samples = [...samplesRef.current];
    const rawMeters = totalPathMeters(samples);
    const { trimmed, summary } = trimGeofenceEndpoints(
      samples,
      APP_CONFIG.privacy.geofenceTrimMeters,
    );
    const trimmedMeters = totalPathMeters(trimmed);
    const maxSpeedKmh = roundTo(
      samples.reduce((m, s) => Math.max(m, s.speedKmh), 0),
      1,
    );
    const avgSpeedKmh = roundTo(
      samples.reduce((s, x) => s + x.speedKmh, 0) / Math.max(1, samples.length),
      1,
    );

    return {
      id: `ride_${startedAtRef.current}`,
      riderPseudoId,
      startedAt: startedAtRef.current,
      endedAt,
      durationSec,
      distanceKm: roundTo(rawMeters / 1000, 2),
      trimmedDistanceKm: roundTo(trimmedMeters / 1000, 2),
      maxSpeedKmh,
      avgSpeedKmh,
      mode,
      isNight,
      isRain,
      mountMode: useSimulated ? 'simulated' : checklist.mount ? 'mount' : 'pocket',
      events: [...eventsRef.current],
      nudges: [...nudgesRef.current],
      samples,
      trimSummary: summary,
      checklistCompleted: checkedCount === CHECKLIST_ITEMS.length,
      checklistItems: { ...checklist },
      is_simulated: useSimulated,
    };
  };

  const commitStop = (record: RideRecord) => {
    clearTimers();
    releaseWakeLock();
    setPendingStop(null);
    setRiding(false);
    setHoldPct(0);
    onRideCompleted(record);
  };

  const triggerStopWithUndo = () => {
    if (pendingStop) return;
    const record = buildRideRecord();
    setPendingStop(record);
    undoTimerRef.current = window.setTimeout(() => {
      commitStop(record);
    }, APP_CONFIG.hud.undoWindowMs);
  };

  const undoStop = () => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setPendingStop(null);
    setHoldPct(0);
  };

  const beginHoldStop = () => {
    if (holdTimerRef.current !== null) return;
    const start = Date.now();
    holdTimerRef.current = window.setInterval(() => {
      const pct = Math.min(100, Math.round(((Date.now() - start) / APP_CONFIG.hud.stopHoldMs) * 100));
      setHoldPct(pct);
      if (pct >= 100) {
        if (holdTimerRef.current !== null) {
          window.clearInterval(holdTimerRef.current);
          holdTimerRef.current = null;
        }
        triggerStopWithUndo();
      }
    }, 45);
  };

  const cancelHoldStop = () => {
    if (holdTimerRef.current !== null) {
      window.clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setHoldPct(0);
  };

  // Uncluttered, zero-scroll Ride Mode HUD
  if (riding) {
    return (
      <div className="page-content page-content--hud" aria-label="Ride Mode HUD">
        <div className="row-between">
          <div className="row-wrap">
            <Badge
              tone={isNight || isRain ? 'accent' : 'neutral'}
              icon={isRain ? <CloudRain size={13} /> : isNight ? <Moon size={13} /> : <Sun size={13} />}
            >
              {getContextLabel(mode)}
            </Badge>
            {useSimulated && (
              <Badge tone="simulated" title="Simulated demo data">
                DEMO DATA
              </Badge>
            )}
          </div>

          <div className="row" title={isOnline ? 'Online' : 'Working offline'}>
            <span
              style={{
                width: 9,
                height: 9,
                borderRadius: '50%',
                background: isOnline ? 'var(--smooth)' : 'var(--caution)',
                boxShadow: isOnline ? '0 0 8px var(--smooth)' : '0 0 8px var(--caution)',
              }}
            />
            {isOnline ? <Wifi size={15} className="muted" /> : <WifiOff size={15} color="var(--caution)" />}
          </div>
        </div>

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 20 }}>
          <StatusRing
            speedKmh={speedKmh}
            status={hudStatus}
            statusText={hudStatus === 'caution' ? 'Slow Down Slightly' : 'Smooth Ride'}
          />

          <div className="row" style={{ justifyContent: 'center', gap: 20 }}>
            <div style={{ textAlign: 'center' }}>
              <div className="small muted">Smooth streak</div>
              <div className="tabular" style={{ fontSize: '1.4rem', fontWeight: 750 }}>
                {formatDuration(streakSec)}
              </div>
            </div>
            <div style={{ width: 1, height: 34, background: 'var(--border)' }} />
            <div style={{ textAlign: 'center' }}>
              <div className="small muted">Time riding</div>
              <div className="tabular" style={{ fontSize: '1.4rem', fontWeight: 750 }}>
                {formatDuration(elapsedSec)}
              </div>
            </div>
          </div>

          <div style={{ minHeight: 54, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {activeNudge ? (
              <div className="hud-nudge-banner" role="alert">
                <AlertTriangle size={18} color="var(--caution)" aria-hidden="true" />
                <span>{activeNudge}</span>
              </div>
            ) : gpsError ? (
              <div className="hud-nudge-banner" role="alert">
                <AlertTriangle size={18} color="var(--caution)" aria-hidden="true" />
                <span>{gpsError}</span>
              </div>
            ) : (
              <div className="small muted" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Smartphone size={14} aria-hidden="true" />
                <span>{wakeLockActive ? 'Screen stays on while riding' : 'Keep phone mounted and visible'}</span>
              </div>
            )}
          </div>
        </div>

        <div>
          <BigButton
            variant="danger"
            size="lg"
            icon={<Square size={18} fill="currentColor" aria-hidden="true" />}
            onClick={triggerStopWithUndo}
            onPointerDown={beginHoldStop}
            onPointerUp={cancelHoldStop}
            onPointerLeave={cancelHoldStop}
            onPointerCancel={cancelHoldStop}
            disabled={Boolean(pendingStop)}
          >
            <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%' }}>
              <span>{pendingStop ? 'Ending ride…' : 'End Ride'}</span>
              {holdPct > 0 && (
                <span className="hold-progress-track">
                  <span className="hold-progress-bar" style={{ width: `${holdPct}%` }} />
                </span>
              )}
            </span>
          </BigButton>
          <div className="small muted" style={{ textAlign: 'center', marginTop: 6 }}>
            Tap to end (4 sec to undo) or press and hold
          </div>
        </div>

        {pendingStop && (
          <Toast
            hud
            message="Ride paused — saving your trip in 4 sec"
            actionLabel="Keep Riding"
            onAction={undoStop}
          />
        )}
      </div>
    );
  }

  // Friendly Pre-Ride Check Screen
  return (
    <div className="page-content">
      <Card
        title="Ready to ride?"
        subtitle="Quick 15-second check before you start."
        headerRight={
          <Badge
            tone={isNight || isRain ? 'accent' : 'neutral'}
            icon={isRain ? <CloudRain size={13} /> : isNight ? <Moon size={13} /> : <Sun size={13} />}
          >
            {getContextLabel(mode)}
          </Badge>
        }
      >
        <div className="stack-sm">
          {CHECKLIST_ITEMS.map((item) => {
            const done = checklist[item.key];
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                className={`checklist-item ${done ? 'checklist-item--done' : ''}`}
                aria-pressed={done}
                onClick={() => setChecklist((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
              >
                <Icon size={18} color={done ? 'var(--accent)' : 'var(--text-muted)'} aria-hidden="true" />
                <span style={{ fontWeight: 600, flex: 1 }}>{item.label}</span>
                <span className="checklist-box" aria-hidden="true">
                  {done && <Check size={15} strokeWidth={3} />}
                </span>
              </button>
            );
          })}
        </div>

        <div className="row-between small muted" style={{ marginTop: 12 }}>
          <span className="tabular">
            {checkedCount} of {CHECKLIST_ITEMS.length} done
          </span>
          <span className="row" style={{ gap: 5 }}>
            <ShieldCheck size={14} color="var(--accent)" />
            Home &amp; office hidden
          </span>
        </div>
      </Card>

      <Card title="Road conditions" subtitle="Alerts gently adjust for night or wet roads.">
        <div className="stack-sm">
          <Toggle
            id="mode-night"
            label="Night ride"
            description="Dark glare-free screen for evening & night."
            checked={isNight}
            onChange={setIsNight}
          />
          <Toggle
            id="mode-rain"
            label="Rain / wet roads"
            description="Earlier reminders when roads are slippery."
            checked={isRain}
            onChange={setIsRain}
          />
          <Toggle
            id="mode-sim"
            label="Demo Mode (Simulated)"
            description="Practice with pretend road speeds — no GPS needed."
            checked={useSimulated}
            onChange={setUseSimulated}
          />
        </div>
      </Card>

      <div className="stack-sm" style={{ gap: 4 }}>
        <BigButton
          variant="primary"
          size="lg"
          icon={<Play size={19} fill="currentColor" />}
          onClick={startRide}
        >
          Start Ride
        </BigButton>
        {checkedCount < CHECKLIST_ITEMS.length && (
          <button type="button" className="skip-link-btn" onClick={startRide}>
            Skip checklist
          </button>
        )}
        <div className="small muted" style={{ textAlign: 'center' }}>
          Stays on your phone. No name, phone number, or home location saved.
        </div>
      </div>
    </div>
  );
}
