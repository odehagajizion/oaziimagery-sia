// The OAZI ring mark, as drawn on the public website.
export function Mark({ size = 28, color = "#16429B", ink = "#2B2D2F" }: { size?: number; color?: string; ink?: string }) {
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} role="img" aria-label="OAZI mark">
      <path d="M 78.6 99.9 A 44 44 0 1 1 101.35 75.05" fill="none" stroke={color} strokeWidth="14" strokeLinecap="round" />
      <path d="M 43 84 L 60 46 L 77 84" fill="none" stroke={ink} strokeWidth="12" />
      <circle cx="102.4" cy="102.4" r="8" fill={color} />
    </svg>
  );
}

// White tile with the mark, as in the SIA designs.
export function MarkTile({ size = 44 }: { size?: number }) {
  return (
    <span className="inline-flex items-center justify-center rounded-xl bg-white" style={{ width: size, height: size }}>
      <Mark size={Math.round(size * 0.72)} />
    </span>
  );
}
