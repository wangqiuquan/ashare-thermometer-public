import React, { useMemo, useState } from 'react';
import type { MarketSnapshot } from '../types';
import { fmtNum, fmtPct, fmtPctPoint, fmtYi, fmtYiSigned, tempColor, toneColor } from '../format';

interface Props {
  snapshot: MarketSnapshot;
}

function GaugeSvg({ temp, tone, regime }: { temp: number; tone: MarketSnapshot['thermometer']['tone']; regime: string }) {
  const clamped = Math.max(0, Math.min(100, temp));
  // Angle goes from 180 deg (left, 0) to 0 deg (right, 100)
  const rad = ((180 - (clamped / 100) * 180) * Math.PI) / 180;
  const cx = 140;
  const cy = 132;
  const r = 102;
  const nx = cx + Math.cos(rad) * (r - 14);
  const ny = cy - Math.sin(rad) * (r - 14);

  const arcSegment = (startPct: number, endPct: number, color: string) => {
    const a1 = ((180 - startPct * 1.8) * Math.PI) / 180;
    const a2 = ((180 - endPct * 1.8) * Math.PI) / 180;
    const x1 = cx + Math.cos(a1) * r;
    const y1 = cy - Math.sin(a1) * r;
    const x2 = cx + Math.cos(a2) * r;
    const y2 = cy - Math.sin(a2) * r;
    return (
      <path
        key={`${startPct}-${endPct}`}
        d={`M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`}
        fill="none"
        stroke={color}
        strokeWidth="18"
        strokeLinecap="butt"
      />
    );
  };

  const color = toneColor(tone);

  return (
    <div className="gauge-wrap">
      <svg viewBox="0 0 280 194" className="gauge-svg" role="img" aria-label={`市场温度 ${clamped.toFixed(1)} 度 ${regime}`}>
        {arcSegment(0, 20, '#0284c7')}
        {arcSegment(20, 40, '#0891b2')}
        {arcSegment(40, 60, '#16a34a')}
        {arcSegment(60, 80, '#ea580c')}
        {arcSegment(80, 100, '#dc2626')}

        {/* Subtle tick markers */}
        {[0, 20, 40, 60, 80, 100].map((tick) => {
          const a = ((180 - tick * 1.8) * Math.PI) / 180;
          const x1 = cx + Math.cos(a) * (r + 12);
          const y1 = cy - Math.sin(a) * (r + 12);
          const x2 = cx + Math.cos(a) * (r + 17);
          const y2 = cy - Math.sin(a) * (r + 17);
          const lx = cx + Math.cos(a) * (r + 27);
          const ly = cy - Math.sin(a) * (r + 27) + 4;
          return (
            <g key={tick}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#94a3b8" strokeWidth="1.5" />
              <text x={lx} y={ly} textAnchor="middle" fontSize="10" fill="#64748b">
                {tick}
              </text>
            </g>
          );
        })}

        {/* Needle */}
        <line
          x1={cx}
          y1={cy}
          x2={nx}
          y2={ny}
          stroke="#0f172a"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <circle cx={cx} cy={cy} r="7" fill="#0f172a" />
        <circle cx={cx} cy={cy} r="3" fill="#ffffff" />

        <text x={cx} y={cy + 34} textAnchor="middle" className="gauge-score" fill={color}>
          {clamped.toFixed(1)}°
        </text>
        <text x={cx} y={cy + 53} textAnchor="middle" fontSize="11.5" fill="#64748b">
          极寒 · 偏冷 · 均衡 · 偏热 · 过热
        </text>
      </svg>
    </div>
  );
}

