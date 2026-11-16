import { cn } from "@/lib/utils";

type PercentRingProps = {
  percent: number;
  /** Progress arc color. */
  color: string;
  trackColor?: string;
  /** Size classes; the label scales with the ring (26% of its diameter). */
  className?: string;
};

const RADIUS = 40;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function PercentRing({
  percent,
  color,
  trackColor = "#A6A6A6",
  className,
}: PercentRingProps) {
  const safe = Number.isFinite(percent) ? Math.max(0, percent) : 0;
  const filled = Math.min(safe, 100) / 100;

  return (
    <svg
      viewBox="0 0 100 100"
      role="img"
      aria-label={`${safe}% of plan`}
      className={cn("shrink-0", className)}
    >
      <circle cx="50" cy="50" r={RADIUS} fill="#000000" stroke={trackColor} strokeWidth="14" />
      <circle
        cx="50"
        cy="50"
        r={RADIUS}
        fill="none"
        stroke={color}
        strokeWidth="14"
        strokeDasharray={CIRCUMFERENCE}
        strokeDashoffset={CIRCUMFERENCE * (1 - filled)}
        transform="rotate(-90 50 50)"
      />
      <text
        x="50"
        y="50"
        textAnchor="middle"
        dominantBaseline="central"
        fill="#FFFFFF"
        fontSize="26"
      >
        {safe}%
      </text>
    </svg>
  );
}
