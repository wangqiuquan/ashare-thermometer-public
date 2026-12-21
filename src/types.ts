export type Tone = 'cold' | 'cool' | 'neutral' | 'warm' | 'hot';

export type IndexGroup = 'broad' | 'dividend_style' | 'sector' | 'hk';

export type StockStyle = 'blue_chip' | 'white_horse' | 'hard_tech' | 'hk_unicorn';

export interface SnapshotMeta {
  generated_at: string;
  latest_trade_date: string;
  index_count: number;
  stock_count: number;
  stock_errors: string[];
  sources: string[];
  version: string;
}

export interface ThermometerFactor {
  id: string;
  label: string;
  weight: number;
  score: number;
  raw_text: string;
  desc: string;
}

export interface Thermometer {
  temperature: number;
  regime: string;
  tone: Tone;
  guidance: string;
  factors: ThermometerFactor[];
}

export interface Treasury {
  date?: string;
  cn2y?: number | null;
  cn5y?: number | null;
  cn10y?: number | null;
  cn30y?: number | null;
  us10y?: number | null;
}

export interface ErpPoint {
  d: string;
  erp: number;
  pe: number;
  cn10y: number;
}

export interface ErpSummary {
  date?: string;
  current: number;
  pe_300?: number;
  cn10y?: number;
  earnings_yield?: number;
  percentile: number;
  mean: number;
  std: number;
  plus1: number;
  minus1: number;
  series: ErpPoint[];
}

export interface MarketBreadth {
  total_stocks: number;
  up_count: number;
  down_count: number;
  flat_count: number;
  limit_up: number;
  limit_down: number;
  turnover_yi: number;
  median_pe_ttm: number | null;
  broken_net_count: number;
  broken_net_ratio: number;
}

export interface MarginPoint {
  d: string;
  bal_yi: number;
  ratio: number;
}

export interface MarginSummary {
  date: string;
  balance_yi: number;
  rz_balance_yi: number;
  rq_balance_yi?: number;
  chg_5d_yi: number;
  ratio_pct_raw: number;
  ratio_pct: number;
  series: MarginPoint[];
}

export interface IndexItem {
  dj: string;
  code: string;
  name: string;
  group: IndexGroup;
  pe: number | null;
  pb: number | null;
  pe_pct: number | null;
  pb_pct: number | null;
  dividend_yield: number;
  roe: number;
  eva_type: string;
  date?: string;
  close?: number;
  change_1d?: number;
  change_20d?: number | null;
  change_60d?: number | null;
  change_ytd?: number | null;
  above_ma20?: boolean | null;
  above_ma60?: boolean | null;
  above_ma250?: boolean | null;
}

export interface StockValPoint {
  d: string;
  px: number;
  pe: number | null;
  pb: number | null;
}

export interface StockBands {
  p20: number;
  p50: number;
  p80: number;
}

export interface StockFinancial {
  report_date: string;
  period: string;
  revenue_yi: number | null;
  revenue_yoy: number | null;
  profit_yi: number | null;
  profit_yoy: number | null;
  roe: number | null;
  gross_margin: number | null;
  net_margin: number | null;
  debt_ratio: number | null;
  eps: number | null;
  bps: number | null;
}

export interface PlainDiagnosis {
  valuation_badge: string;
  valuation_tone: 'low' | 'mid' | 'high' | 'warn';
  valuation_text: string;
  profit_badge: string;
  profit_tone: 'low' | 'mid' | 'high' | 'warn';
  profit_text: string;
  growth_badge: string;
  growth_tone: 'low' | 'mid' | 'high' | 'warn';
  growth_text: string;
  safety_badge: string;
  safety_tone: 'low' | 'mid' | 'high' | 'warn';
  safety_text: string;
  action_hint: string;
}

export interface StockItem {
  code: string;
  exch: string;
  currency?: 'CNY' | 'HKD';
  name: string;
  style: StockStyle;
  sector: string;
  one_liner?: string;
  moat?: string;
  date: string;
  price: number;
  change_1d: number;
  market_cap_yi: number;
  pe_ttm: number | null;
  pe_5y_pct: number | null;
  pb_mrq: number | null;
  pb_5y_pct: number | null;
  price_5y_pct?: number | null;
  price_bands?: StockBands;
  ps_ttm: number | null;
  pcf_ttm: number | null;
  pe_bands: StockBands;
  val_series: StockValPoint[];
  financials: StockFinancial[];
  ann_roe: number | null;
  tags: string[];
  ref_score: number;
  plain_diagnosis?: PlainDiagnosis;
}

export interface MarketSnapshot {
  meta: SnapshotMeta;
  thermometer: Thermometer;
  treasury: Treasury;
  erp: ErpSummary;
  breadth: MarketBreadth;
  margin: MarginSummary;
  indices: IndexItem[];
  stocks: StockItem[];
}