function ErpChart({ erp }: { erp: MarketSnapshot['erp'] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const series = erp.series;

  const chart = useMemo(() => {
    if (!series.length) return null;
    const W = 680;
    const H = 220;
    const padL = 46;
    const padR = 16;
    const padT = 18;
    const padB = 30;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;

    const vals = [
      ...series.map((p) => p.erp),
      erp.plus1,
      erp.minus1,
      erp.mean,
    ];
    const minV = Math.min(...vals) - 0.004;
    const maxV = Math.max(...vals) + 0.004;
    const span = Math.max(0.01, maxV - minV);

    const xOf = (i: number) => padL + (series.length === 1 ? innerW / 2 : (i / (series.length - 1)) * innerW);
    const yOf = (v: number) => padT + ((maxV - v) / span) * innerH;

    const pathD = series
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(p.erp).toFixed(1)}`)
      .join(' ');
    const areaD = `${pathD} L ${xOf(series.length - 1).toFixed(1)} ${(padT + innerH).toFixed(1)} L ${padL} ${(padT + innerH).toFixed(1)} Z`;

    const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => minV + span * t);
    const xTicks = [0, Math.floor((series.length - 1) * 0.33), Math.floor((series.length - 1) * 0.66), series.length - 1]
      .filter((v, idx, arr) => v >= 0 && arr.indexOf(v) === idx);

    return { W, H, padL, padR, padT, padB, innerW, innerH, xOf, yOf, pathD, areaD, ticks, xTicks };
  }, [series, erp.mean, erp.plus1, erp.minus1]);

  if (!chart) {
    return <div className="empty-inline">暂无 ERP 历史序列</div>;
  }

  const activePt = hoverIdx !== null ? series[hoverIdx] : series[series.length - 1];

  return (
    <div className="chart-block">
      <div className="chart-legend-row">
        <div className="chart-active-readout">
          <span className="mono">{activePt.d}</span>
          <span>ERP <strong className="mono">{(activePt.erp * 100).toFixed(2)}%</strong></span>
          <span>沪深300 PE <strong className="mono">{activePt.pe.toFixed(2)}</strong></span>
          <span>10Y国债 <strong className="mono">{activePt.cn10y.toFixed(2)}%</strong></span>
        </div>
        <div className="legend-chips">
          <span><i className="dot dot-blue" />ERP曲线</span>
          <span><i className="dash dash-green" />+1σ 机会</span>
          <span><i className="dash dash-gray" />均值</span>
          <span><i className="dash dash-orange" />-1σ 偏贵</span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${chart.W} ${chart.H}`}
        className="svg-chart"
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * chart.W;
          const t = (relX - chart.padL) / chart.innerW;
          const idx = Math.max(0, Math.min(series.length - 1, Math.round(t * (series.length - 1))));
          setHoverIdx(idx);
        }}
      >
        <defs>
          <linearGradient id="erpFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0284c7" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#0284c7" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {chart.ticks.map((v, i) => {
          const y = chart.yOf(v);
          return (
            <g key={i}>
              <line x1={chart.padL} y1={y} x2={chart.W - chart.padR} y2={y} stroke="#e2e8f0" strokeWidth="1" />
              <text x={chart.padL - 8} y={y + 3.5} textAnchor="end" fontSize="10" fill="#64748b">
                {(v * 100).toFixed(1)}%
              </text>
            </g>
          );
        })}

        {/* Mean & +/- 1 std */}
        <line x1={chart.padL} y1={chart.yOf(erp.plus1)} x2={chart.W - chart.padR} y2={chart.yOf(erp.plus1)} stroke="#16a34a" strokeWidth="1.2" strokeDasharray="4 4" />
        <line x1={chart.padL} y1={chart.yOf(erp.mean)} x2={chart.W - chart.padR} y2={chart.yOf(erp.mean)} stroke="#64748b" strokeWidth="1.1" strokeDasharray="3 3" />
        <line x1={chart.padL} y1={chart.yOf(erp.minus1)} x2={chart.W - chart.padR} y2={chart.yOf(erp.minus1)} stroke="#ea580c" strokeWidth="1.2" strokeDasharray="4 4" />

        <path d={chart.areaD} fill="url(#erpFill)" />
        <path d={chart.pathD} fill="none" stroke="#0284c7" strokeWidth="2" strokeLinejoin="round" />

        {chart.xTicks.map((idx) => (
          <text
            key={idx}
            x={chart.xOf(idx)}
            y={chart.H - 8}
            textAnchor={idx === 0 ? 'start' : idx === series.length - 1 ? 'end' : 'middle'}
            fontSize="10"
            fill="#64748b"
          >
            {series[idx].d.slice(0, 7)}
          </text>
        ))}

        {hoverIdx !== null && (
          <g>
            <line
              x1={chart.xOf(hoverIdx)}
              y1={chart.padT}
              x2={chart.xOf(hoverIdx)}
              y2={chart.padT + chart.innerH}
              stroke="#0f172a"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
            <circle
              cx={chart.xOf(hoverIdx)}
              cy={chart.yOf(series[hoverIdx].erp)}
              r="4"
              fill="#0284c7"
              stroke="#fff"
              strokeWidth="1.5"
            />
          </g>
        )}
      </svg>
    </div>
  );
}

