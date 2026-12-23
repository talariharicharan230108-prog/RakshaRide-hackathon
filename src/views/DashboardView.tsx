import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  ArrowLeft,
  Filter,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { APP_CONFIG, EVENT_LABELS } from '../lib/config';
import {
  fetchHotspotSnapshot,
  filterHotspotCells,
  type HotspotSnapshot,
} from '../lib/hotspots';
import { Badge, BigButton, Card, EmptyState, SkeletonCard, StatTile } from '../components/ui';

interface DashboardViewProps {
  onBackToCockpit: () => void;
}

export function DashboardView({ onBackToCockpit }: DashboardViewProps) {
  const [isSimulated, setIsSimulated] = useState(true);
  const [hourFilter, setHourFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [modeFilter, setModeFilter] = useState<string>('all');
  const [snapshot, setSnapshot] = useState<HotspotSnapshot | null>(null);
  const [source, setSource] = useState<'api' | 'cache' | 'bundled_offline'>('bundled_offline');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchHotspotSnapshot(isSimulated, {
      hour: hourFilter === 'all' ? null : Number(hourFilter),
      eventType: typeFilter,
      mode: modeFilter,
    })
      .then(({ snapshot: next, source: nextSource }) => {
        if (!active) return;
        setSnapshot(next);
        setSource(nextSource);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load hotspot data.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isSimulated, hourFilter, typeFilter, modeFilter]);

  const visibleCells = useMemo(() => {
    if (!snapshot) return [];
    if (source === 'api') return snapshot.hotspots.cells;
    return filterHotspotCells(snapshot.hotspots.cells, typeFilter, modeFilter);
  }, [snapshot, source, typeFilter, modeFilter]);

  // Initialize Leaflet map once the container div is actually mounted (after loading completes)
  useEffect(() => {
    if (loading || error || !mapContainerRef.current || mapRef.current) return;
    const { lat, lng } = APP_CONFIG.pilotZone.center;
    const map = L.map(mapContainerRef.current, {
      center: [lat, lng],
      zoom: 13,
      scrollWheelZoom: false,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    setMapReady(true);

    // Ensure proper layout calculation after flex/grid settle
    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 60);

    return () => {
      window.clearTimeout(resizeTimer);
    };
  }, [loading, error]);

  // Clean up Leaflet instance on unmount
  useEffect(
    () => () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerGroupRef.current = null;
      }
    },
    [],
  );

  // Re-draw k-anonymous grid cells whenever filters / dataset change or map mounts
  useEffect(() => {
    const group = layerGroupRef.current;
    const map = mapRef.current;
    if (!mapReady || !group || !map) return;

    group.clearLayers();
    const bounds = APP_CONFIG.pilotZone.bounds;
    L.rectangle(
      [
        [bounds.minLat, bounds.minLng],
        [bounds.maxLat, bounds.maxLng],
      ],
      {
        color: '#14b8a6',
        weight: 1.5,
        dashArray: '6 6',
        fillOpacity: 0.04,
      },
    ).addTo(group);

    for (const cell of visibleCells) {
      const color =
        cell.event_count >= 12 ? '#ef4444' : cell.event_count >= 8 ? '#f59e0b' : '#14b8a6';
      const rect = L.rectangle(
        [
          [cell.bounds.min_lat, cell.bounds.min_lng],
          [cell.bounds.max_lat, cell.bounds.max_lng],
        ],
        {
          color,
          weight: 2,
          fillColor: color,
          fillOpacity: 0.42,
        },
      );
      rect.bindTooltip(
        `${cell.is_simulated ? '[SIMULATED] ' : ''}${cell.event_count} events · ${cell.unique_riders} riders · ${EVENT_LABELS[cell.top_event_type] ?? cell.top_event_type}`,
        { sticky: true },
      );
      rect.addTo(group);
    }
  }, [mapReady, visibleCells]);

  const series = snapshot?.trends.series ?? [];
  const maxRate = Math.max(10, ...series.map((d) => d.events_per_100_km));
  const trendPolyline = series
    .map((pt, idx) => {
      const x = series.length <= 1 ? 180 : 28 + (idx / (series.length - 1)) * 316;
      const y = 108 - (pt.events_per_100_km / maxRate) * 84;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="dashboard-shell">
      <header className="dashboard-header">
        <div className="row" style={{ gap: 12 }}>
          <BigButton
            variant="secondary"
            size="md"
            block={false}
            icon={<ArrowLeft size={16} />}
            onClick={onBackToCockpit}
          >
            Cockpit
          </BigButton>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.25rem', letterSpacing: '-0.02em' }}>
              RakshaRide Fleet Safety Dashboard
            </h1>
            <div className="small muted">
              Pilot zone: {APP_CONFIG.pilotZone.city}, {APP_CONFIG.pilotZone.area} · Source: {source}
            </div>
          </div>
        </div>

        <div className="row-wrap">
          {/* Unmistakable Real vs SIMULATED toggle */}
          <div className="dataset-toggle" role="group" aria-label="Dataset source toggle">
            <button
              type="button"
              className={`dataset-btn ${!isSimulated ? 'dataset-btn--active' : ''}`}
              aria-pressed={!isSimulated}
              onClick={() => setIsSimulated(false)}
            >
              Real
            </button>
            <button
              type="button"
              className={`dataset-btn ${isSimulated ? 'dataset-btn--sim-active' : ''}`}
              aria-pressed={isSimulated}
              onClick={() => setIsSimulated(true)}
            >
              SIMULATED
            </button>
          </div>

          <Badge tone="accent" icon={<ShieldCheck size={14} />}>
            {snapshot?.hotspots.suppressed_count ?? 0} cells hidden for k-anonymity
          </Badge>
        </div>
      </header>

      {isSimulated && (
        <div className="sim-banner" role="status">
          <Badge tone="simulated">SIMULATED DATA</Badge>
          <span className="small">
            Displaying deterministic synthetic rides seeded for {APP_CONFIG.pilotZone.city},{' '}
            {APP_CONFIG.pilotZone.area} (never mixed with Real rider data).
          </span>
        </div>
      )}

      {loading && !snapshot ? (
        <div className="dashboard-grid">
          <SkeletonCard lines={4} />
          <SkeletonCard lines={4} />
        </div>
      ) : error ? (
        <Card title="Unable to load dashboard">
          <p className="muted small">{error}</p>
        </Card>
      ) : (
        <div className="dashboard-grid">
          {/* Left column: Map + Filters */}
          <div className="stack-md">
            <Card
              title="k-Anonymous Hotspot Map"
              subtitle={`Only cells with ≥ ${APP_CONFIG.privacy.kAnonymityMinEvents} events AND ≥ ${APP_CONFIG.privacy.kAnonymityMinRiders} unique riders are shown.`}
              headerRight={
                <Badge tone="neutral">{visibleCells.length} exposed</Badge>
              }
            >
              <div className="filter-bar">
                <label className="filter-field">
                  <span className="small muted">
                    <Filter size={12} style={{ verticalAlign: -1, marginRight: 4 }} />
                    Hour
                  </span>
                  <select
                    className="rr-select"
                    value={hourFilter}
                    onChange={(e) => setHourFilter(e.target.value)}
                  >
                    <option value="all">All hours</option>
                    {[8, 9, 10, 14, 17, 18, 19, 20, 21, 22].map((h) => (
                      <option key={h} value={h}>
                        {String(h).padStart(2, '0')}:00
                      </option>
                    ))}
                  </select>
                </label>

                <label className="filter-field">
                  <span className="small muted">Event type</span>
                  <select
                    className="rr-select"
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                  >
                    <option value="all">All types</option>
                    {Object.entries(EVENT_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="filter-field">
                  <span className="small muted">Condition</span>
                  <select
                    className="rr-select"
                    value={modeFilter}
                    onChange={(e) => setModeFilter(e.target.value)}
                  >
                    <option value="all">All modes</option>
                    <option value="clear">Clear</option>
                    <option value="night">Night</option>
                    <option value="rain">Rain</option>
                    <option value="night_rain">Night + Rain</option>
                  </select>
                </label>
              </div>

              <div
                ref={mapContainerRef}
                className="leaflet-host"
                aria-label="Leaflet hotspot map of Hyderabad, Madhapur"
              />
              <div className="small muted" style={{ marginTop: 8 }}>
                Tiles via OpenStreetMap (&copy; OpenStreetMap contributors). Works offline with
                cached grid bounds when map tiles cannot load.
              </div>

              {!isSimulated && visibleCells.length === 0 && (
                <div style={{ marginTop: 12 }}>
                  <EmptyState
                    icon={<ShieldCheck size={22} />}
                    title="No Real k-anonymous cells yet"
                    description="Opt-in real rides must reach ≥ 5 events AND ≥ 3 distinct riders per grid cell before appearing on this map. Switch to SIMULATED to inspect the demo pilot."
                  />
                </div>
              )}
            </Card>
          </div>

          {/* Right column: KPIs, Trend Chart, Governance */}
          <div className="stack-md">
            <Card title="Fleet Summary" headerRight={isSimulated ? <Badge tone="simulated">SIMULATED</Badge> : undefined}>
              <div className="stat-grid">
                <StatTile
                  label="Synced rides"
                  value={snapshot?.trends.ride_count ?? 0}
                  hint={`${snapshot?.trends.total_km ?? 0} km`}
                />
                <StatTile
                  label="Distinct riders"
                  value={snapshot?.trends.unique_riders ?? 0}
                  hint="Pseudonymous IDs"
                  accent="accent"
                />
                <StatTile
                  label="Exposed cells"
                  value={visibleCells.length}
                  hint="Passed k-anonymity"
                  accent="caution"
                />
                <StatTile
                  label="Suppressed cells"
                  value={snapshot?.hotspots.suppressed_count ?? 0}
                  hint="Hidden for privacy"
                  accent="smooth"
                />
              </div>
            </Card>

            <Card
              title="Events per 100 km Trend"
              subtitle="Daily normalized rate across trimmed rides."
              headerRight={<TrendingUp size={17} color="var(--accent)" />}
            >
              {series.length === 0 ? (
                <div className="small muted">No trend points available for this dataset yet.</div>
              ) : (
                <svg
                  viewBox="0 0 360 132"
                  width="100%"
                  role="img"
                  aria-label="Events per 100 km daily trend chart"
                  style={{ display: 'block' }}
                >
                  <line x1="24" y1="108" x2="348" y2="108" stroke="var(--border-strong)" strokeWidth="1" />
                  <polyline
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    points={trendPolyline}
                  />
                  {series.map((pt, idx) => {
                    const x = series.length <= 1 ? 180 : 28 + (idx / (series.length - 1)) * 316;
                    const y = 108 - (pt.events_per_100_km / maxRate) * 84;
                    return (
                      <g key={pt.day}>
                        <circle cx={x} cy={y} r="3.5" fill="var(--accent)">
                          <title>{`${pt.day}: ${pt.events_per_100_km} events/100 km (${pt.event_count} events)`}</title>
                        </circle>
                        {(idx === 0 || idx === series.length - 1) && (
                          <text
                            x={x}
                            y="126"
                            textAnchor={idx === 0 ? 'start' : 'end'}
                            fontSize="10"
                            fill="var(--text-muted)"
                          >
                            {pt.day.slice(5)}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              )}
            </Card>

            <Card
              title="How this must & must not be used"
              subtitle="Governance charter for civic & fleet operators."
              headerRight={<ShieldAlert size={17} color="var(--caution)" />}
            >
              <div className="stack-sm small">
                <div>
                  <strong style={{ color: 'var(--smooth)' }}>MUST be used for:</strong>
                  <ul className="muted" style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                    <li>Prioritizing junction engineering fixes, lighting, and pothole repairs.</li>
                    <li>Powering anonymous, offline calm voice cues before busy corridors.</li>
                    <li>Tracking corridor-level safety trends over weeks.</li>
                  </ul>
                </div>
                <div>
                  <strong style={{ color: 'var(--risky)' }}>MUST NOT be used for:</strong>
                  <ul className="muted" style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                    <li>Individual rider ranking, surveillance, wage penalties, or firing.</li>
                    <li>Insurance risk scoring or traffic enforcement ticketing.</li>
                    <li>Rewarding faster delivery times or exposing un-trimmed home/work locations.</li>
                  </ul>
                </div>
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
