import React, { useMemo, useState } from 'react';
import type { IndexGroup, IndexItem } from '../types';
import { chgClass, evaLabel, fmtNum, fmtPct, tempColor } from '../format';

interface Props {
  indices: IndexItem[];
}

type GroupFilter = 'all' | IndexGroup;
type SortKey = 'pe_pct' | 'pb_pct' | 'dividend_yield' | 'roe' | 'change_1d' | 'change_ytd';

const GROUP_LABELS: { key: GroupFilter; label: string }[] = [
  { key: 'all', label: '全部指数' },
  { key: 'broad', label: '宽基核心' },
  { key: 'dividend_style', label: '红利与风格' },
  { key: 'sector', label: '重点行业' },
  { key: 'hk', label: '港股对照' },
];

const GROUP_NAME_MAP: Record<IndexGroup, string> = {
  broad: '宽基',
  dividend_style: '红利/风格',
  sector: '行业',
  hk: '港股',
};

/** Danjuan sometimes returns decimal ratios (0.032) and sometimes pct points (3.2); normalize cleanly */
function formatDjRatio(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v) || v === 0) return '—';
  const pct = Math.abs(v) < 1 ? v * 100 : v;
  return `${pct.toFixed(2)}%`;
}

function PctBar({ pct }: { pct: number | null }) {
  if (pct === null || !Number.isFinite(pct)) return <span className="muted-sm">—</span>;
  const p = Math.max(0, Math.min(100, pct * 100));
  const c = tempColor(p);
  return (
    <div className="pct-cell">
      <div className="pct-bar-track">
        <div className="pct-bar-fill" style={{ width: `${Math.max(3, p)}%`, background: c }} />
      </div>
      <span className="mono" style={{ color: c }}>
        {p.toFixed(1)}%
      </span>
    </div>
  );
}

function TrendDots({ item }: { item: IndexItem }) {
  const dot = (label: string, val: boolean | null | undefined) => {
    if (val === null || val === undefined) return <span className="tdot tdot-na" title={`${label}: 无数据`}>{label}</span>;
    return (
      <span
        className={`tdot ${val ? 'tdot-up' : 'tdot-down'}`}
        title={`${label}: ${val ? '位于上方' : '位于下方'}`}
      >
        {label}
      </span>
    );
  };
  return (
    <div className="trend-dots">
      {dot('20', item.above_ma20)}
      {dot('60', item.above_ma60)}
      {dot('250', item.above_ma250)}
    </div>
  );
}

