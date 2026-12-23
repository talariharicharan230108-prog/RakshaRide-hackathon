import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ArrowLeft, ShieldCheck, TrendingUp } from 'lucide-react';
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

const MODE_CHIPS = [
  { id: 'all', label: 'All roads' },
  { id: 'clear', label: 'Clear' },
  { id: 'night', label: 'Night' },
  { id: 'rain', label: 'Rain' },
] as const;

export function DashboardView({ onBackToCockpit }: DashboardViewProps) {
  const [isSimulated, setIsSimulated] = useState(true);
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
        setError(err instanceof Error ? err.message : 'Could not load road spots right now.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isSimulated, typeFilter, modeFilter]);

  const visibleCells = useMemo(() => {
    if (!snapshot) return [];
    if (source === 'api') return snapshot.hotspots.cells;
    return filterHotspotCells(snapshot.hotspots.cells, typeFilter, modeFilter);
  }, [snapshot, source, typeFilter, modeFilter]);

  // Initialize Leaflet map once the container is mounted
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

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 60);

    return () => {
      window.clearTimeout(resizeTimer);
    };
  }, [loading, error]);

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
        `${cell.is_simulated ? '[DEMO DATA] ' : ''}${cell.event_count} alerts · ${cell.unique_riders} riders · ${EVENT_LABELS[cell.top_event_type] ?? cell.top_event_type}`,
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

  const hiddenCount = snapshot?.hotspots.suppressed_count ?? 0;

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
            Back
          </BigButton>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.3rem', letterSpacing: '-0.02em' }}>
              City Safety Map
            </h1>
            <div className="small muted">
              {APP_CONFIG.pilotZone.city}, {APP_CONFIG.pilotZone.area} · Private group view
            </div>
          </div>
        </div>

        <div className="row-wrap">
          <div className="dataset-toggle" role="group" aria-label="Choose Real Rides or Demo Data">
            <button
              type="button"
              className={`dataset-btn ${!isSimulated ? 'dataset-btn--active' : ''}`}
              aria-pressed={!isSimulated}
              onClick={() => setIsSimulated(false)}
            >
              Real Rides
            </button>
            <button
              type="button"
              className={`dataset-btn ${isSimulated ? 'dataset-btn--sim-active' : ''}`}
              aria-pressed={isSimulated}
              onClick={() => setIsSimulated(true)}
            >
              Demo Data
            </button>
          </div>
        </div>
      </header>

      {/* Friendly privacy box */}
      <div className="privacy-callout" role="status">
        <ShieldCheck size={18} color="var(--accent)" style={{ flexShrink: 0, marginTop: 2 }} />
        <span className="small">
          <strong>
            {hiddenCount} spot{hiddenCount === 1 ? '' : 's'} hidden to protect rider privacy.
          </strong>{' '}
          Spots only appear after at least 5 trips by 3 different riders — so nobody can be tracked.
        </span>
      </div>

      {isSimulated && (
        <div className="sim-banner" role="status">
          <Badge tone="simulated" title="Simulated demo data">
            DEMO DATA
          </Badge>
          <span className="small">
            Showing sample (simulated) rides for {APP_CONFIG.pilotZone.city},{' '}
            {APP_CONFIG.pilotZone.area}. Real rider trips are kept strictly separate.
          </span>
        </div>
      )}

      {loading && !snapshot ? (
        <div className="dashboard-grid">
          <SkeletonCard lines={4} />
          <SkeletonCard lines={4} />
        </div>
      ) : error ? (
        <Card title="Could not load map">
          <p className="muted small">{error}</p>
        </Card>
      ) : (
        <div className="dashboard-grid">
          {/* Left column: Map + simple filter chips */}
          <div className="stack-md">
            <Card
              title="Tricky spots on the road"
              subtitle="Grouped areas only — exact home or office locations are never shown."
              headerRight={<Badge tone="neutral">{visibleCells.length} shown</Badge>}
            >
              <div className="stack-sm" style={{ marginBottom: 14 }}>
                <div className="row-wrap" aria-label="Filter by road condition">
                  {MODE_CHIPS.map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      className={`chip-btn ${modeFilter === chip.id ? 'chip-btn--active' : ''}`}
                      onClick={() => setModeFilter(chip.id)}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
                <div className="row-wrap" aria-label="Filter by alert type">
                  <button
                    type="button"
                    className={`chip-btn ${typeFilter === 'all' ? 'chip-btn--active' : ''}`}
                    onClick={() => setTypeFilter('all')}
                  >
                    All alerts
                  </button>
                  {Object.entries(EVENT_LABELS).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`chip-btn ${typeFilter === key ? 'chip-btn--active' : ''}`}
                      onClick={() => setTypeFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div
                ref={mapContainerRef}
                className="leaflet-host"
                aria-label="City safety map of Hyderabad, Madhapur"
              />
              <div className="small muted" style={{ marginTop: 8 }}>
                Map © OpenStreetMap contributors. Saved areas still show when you are offline.
              </div>

              {!isSimulated && visibleCells.length === 0 && (
                <div style={{ marginTop: 14 }}>
                  <EmptyState
                    icon={<ShieldCheck size={22} />}
                    title="No real rider spots yet"
                    description="Spots appear only after 5 trips by 3 different riders opt in. Switch to Demo Data to preview the map."
                  />
                </div>
              )}
            </Card>
          </div>

          {/* Right column: Numbers, Trend & Plain Governance */}
          <div className="stack-md">
            <Card
              title="Snapshot"
              headerRight={
                isSimulated ? (
                  <Badge tone="simulated" title="Simulated demo data">
                    DEMO DATA
                  </Badge>
                ) : undefined
              }
            >
              <div className="stat-grid">
                <StatTile
                  label="Total trips"
                  value={snapshot?.trends.ride_count ?? 0}
                  hint={`${snapshot?.trends.total_km ?? 0} km`}
                />
                <StatTile
                  label="Riders"
                  value={snapshot?.trends.unique_riders ?? 0}
                  hint="Anonymous codes"
                  accent="accent"
                />
                <StatTile
                  label="Spots shown"
                  value={visibleCells.length}
                  hint="5+ trips, 3+ riders"
                  accent="caution"
                />
                <StatTile
                  label="Spots hidden"
                  value={hiddenCount}
                  hint="For rider privacy"
                  accent="smooth"
                />
              </div>
            </Card>

            <Card
              title="Alerts per 100 km"
              subtitle="Daily smoothness rate across shared trips."
              headerRight={<TrendingUp size={17} color="var(--accent)" />}
            >
              {series.length === 0 ? (
                <div className="small muted">No trend data yet for Real Rides.</div>
              ) : (
                <svg
                  viewBox="0 0 360 132"
                  width="100%"
                  role="img"
                  aria-label="Daily alerts per 100 km trend chart"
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
                          <title>{`${pt.day}: ${pt.events_per_100_km} alerts/100 km`}</title>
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
              title="How this map helps — and what it will never do"
              subtitle="Promise to every rider in our city."
            >
              <div className="stack-sm small">
                <div>
                  <strong style={{ color: 'var(--smooth)' }}>Used to:</strong>
                  <ul className="muted" style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                    <li>Fix dark junctions, potholes, and confusing turns.</li>
                    <li>Send calm voice warnings before busy spots.</li>
                    <li>See whether streets are getting smoother over time.</li>
                  </ul>
                </div>
                <div>
                  <strong style={{ color: 'var(--risky)' }}>Never used for:</strong>
                  <ul className="muted" style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                    <li>Tracking, ranking, or fining individual riders.</li>
                    <li>Insurance pricing or delivery penalties.</li>
                    <li>Pushing faster rides or showing home locations.</li>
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
