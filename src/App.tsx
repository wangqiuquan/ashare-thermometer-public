import React, { useEffect, useState } from 'react';
import type { MarketSnapshot } from './types';
import { formatTimestamp, loadFavorites, saveFavorites, toneColor } from './format';
import { ThermometerTab } from './components/ThermometerTab';
import { IndexValuationTab } from './components/IndexValuationTab';
import { BlueChipTab } from './components/BlueChipTab';
import { ValueGuideTab } from './components/ValueGuideTab';

type TabKey = 'thermo' | 'indices' | 'stocks' | 'guide';

function parseHashTab(): TabKey {
  const h = window.location.hash.replace('#', '').toLowerCase();
  if (h === 'indices' || h === 'stocks' || h === 'thermo' || h === 'guide') return h;
  return 'thermo';
}

export default function App() {
  const [tab, setTab] = useState<TabKey>(parseHashTab);
  const [snapshot, setSnapshot] = useState<MarketSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<Set<string>>(() => loadFavorites());

  useEffect(() => {
    const onHash = () => setTab(parseHashTab());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    let active = true;
    const url = './data/market-snapshot.json';
    fetch(url, { cache: 'no-cache' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<MarketSnapshot>;
      })
      .then((data) => {
        if (!active) return;
        setSnapshot(data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : '数据加载失败');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const switchTab = (next: TabKey) => {
    setTab(next);
    window.location.hash = next;
  };

  const toggleFav = (code: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      saveFavorites(next);
      return next;
    });
  };

  const th = snapshot?.thermometer;
  const accent = th ? toneColor(th.tone) : '#0284c7';

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="brand-mark" style={{ background: accent }} aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M4 17a8 8 0 0 1 16 0" strokeLinecap="round" />
                <line x1="12" y1="16" x2="16.5" y2="10" strokeLinecap="round" />
                <circle cx="12" cy="16" r="1.6" fill="currentColor" stroke="none" />
              </svg>
            </span>
            <div className="brand-text">
              <h1>A股市场温度计</h1>
              <p className="brand-sub">大白话解读 · 指数估值 · 50家优质公司 · 价值投资指南</p>
            </div>
          </div>

          <nav className="tabs" aria-label="主导航">
            <button
              type="button"
              className={`tab-btn ${tab === 'thermo' ? 'active' : ''}`}
              onClick={() => switchTab('thermo')}
            >
              温度与情绪
            </button>
            <button
              type="button"
              className={`tab-btn ${tab === 'indices' ? 'active' : ''}`}
              onClick={() => switchTab('indices')}
            >
              指数估值
              {snapshot && <span className="tab-count">{snapshot.indices.length}</span>}
            </button>
            <button
              type="button"
              className={`tab-btn ${tab === 'stocks' ? 'active' : ''}`}
              onClick={() => switchTab('stocks')}
            >
              优质公司池
              {snapshot && <span className="tab-count">{snapshot.stocks.length}</span>}
            </button>
            <button
              type="button"
              className={`tab-btn ${tab === 'guide' ? 'active' : ''}`}
              onClick={() => switchTab('guide')}
            >
              价值投资
            </button>
          </nav>

          {snapshot && (
            <div className="meta-pill">
              <span className="meta-temp" style={{ color: accent }}>
                {th?.temperature.toFixed(1)}° {th?.regime}
              </span>
              <span className="meta-sep">·</span>
              <span className="meta-date">交易日 {snapshot.meta.latest_trade_date}</span>
            </div>
          )}
        </div>
      </header>

      <main className="main-content">
        {loading && (
          <div className="state-card">
            <div className="spinner" aria-hidden="true" />
            <p>正在加载最新市场快照...</p>
          </div>
        )}

        {error && !loading && (
          <div className="state-card state-error">
            <h2>无法读取市场快照</h2>
            <p>{error}</p>
          </div>
        )}

        {snapshot && !loading && !error && (
          <>
            {tab === 'thermo' && <ThermometerTab snapshot={snapshot} onOpenGuide={() => switchTab('guide')} />}
            {tab === 'indices' && <IndexValuationTab indices={snapshot.indices} />}
            {tab === 'stocks' && (
              <BlueChipTab
                stocks={snapshot.stocks}
                favorites={favorites}
                onToggleFav={toggleFav}
              />
            )}
            {tab === 'guide' && (
              <ValueGuideTab snapshot={snapshot} onJumpTab={(t) => switchTab(t)} />
            )}
          </>
        )}
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <div className="footer-sources">
            <strong>数据来源：</strong>
            蛋卷基金指数估值 · 中证指数官网 · 国证指数官网 · 东方财富数据中心/F10（A股+港股） · 新浪财经 · 腾讯行情
          </div>
          {snapshot && (
            <div className="footer-updated">
              快照生成：{formatTimestamp(snapshot.meta.generated_at)} (北京时间) · 覆盖{' '}
              {snapshot.meta.index_count} 只指数 / {snapshot.meta.stock_count} 家优质公司（含硬科技与港股独角兽）
            </div>
          )}
          <div className="footer-disclaimer">
            免责声明：本页面所有温度计、大白话解读、配置示例与参考评分均为公开客观数据的统计整理与价值投资科普，仅供学习研究参考，不构成具体买卖指令或收益保证。
          </div>
        </div>
      </footer>
    </div>
  );
}
