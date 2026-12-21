import React, { useMemo, useState } from 'react';
import type { MarketSnapshot } from '../types';
import { fmtNum, fmtPct, fmtPctPoint, fmtYi, fmtYiSigned, tempColor, toneColor } from '../format';

interface Props {
  snapshot: MarketSnapshot;
  onOpenGuide: () => void;
}

const GLOSSARY_ITEMS = [
  {
    term: '温度计（0°–100°）',
    plain: '把整个 A 股市场想象成商场打折：0–20° 是「全场清仓甩卖」（极寒，最便宜），20–40° 是「换季打七折」（偏冷，适合慢慢挑），40–60° 是「正常原价」（均衡），60–80° 是「排队涨价」（偏热），80° 以上是「人人疯抢」（过热，小心接盘）。',
  },
  {
    term: 'PE（市盈率）和分位',
    plain: 'PE 就是「按现在赚的钱，几年能回本」。PE=13 代表约 13 年回本。比 PE 本身更重要的是「历史分位」：比如分位 30%，意思是在过去很多年里，有 70% 的时间都比今天贵，今天算便宜！',
  },
  {
    term: 'PB（市净率）与破净',
    plain: 'PB = 股价 ÷ 公司净资产（家底）。PB 小于 1 叫「破净」，意思就是卖公司股价还不如把公司拆了卖净资产值钱。破净股越多，说明市场越悲观、越冷。',
  },
  {
    term: '股债性价比（ERP）',
    plain: '回答一个超简单的问题：「钱放股票里划算，还是买国债躺平划算？」数字越大，说明股票比国债划算很多（通常大于 5% 算比较有吸引力）。',
  },
  {
    term: '两市融资融券余额',
    plain: '可以理解为「借钱炒股的钱」有多少。大家越亢奋、越敢借钱买股票，这个数字越高（市场容易偏热）；数字在低位说明没人敢借钱，市场偏冷静。',
  },
  {
    term: '均线趋势（20/60/250）',
    plain: '就是近 1 个月 / 1 个季度 / 1 年大家的平均买入价。价格在均线上方（红）说明短期趋势偏强；在下方（绿）说明多数人浮亏，情绪偏弱，但对定投反而是买在便宜区间。',
  },
];

