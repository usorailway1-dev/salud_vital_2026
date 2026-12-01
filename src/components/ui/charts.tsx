import { cn } from "@/lib/cn";

/**
 * Gráficas SVG propias con el estilo del prototipo (spec §2, §3.6).
 * Cada una expone `role="img"` y una descripción textual.
 */

/* ------------------------------------------------------ Línea con área */

export function LineAreaChart({
  points,
  labels,
  description,
  height = 150,
  color = "#2F5BA8",
  fillFrom = "rgba(47,91,168,.22)",
  fillTo = "rgba(47,91,168,0)",
  className,
}: {
  points: number[];
  labels: string[];
  description: string;
  height?: number;
  color?: string;
  fillFrom?: string;
  fillTo?: string;
  className?: string;
}) {
  if (points.length === 0) return null;

  const width = 320;
  const padX = 10;
  const padTop = 12;
  const padBottom = 22;
  const plotH = height - padTop - padBottom;
  const plotW = width - padX * 2;

  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;

  const coords = points.map((value, index) => {
    const x = padX + (plotW * index) / Math.max(1, points.length - 1);
    const y = padTop + plotH * (1 - (value - min) / span);
    return { x, y };
  });

  const line = coords
    .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");
  const area = `${line} L${coords[coords.length - 1].x.toFixed(1)} ${padTop + plotH} L${coords[0].x.toFixed(1)} ${padTop + plotH} Z`;
  const gradientId = `grad-${color.replace("#", "")}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={cn("w-full", className)}
      role="img"
      aria-label={description}
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={fillFrom} />
          <stop offset="100%" stopColor={fillTo} />
        </linearGradient>
      </defs>

      {[0, 0.5, 1].map((t) => (
        <line
          key={t}
          x1={padX}
          x2={width - padX}
          y1={padTop + plotH * t}
          y2={padTop + plotH * t}
          stroke="#E2E9F2"
          strokeWidth="1"
        />
      ))}

      <path d={area} fill={`url(#${gradientId})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

      {coords.map((c, i) => (
        <circle
          key={i}
          cx={c.x}
          cy={c.y}
          r={i === coords.length - 1 ? 4.5 : 3}
          fill={i === coords.length - 1 ? color : "#fff"}
          stroke={color}
          strokeWidth="2"
        />
      ))}

      {labels.map((label, i) => (
        <text
          key={label + i}
          x={padX + (plotW * i) / Math.max(1, labels.length - 1)}
          y={height - 6}
          textAnchor={i === 0 ? "start" : i === labels.length - 1 ? "end" : "middle"}
          fontSize="9.5"
          fill="#55677A"
          fontFamily="inherit"
        >
          {label}
        </text>
      ))}
    </svg>
  );
}

/* ----------------------------------------------------- Barras sencillas */

