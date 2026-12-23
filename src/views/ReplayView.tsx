import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, ShieldCheck, Volume2, VolumeX } from 'lucide-react';
import { EVENT_LABELS } from '../lib/config';
import { formatDuration, formatShortDate } from '../lib/format';
import {
  checkHotspotProximity,
  fetchHotspotSnapshot,
  speakCalmCue,
  type HotspotCell,
  type ProximityCue,
} from '../lib/hotspots';
import type { RideRecord } from '../lib/types';
import { Badge, BigButton, Card, EmptyState, StatTile, Toggle } from '../components/ui';

interface ReplayViewProps {
  rides: ReadonlyArray<RideRecord>;
  onGoToRide: () => void;
}

export function ReplayView({ rides, onGoToRide }: ReplayViewProps) {
  const replayable = rides.filter((r) => r.samples.length >= 2);
  const [selectedId, setSelectedId] = useState<string>(replayable[0]?.id ?? '');
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [cachedCells, setCachedCells] = useState<HotspotCell[]>([]);
  const [cacheSource, setCacheSource] = useState<string>('loading');
  const [activeCue, setActiveCue] = useState<ProximityCue | null>(null);
  const [speechSupported] = useState<boolean>(
    () => typeof window !== 'undefined' && 'speechSynthesis' in window,
  );
  const lastAlertByCellRef = useRef<Record<string, number>>({});

  const ride = replayable.find((r) => r.id === selectedId) ?? replayable[0];

  // Load cached k-anonymous hotspot cells once (works 100% offline via SW/localStorage fallback).
  useEffect(() => {
    let active = true;
    fetchHotspotSnapshot(true)
      .then(({ snapshot, source }) => {
        if (!active) return;
        setCachedCells(snapshot.hotspots.cells);
        setCacheSource(source);
      })
      .catch(() => {
        if (!active) return;
        setCacheSource('unavailable');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setIndex(0);
    setPlaying(false);
    setActiveCue(null);
    lastAlertByCellRef.current = {};
  }, [ride?.id]);

  useEffect(() => {
    if (!playing || !ride) return;
    const timer = window.setInterval(() => {
      setIndex((prev) => {
        if (prev >= ride.samples.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 350);
    return () => window.clearInterval(timer);
  }, [playing, ride]);

  const sample = ride ? ride.samples[Math.min(index, ride.samples.length - 1)] : null;
  const activeEvent = ride && sample
    ? ride.events.find((e) => Math.abs(e.offsetSec - sample.offsetSec) <= 2)
    : undefined;

  // Check offline hotspot proximity on every replay step
  useEffect(() => {
    if (!sample || cachedCells.length === 0) return;
    const cue = checkHotspotProximity(
      sample.lat,
      sample.lng,
      cachedCells,
      lastAlertByCellRef.current,
      sample.timestamp,
      { radiusMeters: 300, cooldownMs: 60_000 },
    );
    if (cue) {
      lastAlertByCellRef.current[cue.cellId] = sample.timestamp;
      setActiveCue(cue);
      if (voiceEnabled) {
        speakCalmCue(cue.cueText);
      }
    }
  }, [sample, cachedCells, voiceEnabled]);

  const firstHotspotIndex = useMemo(() => {
    if (!ride || cachedCells.length === 0) return -1;
    return ride.samples.findIndex((s) =>
      Boolean(checkHotspotProximity(s.lat, s.lng, cachedCells, {}, s.timestamp, { radiusMeters: 300 })),
    );
  }, [ride, cachedCells]);

  if (!ride || !sample) {
    return (
      <div className="page-content">
        <Card>
          <EmptyState
            icon={<Play size={24} />}
            title="No traces to replay"
            description="Record a ride or load SIMULATED demo rides from Privacy to scrub through raw telemetry and offline hotspot voice cues."
            actionLabel="Start a Ride"
            onAction={onGoToRide}
          />
        </Card>
      </div>
    );
  }

  const maxSpeed = Math.max(40, ...ride.samples.map((s) => s.speedKmh));
  const points = ride.samples
    .map((s, i) => {
      const x = (i / Math.max(1, ride.samples.length - 1)) * 340 + 10;
      const y = 96 - (s.speedKmh / maxSpeed) * 76;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const cursorX = (index / Math.max(1, ride.samples.length - 1)) * 340 + 10;

  const triggerCuePreview = () => {
    if (firstHotspotIndex >= 0) {
      lastAlertByCellRef.current = {};
      setIndex(firstHotspotIndex);
    } else if (cachedCells[0]) {
      const cue: ProximityCue = {
        cellId: cachedCells[0].cell_id,
        distanceMeters: 120,
        cueText: cachedCells[0].cue_text,
        eventCount: cachedCells[0].event_count,
        uniqueRiders: cachedCells[0].unique_riders,
        is_simulated: cachedCells[0].is_simulated,
      };
      setActiveCue(cue);
      if (voiceEnabled) speakCalmCue(cue.cueText);
    }
  };

  return (
    <div className="page-content">
      <div className="chip-scroll">
        {replayable.map((r) => (
          <button
            key={r.id}
            type="button"
            className={`chip-btn ${r.id === ride.id ? 'chip-btn--active' : ''}`}
            onClick={() => setSelectedId(r.id)}
          >
            {formatShortDate(r.startedAt)} {r.is_simulated ? '· SIM' : ''}
          </button>
        ))}
      </div>

      {/* Offline Hotspot Voice Cue Banner */}
      {activeCue && (
        <div
          className="hud-nudge-banner"
          role="alert"
          style={{
            background: 'var(--accent-soft)',
            borderColor: 'var(--accent-border)',
            flexDirection: 'column',
            alignItems: 'flex-start',
            gap: 4,
          }}
        >
          <div className="row" style={{ gap: 8 }}>
            <Volume2 size={17} color="var(--accent)" aria-hidden="true" />
            <span>{activeCue.cueText}</span>
            {activeCue.is_simulated && <Badge tone="simulated">SIM</Badge>}
          </div>
          <div className="small muted tabular" style={{ fontWeight: 400 }}>
            Offline cached cell {activeCue.cellId} · ~{activeCue.distanceMeters} m ·{' '}
            {activeCue.eventCount} events / {activeCue.uniqueRiders} riders
          </div>
        </div>
      )}

      <Card
        title="Trace Replay"
        subtitle="Inspect raw signals, 300 m trim & offline hotspot cues."
        headerRight={ride.is_simulated ? <Badge tone="simulated">SIMULATED</Badge> : undefined}
      >
        <svg
          viewBox="0 0 360 112"
          width="100%"
          role="img"
          aria-label="Speed profile trace"
          style={{ display: 'block', marginBottom: 8 }}
        >
          <polyline
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2.5"
            strokeLinejoin="round"
            points={points}
          />
          <line
            x1={cursorX}
            y1="8"
            x2={cursorX}
            y2="100"
            stroke="var(--text)"
            strokeWidth="1.5"
            strokeDasharray="4 3"
          />
          {ride.events.map((evt) => {
            const idx = ride.samples.findIndex((s) => s.offsetSec >= evt.offsetSec);
            if (idx < 0) return null;
            const ex = (idx / Math.max(1, ride.samples.length - 1)) * 340 + 10;
            const ey = 96 - (ride.samples[idx].speedKmh / maxSpeed) * 76;
            return (
              <circle
                key={evt.id}
                cx={ex}
                cy={ey}
                r="4.5"
                fill={evt.severity === 'risky' ? 'var(--risky)' : 'var(--caution)'}
              />
            );
          })}
        </svg>

        <input
          type="range"
          min={0}
          max={ride.samples.length - 1}
          value={index}
          onChange={(e) => {
            setPlaying(false);
            setIndex(Number(e.target.value));
          }}
          className="range-input"
          aria-label="Replay timeline scrubber"
        />

        <div className="row-between small muted tabular" style={{ marginBottom: 12 }}>
          <span>+{formatDuration(sample.offsetSec)}</span>
          <span>
            Sample {index + 1} / {ride.samples.length}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 10 }}>
          <BigButton
            variant="primary"
            size="md"
            icon={playing ? <Pause size={18} /> : <Play size={18} />}
            onClick={() => {
              if (index >= ride.samples.length - 1) {
                setIndex(0);
                lastAlertByCellRef.current = {};
              }
              setPlaying((p) => !p);
            }}
          >
            {playing ? 'Pause' : 'Play Trace'}
          </BigButton>
          <BigButton
            variant="secondary"
            size="md"
            block={false}
            icon={<RotateCcw size={18} />}
            aria-label="Reset replay"
            onClick={() => {
              setPlaying(false);
              setIndex(0);
              setActiveCue(null);
              lastAlertByCellRef.current = {};
            }}
          >
            Reset
          </BigButton>
        </div>
      </Card>

      <Card
        title="Offline Voice Heads-Up"
        subtitle={`${cachedCells.length} cached k-anonymous cells (${cacheSource})`}
        headerRight={
          voiceEnabled && speechSupported ? (
            <Badge tone="smooth" icon={<Volume2 size={12} />}>
              Speech on
            </Badge>
          ) : (
            <Badge tone="neutral" icon={<VolumeX size={12} />}>
              Visual only
            </Badge>
          )
        }
      >
        <div className="stack-sm">
          <Toggle
            id="replay-voice-cue"
            label="Web Speech API voice cue"
            description={
              speechSupported
                ? 'Speaks calm warning ("Busy junction ahead, ease off") with 60s cooldown.'
                : 'Speech API unavailable here; visual banner fallback active.'
            }
            checked={voiceEnabled}
            onChange={setVoiceEnabled}
          />
          <BigButton
            variant="secondary"
            size="md"
            icon={<Volume2 size={17} />}
            disabled={cachedCells.length === 0}
            onClick={triggerCuePreview}
          >
            {firstHotspotIndex >= 0
              ? 'Jump to Hotspot & Test Cue'
              : 'Test Offline Voice Cue'}
          </BigButton>
        </div>
      </Card>

      <Card title="Sample Telemetry">
        <div className="stat-grid">
          <StatTile label="Speed" value={`${sample.speedKmh} km/h`} accent="accent" />
          <StatTile label="Fwd accel" value={`${sample.accelForwardMs2} m/s²`} />
          <StatTile label="Lat accel" value={`${sample.accelLateralMs2} m/s²`} />
          <StatTile label="Vert jolt" value={`${sample.accelVerticalMs2} m/s²`} />
        </div>
        {activeEvent && (
          <div
            style={{
              marginTop: 12,
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--bg-elevated)',
              padding: 10,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: 6,
            }}
          >
            <Badge tone={activeEvent.severity === 'risky' ? 'risky' : 'caution'}>
              Event: {EVENT_LABELS[activeEvent.type]}
            </Badge>
            <div className="small muted">{activeEvent.message}</div>
          </div>
        )}
      </Card>

      <Card
        title="Privacy Geofence Trim"
        subtitle="Verified locally before any upload."
        headerRight={
          <Badge tone="smooth" icon={<ShieldCheck size={13} />}>
            {ride.trimSummary.verified ? 'Verified' : 'Check'}
          </Badge>
        }
      >
        <div className="small muted tabular stack-sm">
          <div>
            Start trimmed: <strong>{ride.trimSummary.startTrimActualM} m</strong> (
            {ride.trimSummary.removedStartCount} points removed)
          </div>
          <div>
            End trimmed: <strong>{ride.trimSummary.endTrimActualM} m</strong> (
            {ride.trimSummary.removedEndCount} points removed)
          </div>
          <div>
            Kept for summary: <strong>{ride.trimSummary.trimmedCount}</strong> /{' '}
            {ride.trimSummary.originalCount} samples
          </div>
        </div>
      </Card>
    </div>
  );
}