function GaugeSvg({ temp, tone, regime }: { temp: number; tone: MarketSnapshot['thermometer']['tone']; regime: string }) {
  const clamped = Math.max(0, Math.min(100, temp));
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

        <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="#0f172a" strokeWidth="3.5" strokeLinecap="round" />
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

    const vals = [...series.map((p) => p.erp), erp.plus1, erp.minus1, erp.mean];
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

  if (!chart) return <div className="empty-inline">暂无 ERP 历史序列</div>;
  const activePt = hoverIdx !== null ? series[hoverIdx] : series[series.length - 1];

  return (
    <div className="chart-block">
      <div className="chart-legend-row">
        <div className="chart-active-readout">
          <span className="mono">{activePt.d}</span>
          <span>性价比 <strong className="mono">{(activePt.erp * 100).toFixed(2)}%</strong></span>
          <span>沪深300 PE <strong className="mono">{activePt.pe.toFixed(2)}</strong></span>
          <span>10Y国债 <strong className="mono">{activePt.cn10y.toFixed(2)}%</strong></span>
        </div>
        <div className="legend-chips">
          <span><i className="dot dot-blue" />历史曲线</span>
          <span><i className="dash dash-green" />+1σ 很划算</span>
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

function plainVerdict(temp: number, erpPct: number, cn10y: number | null | undefined) {
  if (temp < 20) {
    return {
      headline: '全场打大折：别人恐慌时，反而适合慢慢买',
      positionRef: '参考股票仓位 75%–85%（分批建仓，留足现金心态稳）',
      erpSentence: `买沪深300的潜在盈利收益率比 10 年期国债（${cn10y ? cn10y.toFixed(2) : '—'}%）高出 ${(erpPct).toFixed(2)}%，股票性价比极高。`,
    };
  }
  if (temp < 40) {
    return {
      headline: '市场在「打折区间」：不用慌，适合按计划分批攒好资产',
      positionRef: '参考股票仓位 60%–75%（稳健者优先红利/宽基，切忌一次性梭哈）',
      erpSentence: `买沪深300每年潜在盈利回报比存 10 年期国债（${cn10y ? cn10y.toFixed(2) : '—'}%）多出约 ${(erpPct).toFixed(2)}%，放 3–5 年看股票明显更划算。`,
    };
  }
  if (temp < 60) {
    return {
      headline: '市场处于「正常原价」：不贵不便宜，安心拿着好资产即可',
      positionRef: '参考股票仓位 50%–65%（正常定投，做好股债平衡）',
      erpSentence: `股票相对国债（${cn10y ? cn10y.toFixed(2) : '—'}%）仍有 ${(erpPct).toFixed(2)}% 的风险补偿，处于历史中枢。`,
    };
  }
  if (temp < 80) {
    return {
      headline: '市场开始「排队涨价」：已经赚钱的别太贪，新手别盲目追高',
      positionRef: '参考股票仓位 35%–50%（可逐步兑现高估热门方向）',
      erpSentence: `股债差缩小到 ${(erpPct).toFixed(2)}%，股票安全垫变薄，需要多一分谨慎。`,
    };
  }
  return {
    headline: '人人都在讨论股市：极度拥挤过热，安全第一',
    positionRef: '参考股票仓位 20%–35%（分批止盈锁定利润）',
    erpSentence: `股债性价比仅 ${(erpPct).toFixed(2)}%，股票相对国债已偏贵。`,
  };
}

export function ThermometerTab({ snapshot, onOpenGuide }: Props) {
  const { thermometer, erp, treasury, breadth, margin } = snapshot;
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const accent = toneColor(thermometer.tone);
  const verdict = plainVerdict(thermometer.temperature, erp.current * 100, treasury.cn10y);

  const totalBreadth = Math.max(1, breadth.up_count + breadth.down_count + breadth.flat_count);
  const upPct = (breadth.up_count / totalBreadth) * 100;
  const flatPct = (breadth.flat_count / totalBreadth) * 100;
  const downPct = (breadth.down_count / totalBreadth) * 100;

  return (
    <div className="tab-stack">
      {/* Row 0: 10-Second Plain-Chinese Verdict */}
      <section className="card verdict-banner" style={{ borderLeftColor: accent }}>
        <div className="verdict-top">
          <div>
            <span className="verdict-kicker">10 秒看懂今天 A 股</span>
            <h2 className="verdict-title">{verdict.headline}</h2>
            <p className="verdict-body">
              当前温度 <strong className="mono" style={{ color: accent }}>{thermometer.temperature.toFixed(1)}°（{thermometer.regime}）</strong>。
              {verdict.erpSentence}
            </p>
            <div className="verdict-chips">
              <span className="verdict-chip">{verdict.positionRef}</span>
              <span className="verdict-chip subtle">
                今天 {breadth.up_count} 只上涨 / {breadth.down_count} 只下跌（{upPct >= 50 ? '情绪偏暖' : '多数股在跌，情绪偏冷'}）
              </span>
            </div>
          </div>
          <button type="button" className="btn-outline-guide" onClick={onOpenGuide}>
            看什么是价值投资 →
          </button>
        </div>
      </section>

      {/* Row 1: Hero Thermometer + 5 Factor Breakdown */}
      <section className="grid-hero">
        <div className="card hero-gauge-card">
          <div className="card-head">
            <div>
              <h2>A股综合温度计</h2>
              <p className="card-sub">就像看「打折力度」：温度越低越便宜，越高越疯狂</p>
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
              <h2>为什么是 {thermometer.temperature.toFixed(1)}°？（5 项透明拆解）</h2>
              <p className="card-sub">每一项越低表示越便宜/越冷，越高表示越贵/越热</p>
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
                      <span className="weight-tag">占 {Math.round(f.weight * 100)}%</span>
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
              <h2>股债性价比：现在买股票比买国债划算吗？</h2>
              <p className="card-sub">线越靠上（接近绿线），说明股票比国债划算很多，历史胜率越高</p>
            </div>
            <div className="erp-summary-pill">
              <span className="mono erp-big">{(erp.current * 100).toFixed(2)}%</span>
              <span className="muted-sm">比过去 {Math.round(erp.percentile * 100)}% 的时间都划算</span>
            </div>
          </div>
          <ErpChart erp={erp} />
        </div>

        <div className="card treasury-card">
          <div className="card-head">
            <div>
              <h2>无风险利率（存国债能拿多少）</h2>
              <p className="card-sub">和股票比收益的「基准尺子」（{treasury.date || snapshot.meta.latest_trade_date}）</p>
            </div>
          </div>
          <div className="kpi-mini-grid">
            <div className="kpi-mini">
              <span className="kpi-label">中国 2年国债</span>
              <strong className="mono">{fmtPctPoint(treasury.cn2y)}</strong>
            </div>
            <div className="kpi-mini">
              <span className="kpi-label">中国 5年国债</span>
              <strong className="mono">{fmtPctPoint(treasury.cn5y)}</strong>
            </div>
            <div className="kpi-mini kpi-highlight">
              <span className="kpi-label">中国 10年国债（锚）</span>
              <strong className="mono">{fmtPctPoint(treasury.cn10y)}</strong>
            </div>
            <div className="kpi-mini">
              <span className="kpi-label">中国 30年国债</span>
              <strong className="mono">{fmtPctPoint(treasury.cn30y)}</strong>
            </div>
            <div className="kpi-mini">
              <span className="kpi-label">美国 10年国债</span>
              <strong className="mono">{fmtPctPoint(treasury.us10y)}</strong>
            </div>
            <div className="kpi-mini">
              <span className="kpi-label">沪深300盈利回报</span>
              <strong className="mono">{fmtPct(erp.earnings_yield)}</strong>
            </div>
          </div>
          <div className="erp-stats-strip">
            <div>
              <span>5年平均</span>
              <strong className="mono">{(erp.mean * 100).toFixed(2)}%</strong>
            </div>
            <div>
              <span>很划算线(+1σ)</span>
              <strong className="mono up">{(erp.plus1 * 100).toFixed(2)}%</strong>
            </div>
            <div>
              <span>偏贵线(−1σ)</span>
              <strong className="mono down">{(erp.minus1 * 100).toFixed(2)}%</strong>
            </div>
          </div>
        </div>
      </section>

      {/* Row 3: Breadth & Sentiment Cards */}
      <section className="sentiment-grid">
        <div className="card">
          <div className="card-head compact">
            <h3>今天全市场涨跌（赚钱效应）</h3>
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
          <p className="muted-sm plain-inline-note">
            超过 {upPct >= 50 ? '一半' : '少数'} 股票上涨，{upPct >= 50 ? '短线气氛偏活跃' : '多数人今天可能没赚到钱，市场偏谨慎'}。
          </p>
          <div className="card-foot-row">
            <span>上涨占比 <strong className="mono">{upPct.toFixed(1)}%</strong></span>
            <span>涨停 <strong className="up mono">{breadth.limit_up}</strong> / 跌停 <strong className="down mono">{breadth.limit_down}</strong></span>
          </div>
        </div>

        <div className="card">
          <div className="card-head compact">
            <h3>市场热闹程度与破净</h3>
          </div>
          <div className="stat-big mono">{fmtYi(breadth.turnover_yi)}</div>
          <p className="muted-sm">全 A 股今天合计成交金额（一般 1 万亿以上算活跃，低于 6000 亿算冷清）</p>
          <div className="card-foot-row split">
            <div>
              <span className="muted-sm">中位数PE（回本年限）</span>
              <strong className="mono">{fmtNum(breadth.median_pe_ttm, 1)} 年</strong>
            </div>
            <div>
              <span className="muted-sm">股价低于净资产(破净)</span>
              <strong className="mono">{breadth.broken_net_count} 只 ({(breadth.broken_net_ratio * 100).toFixed(1)}%)</strong>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-head compact">
            <h3>借钱炒股的热度（两融余额）</h3>
            <span className="muted-sm">{margin.date}</span>
          </div>
          <div className="margin-top-row">
            <div>
              <div className="stat-big mono">{fmtYi(margin.balance_yi)}</div>
              <p className="muted-sm">
                占流通市值 <strong className="mono">{margin.ratio_pct_raw.toFixed(2)}%</strong> · 1年分位{' '}
                <strong className="mono">{Math.round(margin.ratio_pct * 100)}%</strong>
              </p>
            </div>
            <MarginSparkline series={margin.series} />
          </div>
          <div className="card-foot-row">
            <span>近5日杠杆资金净流入</span>
            <strong className={`mono ${margin.chg_5d_yi >= 0 ? 'up' : 'down'}`}>
              {fmtYiSigned(margin.chg_5d_yi)}
            </strong>
          </div>
        </div>
      </section>

      {/* Row 4: Collapsible Plain-Chinese Glossary */}
      <section className="card glossary-card">
        <button
          type="button"
          className="glossary-toggle"
          onClick={() => setGlossaryOpen((v) => !v)}
          aria-expanded={glossaryOpen}
        >
          <div>
            <strong>看不懂专业词？点开「指标小白词典」</strong>
            <span className="muted-sm">（用买菜、打折、存钱的大白话，1 分钟看懂温度计、PE、PB、ERP、两融）</span>
          </div>
          <span className="toggle-pill">{glossaryOpen ? '收起 ▲' : '展开 ▼'}</span>
        </button>
        {glossaryOpen && (
          <div className="glossary-grid">
            {GLOSSARY_ITEMS.map((g) => (
              <div key={g.term} className="glossary-item">
                <h4>{g.term}</h4>
                <p>{g.plain}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