export function BarChart({
  values,
  labels,
  description,
  height = 160,
  color = "#A9C6EE",
  highlightColor = "#2F5BA8",
  highlightLast = true,
  valueFormatter,
  className,
}: {
  values: number[];
  labels: string[];
  description: string;
  height?: number;
  color?: string;
  highlightColor?: string;
  highlightLast?: boolean;
  valueFormatter?: (value: number) => string;
  className?: string;
}) {
  if (values.length === 0) return null;

  const width = 320;
  const padX = 8;
  const padTop = 20;
  const padBottom = 22;
  const plotH = height - padTop - padBottom;
  const slot = (width - padX * 2) / values.length;
  const barW = Math.min(30, slot * 0.56);

  const min = Math.min(...values);
  const max = Math.max(...values);
  // Base por debajo del mínimo para que las diferencias se noten.
  const base = min - (max - min || 1) * 0.6;
  const span = max - base || 1;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={cn("w-full", className)}
      role="img"
      aria-label={description}
    >
      {values.map((value, index) => {
        const h = Math.max(3, (plotH * (value - base)) / span);
        const x = padX + slot * index + (slot - barW) / 2;
        const y = padTop + plotH - h;
        const isLast = index === values.length - 1;
        return (
          <g key={index}>
            <rect
              x={x}
              y={y}
              width={barW}
              height={h}
              rx="6"
              fill={highlightLast && isLast ? highlightColor : color}
            />
            {valueFormatter && (
              <text
                x={x + barW / 2}
                y={y - 6}
                textAnchor="middle"
                fontSize="9.5"
                fontWeight={isLast ? 700 : 500}
                fill={isLast ? "#0E3B52" : "#55677A"}
                fontFamily="inherit"
              >
                {valueFormatter(value)}
              </text>
            )}
            <text
              x={x + barW / 2}
              y={height - 6}
              textAnchor="middle"
              fontSize="9.5"
              fill="#55677A"
              fontFamily="inherit"
            >
              {labels[index]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/* --------------------------------------- Barras agrupadas (ops: §9.1) */

export function GroupedBarChart({
  groups,
  seriesA,
  seriesB,
  labelA,
  labelB,
  colorA = "#2F5BA8",
  colorB = "#E08A3C",
  height = 200,
  className,
}: {
  groups: string[];
  seriesA: number[];
  seriesB: number[];
  labelA: string;
  labelB: string;
  colorA?: string;
  colorB?: string;
  height?: number;
  className?: string;
}) {
  const width = 640;
  const padX = 24;
  const padTop = 14;
  const padBottom = 26;
  const plotH = height - padTop - padBottom;
  const slot = (width - padX * 2) / Math.max(1, groups.length);
  const barW = Math.min(14, slot * 0.3);
  const max = Math.max(1, ...seriesA, ...seriesB);

  const description = `${labelA} contra ${labelB} por periodo. ${groups
    .map((g, i) => `${g}: ${seriesA[i] ?? 0} y ${seriesB[i] ?? 0}`)
    .join("; ")}.`;

  return (
    <div className={className}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full"
        role="img"
        aria-label={description}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <line
            key={t}
            x1={padX}
            x2={width - padX}
            y1={padTop + plotH * t}
            y2={padTop + plotH * t}
            stroke="#E2E9F2"
            strokeWidth="1"
          />
        ))}

        {groups.map((group, index) => {
          const a = seriesA[index] ?? 0;
          const b = seriesB[index] ?? 0;
          const hA = (plotH * a) / max;
          const hB = (plotH * b) / max;
          const cx = padX + slot * index + slot / 2;
          return (
            <g key={group + index}>
              <rect
                x={cx - barW - 2}
                y={padTop + plotH - hA}
                width={barW}
                height={Math.max(a > 0 ? 2 : 0, hA)}
                rx="4"
                fill={colorA}
              />
              <rect
                x={cx + 2}
                y={padTop + plotH - hB}
                width={barW}
                height={Math.max(b > 0 ? 2 : 0, hB)}
                rx="4"
                fill={colorB}
              />
              <text
                x={cx}
                y={height - 8}
                textAnchor="middle"
                fontSize="10"
                fill="#55677A"
                fontFamily="inherit"
              >
                {group}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="mt-2 flex items-center gap-4 text-[12px] text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: colorA }} />
          {labelA}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: colorB }} />
          {labelB}
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------- Barra de proporción (finanzas) */

export function SplitBar({
  left,
  right,
  leftLabel,
  rightLabel,
  leftColor = "#0E3B52",
  rightColor = "#A9C6EE",
}: {
  left: number;
  right: number;
  leftLabel: string;
  rightLabel: string;
  leftColor?: string;
  rightColor?: string;
}) {
  const total = left + right;
  const leftPct = total > 0 ? Math.round((left / total) * 100) : 50;
  const rightPct = 100 - leftPct;

  return (
    <div
      role="img"
      aria-label={`${leftLabel}: ${leftPct}%. ${rightLabel}: ${rightPct}%.`}
    >
      <div className="flex h-3 overflow-hidden rounded-full bg-bg-2">
        <div style={{ width: `${leftPct}%`, background: leftColor }} />
        <div style={{ width: `${rightPct}%`, background: rightColor }} />
      </div>
      <div className="mt-2 flex items-center justify-between text-[12px]">
        <span className="flex items-center gap-1.5 text-muted">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: leftColor }} />
          {leftLabel} <strong className="text-navy">{leftPct}%</strong>
        </span>
        <span className="flex items-center gap-1.5 text-muted">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: rightColor }} />
          {rightLabel} <strong className="text-navy">{rightPct}%</strong>
        </span>
      </div>
    </div>
  );
}