export function IndexValuationTab({ indices }: Props) {
  const [group, setGroup] = useState<GroupFilter>('all');
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('pe_pct');
  const [sortAsc, setSortAsc] = useState(true);

  const summary = useMemo(() => {
    const low = indices.filter((i) => i.eva_type === 'low' || (i.pe_pct !== null && i.pe_pct <= 0.3)).length;
    const high = indices.filter((i) => i.eva_type === 'high' || (i.pe_pct !== null && i.pe_pct >= 0.7)).length;
    const mid = indices.length - low - high;
    const bestDiv = [...indices].sort((a, b) => (b.dividend_yield || 0) - (a.dividend_yield || 0))[0];
    return { low, mid, high, bestDiv };
  }, [indices]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = indices.filter((item) => {
      if (group !== 'all' && item.group !== group) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.code.toLowerCase().includes(q)) return false;
      return true;
    });
    const getVal = (i: IndexItem): number => {
      const raw = i[sortKey];
      if (raw === null || raw === undefined || !Number.isFinite(raw)) {
        return sortAsc ? 999999 : -999999;
      }
      return raw;
    };
    list.sort((a, b) => (sortAsc ? getVal(a) - getVal(b) : getVal(b) - getVal(a)));
    return list;
  }, [indices, group, query, sortKey, sortAsc]);

  const onSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc(!sortAsc);
    else {
      setSortKey(key);
      setSortAsc(key === 'pe_pct' || key === 'pb_pct');
    }
  };

  return (
    <div className="tab-stack">
      <section className="kpi-row-4">
        <div className="card kpi-card">
          <span className="kpi-label">低估指数</span>
          <strong className="kpi-num mono eva-text-low">{summary.low}</strong>
          <span className="muted-sm">PE分位 ≤ 30% 或蛋卷低估</span>
        </div>
        <div className="card kpi-card">
          <span className="kpi-label">估值适中</span>
          <strong className="kpi-num mono eva-text-mid">{summary.mid}</strong>
          <span className="muted-sm">处于历史中枢区间</span>
        </div>
        <div className="card kpi-card">
          <span className="kpi-label">偏高指数</span>
          <strong className="kpi-num mono eva-text-high">{summary.high}</strong>
          <span className="muted-sm">PE分位 ≥ 70% 或蛋卷高估</span>
        </div>
        <div className="card kpi-card">
          <span className="kpi-label">最高股息率</span>
          <strong className="kpi-num mono">{summary.bestDiv ? formatDjRatio(summary.bestDiv.dividend_yield) : '—'}</strong>
          <span className="muted-sm">{summary.bestDiv ? summary.bestDiv.name : '—'}</span>
        </div>
      </section>

      <section className="card">
        <div className="toolbar">
          <div className="chip-group">
            {GROUP_LABELS.map((g) => (
              <button
                key={g.key}
                type="button"
                className={`chip-btn ${group === g.key ? 'active' : ''}`}
                onClick={() => setGroup(g.key)}
              >
                {g.label}
              </button>
            ))}
          </div>

          <div className="toolbar-right">
            <input
              type="search"
              className="search-input"
              placeholder="搜索指数名称或代码..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              className="select-input"
              value={`${sortKey}:${sortAsc ? 'asc' : 'desc'}`}
              onChange={(e) => {
                const [k, dir] = e.target.value.split(':') as [SortKey, 'asc' | 'desc'];
                setSortKey(k);
                setSortAsc(dir === 'asc');
              }}
              aria-label="排序方式"
            >
              <option value="pe_pct:asc">PE分位 从低到高</option>
              <option value="pe_pct:desc">PE分位 从高到低</option>
              <option value="pb_pct:asc">PB分位 从低到高</option>
              <option value="dividend_yield:desc">股息率 从高到低</option>
              <option value="roe:desc">ROE 从高到低</option>
              <option value="change_1d:desc">当日涨幅 从高到低</option>
              <option value="change_ytd:desc">年内涨幅 从高到低</option>
            </select>
          </div>
        </div>

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>指数</th>
                <th>估值状态</th>
                <th className="num">PE-TTM</th>
                <th className="sortable" onClick={() => onSort('pe_pct')}>
                  PE分位 {sortKey === 'pe_pct' ? (sortAsc ? '↑' : '↓') : ''}
                </th>
                <th className="num">PB</th>
                <th className="sortable" onClick={() => onSort('pb_pct')}>
                  PB分位 {sortKey === 'pb_pct' ? (sortAsc ? '↑' : '↓') : ''}
                </th>
                <th className="num sortable" onClick={() => onSort('dividend_yield')}>
                  股息率 {sortKey === 'dividend_yield' ? (sortAsc ? '↑' : '↓') : ''}
                </th>
                <th className="num sortable" onClick={() => onSort('roe')}>
                  ROE {sortKey === 'roe' ? (sortAsc ? '↑' : '↓') : ''}
                </th>
                <th className="num sortable" onClick={() => onSort('change_1d')}>
                  日涨跌 {sortKey === 'change_1d' ? (sortAsc ? '↑' : '↓') : ''}
                </th>
                <th className="num sortable" onClick={() => onSort('change_ytd')}>
                  年内 {sortKey === 'change_ytd' ? (sortAsc ? '↑' : '↓') : ''}
                </th>
                <th>均线趋势</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => {
                const ev = evaLabel(item.eva_type, item.pe_pct);
                return (
                  <tr key={item.dj}>
                    <td>
                      <div className="cell-name">
                        <strong>{item.name}</strong>
                        <span className="muted-sm mono">
                          {item.code} · {GROUP_NAME_MAP[item.group]}
                        </span>
                      </div>
                    </td>
                    <td>
                      <span className={`eva-badge ${ev.cls}`}>{ev.text}</span>
                    </td>
                    <td className="num mono">{fmtNum(item.pe, 2)}</td>
                    <td><PctBar pct={item.pe_pct} /></td>
                    <td className="num mono">{fmtNum(item.pb, 2)}</td>
                    <td><PctBar pct={item.pb_pct} /></td>
                    <td className="num mono">{formatDjRatio(item.dividend_yield)}</td>
                    <td className="num mono">{formatDjRatio(item.roe)}</td>
                    <td className={`num mono ${chgClass(item.change_1d)}`}>
                      {fmtPct(item.change_1d, 2, true)}
                    </td>
                    <td className={`num mono ${chgClass(item.change_ytd)}`}>
                      {fmtPct(item.change_ytd, 1, true)}
                    </td>
                    <td><TrendDots item={item} /></td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={11} className="empty-cell">
                    没有匹配的指数
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="table-note">
          注：均线趋势圆点 <code>20 / 60 / 250</code> 为红/绿分别代表最新收盘价站上/跌破对应均线；部分中证专属指数（如红利低波、科技龙头、中证电子）若上游限流则保留估值与股息率数据。
        </p>
      </section>
    </div>
  );
}