function MarginSparkline({ series }: { series: MarketSnapshot['margin']['series'] }) {
  if (series.length < 2) return null;
  const W = 220;
  const H = 56;
  const vals = series.map((p) => p.bal_yi);
  const minV = Math.min(...vals);
  const maxV = Math.max(...vals);
  const span = Math.max(1, maxV - minV);
  const pts = series
    .map((p, i) => {
      const x = (i / (series.length - 1)) * W;
      const y = 6 + ((maxV - p.bal_yi) / span) * (H - 12);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="sparkline" aria-label="两市融资融券余额近60日走势">
      <polyline points={pts} fill="none" stroke="#0f766e" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

export function ThermometerTab({ snapshot }: Props) {
  const { thermometer, erp, treasury, breadth, margin } = snapshot;
  const accent = toneColor(thermometer.tone);

  const totalBreadth = Math.max(1, breadth.up_count + breadth.down_count + breadth.flat_count);
  const upPct = (breadth.up_count / totalBreadth) * 100;
  const flatPct = (breadth.flat_count / totalBreadth) * 100;
  const downPct = (breadth.down_count / totalBreadth) * 100;

  return (
    <div className="tab-stack">
      {/* Row 1: Hero Thermometer + 5 Factor Breakdown */}
      <section className="grid-hero">
        <div className="card hero-gauge-card">
          <div className="card-head">
            <div>
              <h2>A股综合温度计</h2>
              <p className="card-sub">5 因子公开客观加权 · 0° 极寒 — 100° 过热</p>
            </div>
            <span className="regime-badge" style={{ background: `${accent}18`, color: accent, borderColor: `${accent}40` }}>
              {thermometer.regime}
            </span>
          </div>
          <GaugeSvg temp={thermometer.temperature} tone={thermometer.tone} regime={thermometer.regime} />
          <p className="guidance-box">{thermometer.guidance}</p>
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <h2>温度计 5 大因子拆解</h2>
              <p className="card-sub">透明权重计算，拒绝黑盒情绪打分</p>
            </div>
          </div>
          <div className="factor-list">
            {thermometer.factors.map((f) => {
              const c = tempColor(f.score);
              return (
                <div className="factor-item" key={f.id}>
                  <div className="factor-top">
                    <div className="factor-title">
                      <strong>{f.label}</strong>
                      <span className="weight-tag">权重 {Math.round(f.weight * 100)}%</span>
                    </div>
                    <span className="factor-score mono" style={{ color: c }}>
                      {f.score.toFixed(1)}°
                    </span>
                  </div>
                  <div className="bar-track">
                    <div className="bar-fill" style={{ width: `${Math.max(2, Math.min(100, f.score))}%`, background: c }} />
                  </div>
                  <div className="factor-meta">
                    <span>{f.raw_text}</span>
                    <span className="muted-sm">{f.desc}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Row 2: ERP History + Treasury Curve */}
      <section className="grid-erp">
        <div className="card">
          <div className="card-head">
            <div>
              <h2>股债性价比 (ERP) 5 年走势</h2>
              <p className="card-sub">ERP = 1 / 沪深300 PE-TTM − 10年期国债收益率（越高说明股票越便宜）</p>
            </div>
            <div className="erp-summary-pill">
              <span className="mono erp-big">{(erp.current * 100).toFixed(2)}%</span>
              <span className="muted-sm">历史分位 {Math.round(erp.percentile * 100)}%</span>
            </div>
          </div>
          <ErpChart erp={erp} />
        </div>

        <div className="card treasury-card">
          <div className="card-head">
            <div>
              <h2>无风险利率锚</h2>
              <p className="card-sub">中债 / 美债关键期限 ({treasury.date || snapshot.meta.latest_trade_date})</p>
            </div>
          </div>
          <div className="kpi-mini-grid">
            <div className="kpi-mini">
              <span className="kpi-label">CN 2Y</span>
              <strong className="mono">{fmtPctPoint(treasury.cn2y)}</strong>
            </div>
            <div className="kpi-mini">
              <span className="kpi-label">CN 5Y</span>
              <strong className="mono">{fmtPctPoint(treasury.cn5y)}</strong>
            </div>
            <div className="kpi-mini kpi-highlight">
              <span className="kpi-label">CN 10Y</span>
              <strong className="mono">{fmtPctPoint(treasury.cn10y)}</strong>
            </div>
            <div className="kpi-mini">
              <span className="kpi-label">CN 30Y</span>
              <strong className="mono">{fmtPctPoint(treasury.cn30y)}</strong>
            </div>
            <div className="kpi-mini">
              <span className="kpi-label">US 10Y</span>
              <strong className="mono">{fmtPctPoint(treasury.us10y)}</strong>
            </div>
            <div className="kpi-mini">
              <span className="kpi-label">沪深300盈利收益率</span>
              <strong className="mono">{fmtPct(erp.earnings_yield)}</strong>
            </div>
          </div>
          <div className="erp-stats-strip">
            <div>
              <span>5Y 均值</span>
              <strong className="mono">{(erp.mean * 100).toFixed(2)}%</strong>
            </div>
            <div>
              <span>+1σ 机会区</span>
              <strong className="mono up">{(erp.plus1 * 100).toFixed(2)}%</strong>
            </div>
            <div>
              <span>−1σ 偏贵区</span>
              <strong className="mono down">{(erp.minus1 * 100).toFixed(2)}%</strong>
            </div>
          </div>
        </div>
      </section>

      {/* Row 3: Breadth & Sentiment Cards */}
      <section className="sentiment-grid">
        <div className="card">
          <div className="card-head compact">
            <h3>全A涨跌广度</h3>
            <span className="muted-sm">共 {breadth.total_stocks} 只</span>
          </div>
          <div className="breadth-nums">
            <span className="up mono">涨 {breadth.up_count}</span>
            <span className="flat mono">平 {breadth.flat_count}</span>
            <span className="down mono">跌 {breadth.down_count}</span>
          </div>
          <div className="breadth-bar" role="img" aria-label={`涨 ${breadth.up_count} 平 ${breadth.flat_count} 跌 ${breadth.down_count}`}>
            <div className="bb-up" style={{ width: `${upPct}%` }} />
            <div className="bb-flat" style={{ width: `${flatPct}%` }} />
            <div className="bb-down" style={{ width: `${downPct}%` }} />
          </div>
          <div className="card-foot-row">
            <span>上涨占比 <strong className="mono">{upPct.toFixed(1)}%</strong></span>
            <span>涨停 <strong className="up mono">{breadth.limit_up}</strong> / 跌停 <strong className="down mono">{breadth.limit_down}</strong></span>
          </div>
        </div>

        <div className="card">
          <div className="card-head compact">
            <h3>成交额与全市场估值</h3>
          </div>
          <div className="stat-big mono">{fmtYi(breadth.turnover_yi)}</div>
          <p className="muted-sm">全A当日合计成交额（含沪深主板、创业板、科创板）</p>
          <div className="card-foot-row split">
            <div>
              <span className="muted-sm">中位数 PE-TTM</span>
              <strong className="mono">{fmtNum(breadth.median_pe_ttm, 1)}</strong>
            </div>
            <div>
              <span className="muted-sm">破净股数 (PB&lt;1)</span>
              <strong className="mono">{breadth.broken_net_count} ({(breadth.broken_net_ratio * 100).toFixed(1)}%)</strong>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-head compact">
            <h3>两市融资融券</h3>
            <span className="muted-sm">{margin.date}</span>
          </div>
          <div className="margin-top-row">
            <div>
              <div className="stat-big mono">{fmtYi(margin.balance_yi)}</div>
              <p className="muted-sm">
                占流通市值 <strong className="mono">{margin.ratio_pct_raw.toFixed(2)}%</strong> · 1Y分位{' '}
                <strong className="mono">{Math.round(margin.ratio_pct * 100)}%</strong>
              </p>
            </div>
            <MarginSparkline series={margin.series} />
          </div>
          <div className="card-foot-row">
            <span>近5日融资净买入</span>
            <strong className={`mono ${margin.chg_5d_yi >= 0 ? 'up' : 'down'}`}>
              {fmtYiSigned(margin.chg_5d_yi)}
            </strong>
          </div>
        </div>
      </section>
    </div>
  );
}
