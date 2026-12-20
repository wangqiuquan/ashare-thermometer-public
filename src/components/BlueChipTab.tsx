import React, { useMemo, useRef, useState } from 'react';
import type { StockItem, StockStyle } from '../types';
import { chgClass, fmtNum, fmtPct, fmtYi, tempColor } from '../format';

interface Props {
  stocks: StockItem[];
  favorites: Set<string>;
  onToggleFav: (code: string) => void;
}

type StyleFilter = 'all' | StockStyle;
type SortKey = 'ref_score' | 'pe_5y_pct' | 'pb_5y_pct' | 'ann_roe' | 'market_cap_yi' | 'change_1d';

const TAG_FILTERS = ['5年低估', '高ROE', '营收利润双增', '低负债稳健', '我的收藏'] as const;

function PeChannelChart({ stock }: { stock: StockItem }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const pts = stock.val_series.filter((p) => p.pe !== null && p.pe > 0 && p.pe < 200);

  const chart = useMemo(() => {
    if (pts.length < 2) return null;
    const W = 620;
    const H = 200;
    const padL = 42;
    const padR = 16;
    const padT = 16;
    const padB = 26;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;
    const allVals = [...pts.map((p) => p.pe as number), stock.pe_bands.p20, stock.pe_bands.p50, stock.pe_bands.p80];
    const minV = Math.max(0, Math.min(...allVals) * 0.9);
    const maxV = Math.max(...allVals) * 1.08;
    const span = Math.max(1, maxV - minV);
    const xOf = (i: number) => padL + (i / (pts.length - 1)) * innerW;
    const yOf = (v: number) => padT + ((maxV - v) / span) * innerH;
    const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(p.pe as number).toFixed(1)}`).join(' ');
    const yTicks = [0, 0.33, 0.66, 1].map((t) => minV + t * span);
    const xTicks = [0, Math.floor(pts.length * 0.5), pts.length - 1];
    return { W, H, padL, padR, padT, innerW, innerH, xOf, yOf, lineD, yTicks, xTicks };
  }, [pts, stock.pe_bands]);

  if (!chart) return <div className="empty-inline">该标的暂无足够 5 年正 PE 通道数据</div>;
  const active = hoverIdx !== null ? pts[hoverIdx] : pts[pts.length - 1];

  return (
    <div className="chart-block">
      <div className="chart-legend-row">
        <div className="chart-active-readout">
          <span className="mono">{active.d}</span>
          <span>PE <strong className="mono">{fmtNum(active.pe, 2)}</strong></span>
          <span>股价 <strong className="mono">¥{fmtNum(active.px, 2)}</strong></span>
          <span>PB <strong className="mono">{fmtNum(active.pb, 2)}</strong></span>
        </div>
        <div className="legend-chips">
          <span><i className="dash dash-green" />20%({stock.pe_bands.p20})</span>
          <span><i className="dash dash-gray" />50%({stock.pe_bands.p50})</span>
          <span><i className="dash dash-orange" />80%({stock.pe_bands.p80})</span>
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
          const idx = Math.max(0, Math.min(pts.length - 1, Math.round(t * (pts.length - 1))));
          setHoverIdx(idx);
        }}
      >
        {/* P20-P80 neutral channel band */}
        <rect
          x={chart.padL}
          y={chart.yOf(stock.pe_bands.p80)}
          width={chart.innerW}
          height={Math.max(0, chart.yOf(stock.pe_bands.p20) - chart.yOf(stock.pe_bands.p80))}
          fill="#f1f5f9"
        />

        {chart.yTicks.map((v, i) => (
          <g key={i}>
            <line x1={chart.padL} y1={chart.yOf(v)} x2={chart.W - chart.padR} y2={chart.yOf(v)} stroke="#e2e8f0" strokeWidth="1" />
            <text x={chart.padL - 6} y={chart.yOf(v) + 3.5} textAnchor="end" fontSize="10" fill="#64748b">
              {v.toFixed(0)}
            </text>
          </g>
        ))}

        <line x1={chart.padL} y1={chart.yOf(stock.pe_bands.p80)} x2={chart.W - chart.padR} y2={chart.yOf(stock.pe_bands.p80)} stroke="#ea580c" strokeDasharray="4 4" strokeWidth="1.2" />
        <line x1={chart.padL} y1={chart.yOf(stock.pe_bands.p50)} x2={chart.W - chart.padR} y2={chart.yOf(stock.pe_bands.p50)} stroke="#64748b" strokeDasharray="3 3" strokeWidth="1" />
        <line x1={chart.padL} y1={chart.yOf(stock.pe_bands.p20)} x2={chart.W - chart.padR} y2={chart.yOf(stock.pe_bands.p20)} stroke="#16a34a" strokeDasharray="4 4" strokeWidth="1.2" />

        <path d={chart.lineD} fill="none" stroke="#0f172a" strokeWidth="2" strokeLinejoin="round" />

        {chart.xTicks.map((idx) => (
          <text
            key={idx}
            x={chart.xOf(idx)}
            y={chart.H - 6}
            textAnchor={idx === 0 ? 'start' : idx === pts.length - 1 ? 'end' : 'middle'}
            fontSize="10"
            fill="#64748b"
          >
            {pts[idx].d.slice(0, 7)}
          </text>
        ))}

        {hoverIdx !== null && (
          <g>
            <line
              x1={chart.xOf(hoverIdx)}
              y1={chart.padT}
              x2={chart.xOf(hoverIdx)}
              y2={chart.padT + chart.innerH}
              stroke="#0284c7"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
            <circle
              cx={chart.xOf(hoverIdx)}
              cy={chart.yOf(pts[hoverIdx].pe as number)}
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

function RevenueProfitChart({ stock }: { stock: StockItem }) {
  const periods = [...stock.financials].slice(0, 6).reverse();
  if (!periods.length) return <div className="empty-inline">暂无财报数据</div>;

  const W = 620;
  const H = 190;
  const padL = 48;
  const padR = 16;
  const padT = 22;
  const padB = 34;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const maxVal = Math.max(
    1,
    ...periods.map((p) => Math.max(p.revenue_yi || 0, Math.abs(p.profit_yi || 0))),
  ) * 1.15;
  const slotW = innerW / periods.length;
  const barW = Math.min(26, slotW * 0.34);

  return (
    <div className="chart-block">
      <div className="chart-legend-row">
        <span className="muted-sm">单位：亿元人民币（按报告期累计）</span>
        <div className="legend-chips">
          <span><i className="swatch swatch-blue" />营业收入</span>
          <span><i className="swatch swatch-amber" />归母净利润</span>
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="svg-chart">
        {[0, 0.5, 1].map((t) => {
          const y = padT + (1 - t) * innerH;
          const val = maxVal * t;
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#e2e8f0" strokeWidth="1" />
              <text x={padL - 6} y={y + 3.5} textAnchor="end" fontSize="10" fill="#64748b">
                {val >= 10000 ? `${(val / 10000).toFixed(1)}万` : val.toFixed(0)}
              </text>
            </g>
          );
        })}

        {periods.map((p, i) => {
          const cx = padL + i * slotW + slotW / 2;
          const revH = Math.max(1, ((p.revenue_yi || 0) / maxVal) * innerH);
          const profH = Math.max(1, ((Math.max(0, p.profit_yi || 0)) / maxVal) * innerH);
          return (
            <g key={p.report_date}>
              <rect x={cx - barW - 2} y={padT + innerH - revH} width={barW} height={revH} rx="3" fill="#0284c7" />
              <rect x={cx + 2} y={padT + innerH - profH} width={barW} height={profH} rx="3" fill="#f59e0b" />
              <text x={cx} y={H - 14} textAnchor="middle" fontSize="10" fill="#475569">
                {p.period.replace('20', "'")}
              </text>
              {p.profit_yoy !== null && (
                <text
                  x={cx}
                  y={H - 2}
                  textAnchor="middle"
                  fontSize="9"
                  fill={p.profit_yoy >= 0 ? '#dc2626' : '#16a34a'}
                >
                  利{p.profit_yoy >= 0 ? '+' : ''}{(p.profit_yoy * 100).toFixed(0)}%
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function BlueChipTab({ stocks, favorites, onToggleFav }: Props) {
  const [styleFilter, setStyleFilter] = useState<StyleFilter>('all');
  const [sector, setSector] = useState<string>('全部行业');
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('ref_score');
  const [selectedCode, setSelectedCode] = useState<string | null>(() => stocks[0]?.code ?? null);
  const detailRef = useRef<HTMLDivElement | null>(null);

  const sectors = useMemo(() => {
    const s = new Set<string>();
    stocks.forEach((st) => s.add(st.sector));
    return ['全部行业', ...Array.from(s)];
  }, [stocks]);

  const blueCount = useMemo(() => stocks.filter((s) => s.style === 'blue_chip').length, [stocks]);
  const whiteCount = stocks.length - blueCount;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = stocks.filter((st) => {
      if (styleFilter !== 'all' && st.style !== styleFilter) return false;
      if (sector !== '全部行业' && st.sector !== sector) return false;
      if (tagFilter === '我的收藏' && !favorites.has(st.code)) return false;
      if (tagFilter && tagFilter !== '我的收藏' && !st.tags.includes(tagFilter)) return false;
      if (q && !st.name.toLowerCase().includes(q) && !st.code.toLowerCase().includes(q) && !st.sector.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
    const asc = sortKey === 'pe_5y_pct' || sortKey === 'pb_5y_pct';
    const val = (st: StockItem) => {
      const x = st[sortKey];
      if (x === null || x === undefined || !Number.isFinite(x)) return asc ? 9999 : -9999;
      return x;
    };
    list.sort((a, b) => (asc ? val(a) - val(b) : val(b) - val(a)));
    return list;
  }, [stocks, styleFilter, sector, tagFilter, query, sortKey, favorites]);

  const selected = useMemo(
    () => stocks.find((s) => s.code === selectedCode) ?? filtered[0] ?? null,
    [stocks, selectedCode, filtered],
  );

  const onSelect = (code: string) => {
    setSelectedCode(code);
    if (window.innerWidth <= 960 && detailRef.current) {
      setTimeout(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    }
  };

  return (
    <div className="tab-stack">
      <section className="card filter-panel">
        <div className="toolbar">
          <div className="chip-group">
            <button
              type="button"
              className={`chip-btn ${styleFilter === 'all' ? 'active' : ''}`}
              onClick={() => setStyleFilter('all')}
            >
              全部 ({stocks.length})
            </button>
            <button
              type="button"
              className={`chip-btn ${styleFilter === 'blue_chip' ? 'active' : ''}`}
              onClick={() => setStyleFilter('blue_chip')}
            >
              稳健蓝筹 ({blueCount})
            </button>
            <button
              type="button"
              className={`chip-btn ${styleFilter === 'white_horse' ? 'active' : ''}`}
              onClick={() => setStyleFilter('white_horse')}
            >
              核心白马 ({whiteCount})
            </button>
          </div>

          <div className="toolbar-right">
            <input
              type="search"
              className="search-input"
              placeholder="搜索名称/代码/行业..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              className="select-input"
              value={sector}
              onChange={(e) => setSector(e.target.value)}
              aria-label="行业筛选"
            >
              {sectors.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <select
              className="select-input"
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as SortKey)}
              aria-label="排序方式"
            >
              <option value="ref_score">参考分 高→低</option>
              <option value="pe_5y_pct">5Y PE分位 低→高</option>
              <option value="pb_5y_pct">5Y PB分位 低→高</option>
              <option value="ann_roe">年化ROE 高→低</option>
              <option value="market_cap_yi">总市值 高→低</option>
              <option value="change_1d">日涨跌 高→低</option>
            </select>
          </div>
        </div>

        <div className="tag-filter-row">
          <span className="muted-sm">快捷标签：</span>
          {TAG_FILTERS.map((t) => (
            <button
              key={t}
              type="button"
              className={`tag-btn ${tagFilter === t ? 'active' : ''}`}
              onClick={() => setTagFilter(tagFilter === t ? null : t)}
            >
              {t === '我的收藏' ? `★ ${t} (${favorites.size})` : t}
            </button>
          ))}
        </div>
      </section>

      <div className="stocks-layout">
        {/* Left: Compact list */}
        <div className="card stock-list-card">
          <div className="list-head">
            <span>筛选结果 {filtered.length} 只</span>
            <span className="muted-sm">点击查看5年PE通道与财报</span>
          </div>
          <div className="stock-list">
            {filtered.map((st) => {
              const latestFin = st.financials[0];
              const isSel = selected?.code === st.code;
              const isFav = favorites.has(st.code);
              const peP = st.pe_5y_pct !== null ? st.pe_5y_pct * 100 : null;
              return (
                <button
                  key={st.code}
                  type="button"
                  className={`stock-row-btn ${isSel ? 'selected' : ''}`}
                  onClick={() => onSelect(st.code)}
                >
                  <div className="srb-top">
                    <div className="srb-name">
                      <strong>{st.name}</strong>
                      <span className="mono muted-sm">{st.code}</span>
                      <span className={`style-pill ${st.style}`}>
                        {st.style === 'blue_chip' ? '蓝筹' : '白马'}
                      </span>
                      {isFav && <span className="fav-dot" aria-label="已收藏">★</span>}
                    </div>
                    <div className="srb-price">
                      <span className="mono">¥{st.price.toFixed(2)}</span>
                      <span className={`mono ${chgClass(st.change_1d)}`}>
                        {fmtPct(st.change_1d, 2, true)}
                      </span>
                    </div>
                  </div>
                  <div className="srb-metrics">
                    <span>PE <strong className="mono">{fmtNum(st.pe_ttm, 1)}</strong></span>
                    <span style={{ color: tempColor(peP) }}>
                      分位 <strong className="mono">{peP !== null ? `${peP.toFixed(0)}%` : '—'}</strong>
                    </span>
                    <span>ROE <strong className="mono">{fmtPct(st.ann_roe, 1)}</strong></span>
                    <span>利YoY <strong className={`mono ${chgClass(latestFin?.profit_yoy)}`}>{fmtPct(latestFin?.profit_yoy, 1, true)}</strong></span>
                    <span className="score-pill mono">{st.ref_score.toFixed(0)}分</span>
                  </div>
                </button>
              );
            })}
            {filtered.length === 0 && (
              <div className="empty-inline">没有符合筛选条件的标的</div>
            )}
          </div>
        </div>

        {/* Right: Detail Panel */}
        <div className="stock-detail-col" ref={detailRef}>
          {selected ? (
            <div className="tab-stack">
              <section className="card detail-head-card">
                <div className="detail-title-row">
                  <div>
                    <div className="detail-name-line">
                      <h2>{selected.name}</h2>
                      <span className="mono muted-sm">{selected.exch}.{selected.code}</span>
                      <span className={`style-pill ${selected.style}`}>
                        {selected.style === 'blue_chip' ? '稳健蓝筹' : '核心白马'}
                      </span>
                      <span className="sector-pill">{selected.sector}</span>
                    </div>
                    <div className="detail-tags">
                      {selected.tags.map((tg) => (
                        <span key={tg} className="info-tag">{tg}</span>
                      ))}
                    </div>
                  </div>

                  <div className="detail-price-box">
                    <div className="detail-price mono">¥{selected.price.toFixed(2)}</div>
                    <div className={`mono ${chgClass(selected.change_1d)}`}>
                      {fmtPct(selected.change_1d, 2, true)} · {selected.date}
                    </div>
                    <button
                      type="button"
                      className={`fav-btn ${favorites.has(selected.code) ? 'active' : ''}`}
                      onClick={() => onToggleFav(selected.code)}
                    >
                      {favorites.has(selected.code) ? '★ 已收藏' : '☆ 加入收藏'}
                    </button>
                  </div>
                </div>

                <div className="detail-kpi-grid">
                  <div className="dkpi">
                    <span>总市值</span>
                    <strong className="mono">{fmtYi(selected.market_cap_yi)}</strong>
                  </div>
                  <div className="dkpi">
                    <span>PE-TTM (5Y分位)</span>
                    <strong className="mono">
                      {fmtNum(selected.pe_ttm, 2)}{' '}
                      <small style={{ color: tempColor(selected.pe_5y_pct !== null ? selected.pe_5y_pct * 100 : null) }}>
                        ({selected.pe_5y_pct !== null ? `${(selected.pe_5y_pct * 100).toFixed(0)}%` : '—'})
                      </small>
                    </strong>
                  </div>
                  <div className="dkpi">
                    <span>PB-MRQ (5Y分位)</span>
                    <strong className="mono">
                      {fmtNum(selected.pb_mrq, 2)}{' '}
                      <small style={{ color: tempColor(selected.pb_5y_pct !== null ? selected.pb_5y_pct * 100 : null) }}>
                        ({selected.pb_5y_pct !== null ? `${(selected.pb_5y_pct * 100).toFixed(0)}%` : '—'})
                      </small>
                    </strong>
                  </div>
                  <div className="dkpi">
                    <span>PS / PCF</span>
                    <strong className="mono">
                      {fmtNum(selected.ps_ttm, 1)} / {fmtNum(selected.pcf_ttm, 1)}
                    </strong>
                  </div>
                  <div className="dkpi">
                    <span>年化ROE</span>
                    <strong className="mono">{fmtPct(selected.ann_roe, 1)}</strong>
                  </div>
                  <div className="dkpi dkpi-score">
                    <span>参考综合分</span>
                    <strong className="mono">{selected.ref_score.toFixed(1)}</strong>
                  </div>
                </div>
              </section>

              <section className="card">
                <div className="card-head compact">
                  <h3>5 年 PE-TTM 估值通道</h3>
                  <span className="muted-sm">阴影为 20%–80% 历史常态区间</span>
                </div>
                <PeChannelChart stock={selected} />
              </section>

              <section className="card">
                <div className="card-head compact">
                  <h3>近 6 期营收与归母净利润</h3>
                  <span className="muted-sm">柱状累计值 + 净利润同比</span>
                </div>
                <RevenueProfitChart stock={selected} />
              </section>

              <section className="card">
                <div className="card-head compact">
                  <h3>近 8 期核心财报摘要</h3>
                  <span className="muted-sm">来源：东方财富 F10</span>
                </div>
                <div className="table-scroll">
                  <table className="data-table compact-table">
                    <thead>
                      <tr>
                        <th>报告期</th>
                        <th className="num">营收(亿)</th>
                        <th className="num">营收YoY</th>
                        <th className="num">净利(亿)</th>
                        <th className="num">净利YoY</th>
                        <th className="num">ROE</th>
                        <th className="num">毛利率</th>
                        <th className="num">净利率</th>
                        <th className="num">负债率</th>
                        <th className="num">EPS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selected.financials.map((f) => (
                        <tr key={f.report_date}>
                          <td className="mono"><strong>{f.period}</strong></td>
                          <td className="num mono">{fmtNum(f.revenue_yi, 1)}</td>
                          <td className={`num mono ${chgClass(f.revenue_yoy)}`}>{fmtPct(f.revenue_yoy, 1, true)}</td>
                          <td className="num mono">{fmtNum(f.profit_yi, 1)}</td>
                          <td className={`num mono ${chgClass(f.profit_yoy)}`}>{fmtPct(f.profit_yoy, 1, true)}</td>
                          <td className="num mono">{fmtPct(f.roe, 1)}</td>
                          <td className="num mono">{fmtPct(f.gross_margin, 1)}</td>
                          <td className="num mono">{fmtPct(f.net_margin, 1)}</td>
                          <td className="num mono">{fmtPct(f.debt_ratio, 1)}</td>
                          <td className="num mono">{fmtNum(f.eps, 2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          ) : (
            <div className="card empty-inline">请从左侧选择一只蓝筹或白马股查看详情</div>
          )}
        </div>
      </div>
    </div>
  );
}
