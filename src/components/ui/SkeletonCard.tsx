export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  return (
    <div className="rr-card stack-sm" aria-busy="true" aria-label="Loading">
      <div className="skeleton-line" style={{ width: '48%', height: 18 }} />
      {Array.from({ length: lines }).map((_, idx) => (
        <div
          key={idx}
          className="skeleton-line"
          style={{ width: idx === lines - 1 ? '68%' : '100%' }}
        />
      ))}
    </div>
  );
}
