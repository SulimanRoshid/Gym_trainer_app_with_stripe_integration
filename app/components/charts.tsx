import { useEffect, useRef, useState } from "react";

/* One series per chart, so the title names it and no legend is needed. Text stays in ink colours; only marks use the accent. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(560);
  useEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(([e]) => setW(Math.max(220, e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}
function ticks(min: number, max: number, whole: boolean) {
  const span = max - min || 1, raw = span / 3, mag = 10 ** Math.floor(Math.log10(raw));
  let step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  if (whole) step = Math.max(1, Math.ceil(step));
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; ; v += step) { out.push(Number(v.toFixed(6))); if (v >= max) return out; }
}
const TOP = 14, BOTTOM = 26, LEFT = 44;
export type Datum = { label: string; value: number; /** Longer text for the tooltip and table. Defaults to label. */ name?: string };
type Props = { data: Datum[]; label: string; unit?: string; format?: (v: number) => string; height?: number };

function Frame({ data, label, unit, format, tip, children, box, height }: Props & { tip: { x: number; y: number; i: number } | null; children: React.ReactNode; box: React.RefObject<HTMLDivElement | null>; height: number }) {
  const say = (v: number) => (format ? format(v) : `${v.toLocaleString("en-GB")}${unit ? ` ${unit}` : ""}`);
  return (
    <figure className="chart">
      <div ref={box} className="plot" style={{ height }}>
        {children}
        {tip && <div className="tip" style={{ left: tip.x, top: tip.y }} role="status"><b>{say(data[tip.i]!.value)}</b><small>{data[tip.i]!.name ?? data[tip.i]!.label}</small></div>}
      </div>
      <details><summary>Show as a table</summary>
        <table><caption className="sr">{label}</caption><thead><tr><th>When</th><th>{label}</th></tr></thead><tbody>{data.map((d, i) => <tr key={i}><td>{d.name ?? d.label}</td><td>{say(d.value)}</td></tr>)}</tbody></table>
      </details>
    </figure>
  );
}
function Axis({ ys, y, w, format }: { ys: number[]; y: (v: number) => number; w: number; format?: (v: number) => string }) {
  return <g className="axis">{ys.map((v) => <g key={v}><line x1={LEFT} x2={w} y1={y(v)} y2={y(v)} /><text x={LEFT - 8} y={y(v) + 4} textAnchor="end">{format ? format(v) : v.toLocaleString("en-GB")}</text></g>)}</g>;
}
const every = (n: number, w: number) => Math.max(1, Math.ceil(n / Math.max(2, Math.floor((w - LEFT) / 64))));

/** Amounts per period. `goal` draws a target line. */
export function Bars({ height = 200, goal, ...p }: Props & { goal?: number }) {
  const [box, w] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const max = Math.max(goal ?? 0, ...p.data.map((d) => d.value), 1);
  const ys = ticks(0, max, p.data.every((d) => Number.isInteger(d.value)) && max < 20), top = ys.at(-1)!;
  const y = (v: number) => TOP + (1 - v / top) * (height - TOP - BOTTOM), step = (w - LEFT) / p.data.length, bw = Math.max(2, Math.min(28, step - 4)), skip = every(p.data.length, w);
  const cx = (i: number) => LEFT + step * (i + 0.5);
  return (
    <Frame {...p} height={height} box={box} tip={at === null ? null : { i: at, x: cx(at), y: y(p.data[at]!.value) }}>
      <svg width={w} height={height} role="img" aria-label={`${p.label}, bar chart`} onPointerLeave={() => setAt(null)}>
        <Axis ys={ys} y={y} w={w} format={p.format} />
        {p.data.map((d, i) => {
          const h = y(0) - y(d.value), r = Math.min(4, h, bw / 2), x = cx(i) - bw / 2;
          return (
            <g key={i} onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)}>
              <rect x={LEFT + step * i} y={0} width={step} height={height - BOTTOM} fill="transparent" />
              {h > 0 && <path className={`mark${at !== null && at !== i ? " quiet" : ""}`} d={`M${x},${y(0)}v${-(h - r)}q0,${-r} ${r},${-r}h${bw - 2 * r}q${r},0 ${r},${r}v${h - r}z`} />}
              {i % skip === 0 && <text className="x-label" x={cx(i)} y={height - 7} textAnchor="middle">{d.label}</text>}
            </g>
          );
        })}
        {goal ? <g className="goal"><line x1={LEFT} x2={w} y1={y(goal)} y2={y(goal)} /><text x={w - 2} y={y(goal) - 6} textAnchor="end">Goal {goal}</text></g> : null}
      </svg>
    </Frame>
  );
}

/** A measurement over time. The scale fits the data and doesn't start at zero. Give `x` (for example a day number) when points aren't evenly spaced. */
export function Line({ height = 200, x: xs, ...p }: Props & { x?: number[] }) {
  const [box, w] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const vs = p.data.map((d) => d.value), lo = Math.min(...vs), hi = Math.max(...vs), pad = (hi - lo || Math.abs(hi) * 0.1 || 1) * 0.15;
  const ys = ticks(lo - pad, hi + pad, false), y0 = ys[0]!, y1 = ys.at(-1)!;
  const y = (v: number) => TOP + (1 - (v - y0) / (y1 - y0)) * (height - TOP - BOTTOM);
  const pos = xs ?? p.data.map((_, i) => i), a = pos[0] ?? 0, b = pos.at(-1) ?? 1;
  const x = (i: number) => (b === a ? (LEFT + w) / 2 : LEFT + 8 + ((pos[i]! - a) / (b - a)) * (w - LEFT - 22));
  const near = (e: React.PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    setAt(p.data.reduce((best, _, i) => (Math.abs(x(i) - px) < Math.abs(x(best) - px) ? i : best), 0));
  };
  const last = p.data.length - 1;
  let shown = -Infinity;
  if (!p.data.length) return null;
  return (
    <Frame {...p} height={height} box={box} tip={at === null ? null : { i: at, x: x(at), y: y(p.data[at]!.value) }}>
      <svg width={w} height={height} role="img" aria-label={`${p.label}, line chart`} onPointerMove={near} onPointerDown={near} onPointerLeave={() => setAt(null)}>
        <Axis ys={ys} y={y} w={w} format={p.format} />
        {at !== null && <line className="cross" x1={x(at)} x2={x(at)} y1={TOP} y2={height - BOTTOM} />}
        <path className="line" d={p.data.map((d, i) => `${i ? "L" : "M"}${x(i)},${y(d.value)}`).join("")} />
        {[...new Set([last, at ?? last])].map((i) => <circle key={i} className="dot" cx={x(i)} cy={y(p.data[i]!.value)} r={4.5} />)}
        {p.data.map((d, i) => { if (x(i) - shown < 62 || x(i) > w - 20) return null; shown = x(i); return <text key={i} className="x-label" x={x(i)} y={height - 7} textAnchor="middle">{d.label}</text>; })}
      </svg>
    </Frame>
  );
}
