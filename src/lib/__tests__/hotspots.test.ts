import { describe, expect, it } from 'vitest';
import { checkHotspotProximity, filterHotspotCells, type HotspotCell } from '../hotspots';

const CELL: HotspotCell = {
  cell_id: 'g_80_92',
  center_lat: 17.4486,
  center_lng: 78.3912,
  bounds: { min_lat: 17.4475, min_lng: 78.3900, max_lat: 17.4497, max_lng: 78.3924 },
  event_count: 14,
  unique_riders: 6,
  top_event_type: 'harshBrake',
  type_counts: { harshBrake: 9, sharpTurn: 5 },
  mode_counts: { night: 6, clear: 8 },
  is_simulated: true,
  cue_text: 'Busy junction ahead, ease off',
};

describe('offline hotspot voice cue engine', () => {
  it('triggers calm cue when entering cached k-anonymous hotspot cell radius', () => {
    const cue = checkHotspotProximity(17.4488, 78.3914, [CELL], {}, 100_000, {
      radiusMeters: 280,
      cooldownMs: 60_000,
    });
    expect(cue).not.toBeNull();
    expect(cue?.cellId).toBe('g_80_92');
    expect(cue?.cueText).toBe('Busy junction ahead, ease off');
    expect(cue?.is_simulated).toBe(true);
  });

  it('respects cooldown so rider is not spammed', () => {
    const first = checkHotspotProximity(17.4486, 78.3912, [CELL], {}, 100_000, {
      radiusMeters: 280,
      cooldownMs: 60_000,
    });
    expect(first).not.toBeNull();

    const blocked = checkHotspotProximity(
      17.4486,
      78.3912,
      [CELL],
      { g_80_92: 100_000 },
      130_000,
      { radiusMeters: 280, cooldownMs: 60_000 },
    );
    expect(blocked).toBeNull();

    const afterCooldown = checkHotspotProximity(
      17.4486,
      78.3912,
      [CELL],
      { g_80_92: 100_000 },
      165_000,
      { radiusMeters: 280, cooldownMs: 60_000 },
    );
    expect(afterCooldown).not.toBeNull();
  });

  it('refuses to trigger on cells below k-anonymity floor (defense-in-depth)', () => {
    const unsafe: HotspotCell = { ...CELL, event_count: 4, unique_riders: 3 };
    const cue = checkHotspotProximity(17.4486, 78.3912, [unsafe], {}, 100_000);
    expect(cue).toBeNull();
  });

  it('filters cached cells locally by event type and mode', () => {
    expect(filterHotspotCells([CELL], 'harshBrake', 'night')).toHaveLength(1);
    expect(filterHotspotCells([CELL], 'roughRoad', 'all')).toHaveLength(0);
    expect(filterHotspotCells([CELL], 'all', 'rain')).toHaveLength(0);
  });
});
