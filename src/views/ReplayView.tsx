import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Pause, Play, RotateCcw, ShieldCheck, Volume2, VolumeX } from 'lucide-react';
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
  const [showTech, setShowTech] = useState(false);
  const [cachedCells, setCachedCells] = useState<HotspotCell[]>([]);
  const [activeCue, setActiveCue] = useState<ProximityCue | null>(null);
  const [speechSupported] = useState<boolean>(
    () => typeof window !== 'undefined' && 'speechSynthesis' in window,
  );
  const lastAlertByCellRef = useRef<Record<string, number>>({});

  const ride = replayable.find((r) => r.id === selectedId) ?? replayable[0];

  useEffect(() => {
    let active = true;
    fetchHotspotSnapshot(true)
      .then(({ snapshot }) => {
        if (active) setCachedCells(snapshot.hotspots.cells);
      })
      .catch(() => undefined);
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
  const activeEvent =
    ride && sample
      ? ride.events.find((e) => Math.abs(e.offsetSec - sample.offsetSec) <= 2)
      : undefined;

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
      Boolean(
        checkHotspotProximity(s.lat, s.lng, cachedCells, {}, s.timestamp, { radiusMeters: 300 }),
      ),
    );
  }, [ride, cachedCells]);

  if (!ride || !sample) {
    return (
      <div className="page-content">
        <Card>
          <EmptyState
            icon={<Play size={24} />}
            title="No trips to replay"
            description="Go for a short ride or load demo trips in Safety to replay speeds and test voice road alerts."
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
            {formatShortDate(r.startedAt)} {r.is_simulated ? '· Demo' : ''}
          </button>
        ))}
      </div>

      {/* Offline Voice Alert Banner */}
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
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <Volume2 size={17} color="var(--accent)" aria-hidden="true" />
            <span>{activeCue.cueText}</span>
            {activeCue.is_simulated && (
              <Badge tone="simulated" title="Simulated demo data">
                DEMO DATA
              </Badge>
            )}
          </div>
          <div className="small muted tabular" style={{ fontWeight: 400 }}>
            About {activeCue.distanceMeters} m ahead · Saved on phone for offline use (
            {activeCue.eventCount} trips/alerts by {activeCue.uniqueRiders} riders)
          </div>
        </div>
      )}

      <Card
        title="Trip Replay"
        subtitle="See your speed along the trip and preview voice alerts."
        headerRight={
          ride.is_simulated ? (
            <Badge tone="simulated" title="Simulated demo data">
              DEMO DATA
            </Badge>
          ) : undefined
        }
      >
        <svg
          viewBox="0 0 360 112"
          width="100%"
          role="img"
          aria-label="Speed chart for this trip"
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
          aria-label="Slide to move through the trip"
        />

        <div className="row-between small muted tabular" style={{ marginBottom: 14 }}>
          <span>{formatDuration(sample.offsetSec)} in</span>
          <strong style={{ color: 'var(--text)' }}>{sample.speedKmh} km/h</strong>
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
            {playing ? 'Pause' : 'Play Trip'}
          </BigButton>
          <BigButton
            variant="secondary"
            size="md"
            block={false}
            icon={<RotateCcw size={18} />}
            aria-label="Start over"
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

        {activeEvent && (
          <div
            style={{
              marginTop: 14,
              border: '1px solid var(--border)',
              borderRadius: 12,
              background: 'var(--bg-elevated)',
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: 6,
            }}
          >
            <Badge tone={activeEvent.severity === 'risky' ? 'risky' : 'caution'}>
              {EVENT_LABELS[activeEvent.type]}
            </Badge>
            <div className="small muted">{activeEvent.message}</div>
          </div>
        )}
      </Card>

      <Card
        title="Voice Road Alerts"
        subtitle={`${cachedCells.length} busy spots saved on your phone — works even without internet.`}
        headerRight={
          voiceEnabled && speechSupported ? (
            <Badge tone="smooth" icon={<Volume2 size={12} />}>
              Voice on
            </Badge>
          ) : (
            <Badge tone="neutral" icon={<VolumeX size={12} />}>
              Banner only
            </Badge>
          )
        }
      >
        <div className="stack-sm">
          <Toggle
            id="replay-voice-cue"
            label="Speak alerts out loud"
            description={
              speechSupported
                ? 'Says a short calm reminder near busy junctions (max once a minute).'
                : 'Voice is unavailable here — you will still see a calm banner.'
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
            {firstHotspotIndex >= 0 ? 'Preview Voice Alert' : 'Test Voice Alert'}
          </BigButton>
        </div>
      </Card>

      <Card
        title="Home & office hidden"
        subtitle="First and last 300 m of every trip are removed so your exact start/end is never saved."
        headerRight={
          <Badge tone="smooth" icon={<ShieldCheck size={13} />}>
            {ride.trimSummary.verified ? 'Protected' : 'Check'}
          </Badge>
        }
      >
        <div className="small muted tabular stack-sm">
          <div>
            Start removed: <strong>{ride.trimSummary.startTrimActualM} m</strong>
          </div>
          <div>
            End removed: <strong>{ride.trimSummary.endTrimActualM} m</strong>
          </div>
        </div>

        <button
          type="button"
          className="rr-btn rr-btn--ghost rr-btn--block"
          style={{ minHeight: 40, justifyContent: 'space-between', padding: '0 10px', marginTop: 10 }}
          aria-expanded={showTech}
          onClick={() => setShowTech((v) => !v)}
        >
          <span className="small">Technical details</span>
          {showTech ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>

        {showTech && (
          <div className="stat-grid" style={{ marginTop: 10 }}>
            <StatTile label="Speed" value={`${sample.speedKmh} km/h`} accent="accent" />
            <StatTile label="Forward force" value={`${sample.accelForwardMs2} m/s²`} />
            <StatTile label="Sideways lean" value={`${sample.accelLateralMs2} m/s²`} />
            <StatTile label="Road bump" value={`${sample.accelVerticalMs2} m/s²`} />
          </div>
        )}
      </Card>
    </div>
  );
}
