export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDistanceKm(km: number): string {
  if (!Number.isFinite(km) || km < 0) return '0.00 km';
  return `${km.toFixed(2)} km`;
}

export function formatShortDate(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toISOString().slice(0, 16).replace('T', ' ');
  }
}

export function suggestNightMode(date = new Date(), nightStart = 19, nightEnd = 6): boolean {
  const hour = date.getHours();
  return hour >= nightStart || hour < nightEnd;
}
