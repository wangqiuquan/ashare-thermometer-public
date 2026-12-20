"""Daily A-share market thermometer, sentiment, index valuation & 30 blue-chip/white-horse collector.

All endpoints are public and require zero credentials:
- Danjuan official index valuation API (danjuanfunds.com/djapi/index_eva/dj)
- CSI official index performance API (csindex.com.cn/csindex-home/perf/index-perf)
- CNIndex official daily API (hq.cnindex.com.cn)
- EastMoney datacenter:
    - RPTA_WEB_TREASURYYIELD (EMM00166466 = China 10Y Treasury Yield)
    - RPTA_RZRQ_LSHJ (Two-market margin balance & float-cap ratio)
    - RPT_VALUEANALYSIS_DET (5Y daily PE_TTM/PB_MRQ/PS/PCF/Market Cap per stock)
- EastMoney F10 ZYZBAjaxNew (8-period financial report indicators per stock)
- EastMoney push2 clist (Full A-share breadth/sentiment/limit-up/down/median PE/PB<1)
- Tencent qt.gtimg.cn (quote fallback for stocks & indices)

Fail-closed: refuses to overwrite an existing valid snapshot on date regression or degraded counts.
"""

from __future__ import annotations

import json
import math
import statistics
import sys
import time
from datetime import UTC, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import httpx

APP_ROOT = Path(__file__).resolve().parents[1]
OUTPUT_PATH = APP_ROOT / "public" / "data" / "market-snapshot.json"
BEIJING_TZ = timezone(timedelta(hours=8))

DANJUAN_EVA_URL = "https://danjuanfunds.com/djapi/index_eva/dj"
CSI_PERF_URL = "https://www.csindex.com.cn/csindex-home/perf/index-perf?indexCode={code}&startDate={start}&endDate={end}"
CNINDEX_URL = (
    "https://hq.cnindex.com.cn/market/market/getIndexDailyDataWithDataFormat"
    "?indexCode={code}&startDate={start}&endDate={end}&frequency=day"
)
EM_DATACENTER_URL = "https://datacenter-web.eastmoney.com/api/data/v1/get"
EM_F10_URL = "https://emweb.securities.eastmoney.com/PC_HSF10/NewFinanceAnalysis/ZYZBAjaxNew?type=0&code={exch}{code}"
EM_CLIST_URL = "https://push2.eastmoney.com/api/qt/clist/get"
TENCENT_QUOTE_URL = "https://qt.gtimg.cn/q={syms}"

# Exact 24 key indices grouped across 4 views (tc = Tencent K-line symbol for fast reliable history)
INDEX_SPECS: list[dict[str, str]] = [
    # Broad (9)
    {"dj": "SH000300", "code": "000300", "name": "沪深300", "group": "broad", "src": "csi", "tc": "sh000300"},
    {"dj": "SH000016", "code": "000016", "name": "上证50", "group": "broad", "src": "csi", "tc": "sh000016"},
    {"dj": "SH000905", "code": "000905", "name": "中证500", "group": "broad", "src": "csi", "tc": "sh000905"},
    {"dj": "SH000852", "code": "000852", "name": "中证1000", "group": "broad", "src": "csi", "tc": "sh000852"},
    {"dj": "SZ399006", "code": "399006", "name": "创业板指", "group": "broad", "src": "cni", "tc": "sz399006"},
    {"dj": "SH000688", "code": "000688", "name": "科创50", "group": "broad", "src": "csi", "tc": "sh000688"},
    {"dj": "SZ399330", "code": "399330", "name": "深证100", "group": "broad", "src": "cni", "tc": "sz399330"},
    {"dj": "SZ399001", "code": "399001", "name": "深证成指", "group": "broad", "src": "cni", "tc": "sz399001"},
    {"dj": "SZ399317", "code": "399317", "name": "国证A指", "group": "broad", "src": "cni", "tc": "sz399317"},
    # Dividend & Style (4)
    {"dj": "SH000922", "code": "000922", "name": "中证红利", "group": "dividend_style", "src": "csi", "tc": "sh000922"},
    {"dj": "SH000015", "code": "000015", "name": "上证红利", "group": "dividend_style", "src": "csi", "tc": "sh000015"},
    {"dj": "CSIH30269", "code": "H30269", "name": "红利低波", "group": "dividend_style", "src": "csi", "tc": ""},
    {"dj": "SH000919", "code": "000919", "name": "300价值", "group": "dividend_style", "src": "csi", "tc": "sh000919"},
    # Key Sectors (8)
    {"dj": "SZ399997", "code": "399997", "name": "中证白酒", "group": "sector", "src": "csi", "tc": "sz399997"},
    {"dj": "SH000932", "code": "000932", "name": "主要消费", "group": "sector", "src": "csi", "tc": "sh000932"},
    {"dj": "SZ399989", "code": "399989", "name": "中证医疗", "group": "sector", "src": "csi", "tc": "sz399989"},
    {"dj": "SZ399986", "code": "399986", "name": "中证银行", "group": "sector", "src": "csi", "tc": "sz399986"},
    {"dj": "SZ399975", "code": "399975", "name": "证券公司", "group": "sector", "src": "csi", "tc": "sz399975"},
    {"dj": "SZ399417", "code": "399417", "name": "新能源车", "group": "sector", "src": "cni", "tc": "sz399417"},
    {"dj": "CSI931087", "code": "931087", "name": "科技龙头", "group": "sector", "src": "csi", "tc": ""},
    {"dj": "CSI930652", "code": "930652", "name": "中证电子", "group": "sector", "src": "csi", "tc": ""},
    # HK Comparison (3)
    {"dj": "HKHSI", "code": "HSI", "name": "恒生指数", "group": "hk", "src": "none", "tc": "hkHSI"},
    {"dj": "HKHSTECH", "code": "HSTECH", "name": "恒生科技", "group": "hk", "src": "none", "tc": "hkHSTECH"},
    {"dj": "HKHSCEI", "code": "HSCEI", "name": "国企指数", "group": "hk", "src": "none", "tc": "hkHSCEI"},
]

CORE_BROAD_FOR_THERMOMETER = {"SH000300", "SH000905", "SH000852", "SZ399006", "SZ399317"}

# Exact 30 curated Blue-Chip (11) & White-Horse (19) A-share leaders
STOCK_POOL: list[dict[str, str]] = [
    # 1. 红利公用与能源蓝筹 (6)
    {"code": "600900", "exch": "SH", "name": "长江电力", "style": "blue_chip", "sector": "红利公用与能源"},
    {"code": "601088", "exch": "SH", "name": "中国神华", "style": "blue_chip", "sector": "红利公用与能源"},
    {"code": "600938", "exch": "SH", "name": "中国海油", "style": "blue_chip", "sector": "红利公用与能源"},
    {"code": "600941", "exch": "SH", "name": "中国移动", "style": "blue_chip", "sector": "红利公用与能源"},
    {"code": "601006", "exch": "SH", "name": "大秦铁路", "style": "blue_chip", "sector": "红利公用与能源"},
    {"code": "601919", "exch": "SH", "name": "中远海控", "style": "blue_chip", "sector": "红利公用与能源"},
    # 2. 大金融蓝筹 (5)
    {"code": "600036", "exch": "SH", "name": "招商银行", "style": "blue_chip", "sector": "大金融蓝筹"},
    {"code": "601398", "exch": "SH", "name": "工商银行", "style": "blue_chip", "sector": "大金融蓝筹"},
    {"code": "601318", "exch": "SH", "name": "中国平安", "style": "blue_chip", "sector": "大金融蓝筹"},
    {"code": "600030", "exch": "SH", "name": "中信证券", "style": "blue_chip", "sector": "大金融蓝筹"},
    {"code": "601166", "exch": "SH", "name": "兴业银行", "style": "blue_chip", "sector": "大金融蓝筹"},
    # 3. 消费白马 (6)
    {"code": "600519", "exch": "SH", "name": "贵州茅台", "style": "white_horse", "sector": "消费白马"},
    {"code": "000858", "exch": "SZ", "name": "五粮液", "style": "white_horse", "sector": "消费白马"},
    {"code": "000333", "exch": "SZ", "name": "美的集团", "style": "white_horse", "sector": "消费白马"},
    {"code": "600690", "exch": "SH", "name": "海尔智家", "style": "white_horse", "sector": "消费白马"},
    {"code": "600887", "exch": "SH", "name": "伊利股份", "style": "white_horse", "sector": "消费白马"},
    {"code": "603288", "exch": "SH", "name": "海天味业", "style": "white_horse", "sector": "消费白马"},
    # 4. 医药白马 (4)
    {"code": "300760", "exch": "SZ", "name": "迈瑞医疗", "style": "white_horse", "sector": "医药白马"},
    {"code": "600276", "exch": "SH", "name": "恒瑞医药", "style": "white_horse", "sector": "医药白马"},
    {"code": "600436", "exch": "SH", "name": "片仔癀", "style": "white_horse", "sector": "医药白马"},
    {"code": "603259", "exch": "SH", "name": "药明康德", "style": "white_horse", "sector": "医药白马"},
    # 5. 高端制造与科技白马 (6)
    {"code": "300750", "exch": "SZ", "name": "宁德时代", "style": "white_horse", "sector": "高端制造与科技"},
    {"code": "002594", "exch": "SZ", "name": "比亚迪", "style": "white_horse", "sector": "高端制造与科技"},
    {"code": "600660", "exch": "SH", "name": "福耀玻璃", "style": "white_horse", "sector": "高端制造与科技"},
    {"code": "300124", "exch": "SZ", "name": "汇川技术", "style": "white_horse", "sector": "高端制造与科技"},
    {"code": "002475", "exch": "SZ", "name": "立讯精密", "style": "white_horse", "sector": "高端制造与科技"},
    {"code": "002415", "exch": "SZ", "name": "海康威视", "style": "white_horse", "sector": "高端制造与科技"},
    # 6. 资源与化工白马 (3)
    {"code": "601899", "exch": "SH", "name": "紫金矿业", "style": "white_horse", "sector": "资源与化工"},
    {"code": "600309", "exch": "SH", "name": "万华化学", "style": "white_horse", "sector": "资源与化工"},
    {"code": "601225", "exch": "SH", "name": "陕西煤业", "style": "white_horse", "sector": "资源与化工"},
]


def _http_get(
    client: httpx.Client,
    url: str,
    *,
    params: dict[str, Any] | None = None,
    retries: int = 3,
    backoff: float = 0.8,
) -> httpx.Response:
    last_exc: Exception | None = None
    for attempt in range(retries):
        try:
            r = client.get(url, params=params)
            r.raise_for_status()
            return r
        except Exception as exc:  # noqa: BLE001
            last_exc = exc
            if attempt + 1 < retries:
                time.sleep(backoff * (2 ** attempt))
    assert last_exc is not None
    raise last_exc


def _safe_float(v: Any) -> float | None:
    if v is None or v == "" or v == "-":
        return None
    try:
        x = float(v)
        return x if math.isfinite(x) else None
    except (TypeError, ValueError):
        return None


def percentile_rank(values: list[float], target: float) -> float:
    valid = [v for v in values if math.isfinite(v)]
    if not valid:
        return 0.5
    le = sum(1 for v in valid if v <= target)
    return round(le / len(valid), 4)


def quantile_value(sorted_vals: list[float], q: float) -> float:
    if not sorted_vals:
        return 0.0
    pos = (len(sorted_vals) - 1) * q
    lo = int(math.floor(pos))
    hi = int(math.ceil(pos))
    if lo == hi:
        return sorted_vals[lo]
    return sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * (pos - lo)


def format_report_label(date_str: str) -> str:
    d = (date_str or "")[:10]
    if len(d) < 10:
        return d
    y, md = d[:4], d[5:10]
    mapping = {"03-31": "一季报", "06-30": "中报", "09-30": "三季报", "12-31": "年报"}
    return f"{y}{mapping.get(md, md)}"


def compute_erp_series(
    csi300_rows: list[dict[str, Any]],
    bond_map: dict[str, float],
) -> dict[str, Any]:
    """Compute equity-bond risk premium: ERP = 1/PE_CSI300 - CN10Y (in decimal ratio)."""
    bond_dates = sorted(bond_map.keys())

    def _lookup_bond(dt: str) -> float | None:
        if dt in bond_map:
            return bond_map[dt]
        # Nearest prior trading day within 10 calendar days (handles weekly Danjuan dates / weekends)
        prev = None
        for bd in bond_dates:
            if bd <= dt:
                prev = bd
            else:
                break
        if prev:
            try:
                gap = (datetime.strptime(dt, "%Y-%m-%d") - datetime.strptime(prev, "%Y-%m-%d")).days
                if 0 <= gap <= 10:
                    return bond_map[prev]
            except ValueError:
                return bond_map[prev]
        return None

    pts: list[dict[str, Any]] = []
    for row in csi300_rows:
        dt = row["date"]
        pe = row.get("pe")
        y10 = _lookup_bond(dt)
        if pe and pe > 0 and y10 is not None:
            erp = (1.0 / pe) - (y10 / 100.0)
            pts.append({"d": dt, "erp": round(erp, 5), "pe": round(pe, 2), "cn10y": round(y10, 4)})
    if not pts:
        return {"current": 0.0, "percentile": 0.5, "mean": 0.0, "std": 0.0, "plus1": 0.0, "minus1": 0.0, "series": []}
    erps = [p["erp"] for p in pts]
    cur = erps[-1]
    mean = statistics.fmean(erps)
    std = statistics.pstdev(erps) if len(erps) > 1 else 0.0
    pct = percentile_rank(erps, cur)
    step = max(1, len(pts) // 120)
    sampled = pts[::step]
    if sampled[-1]["d"] != pts[-1]["d"]:
        sampled.append(pts[-1])
    return {
        "date": pts[-1]["d"],
        "current": round(cur, 5),
        "pe_300": pts[-1]["pe"],
        "cn10y": pts[-1]["cn10y"],
        "earnings_yield": round(1.0 / pts[-1]["pe"], 5),
        "percentile": pct,
        "mean": round(mean, 5),
        "std": round(std, 5),
        "plus1": round(mean + std, 5),
        "minus1": round(mean - std, 5),
        "series": sampled,
    }


def compute_thermometer(
    *,
    indices: list[dict[str, Any]],
    erp: dict[str, Any],
    breadth: dict[str, Any],
    margin: dict[str, Any],
) -> dict[str, Any]:
    """Transparent 0-100° weighted market temperature gauge."""
    # Factor 1: Core broad index valuation percentile (30%)
    broad_pcts = []
    for idx in indices:
        if idx["dj"] in CORE_BROAD_FOR_THERMOMETER:
            pe_p = idx.get("pe_pct")
            pb_p = idx.get("pb_pct")
            vals = [v for v in (pe_p, pb_p) if v is not None]
            if vals:
                broad_pcts.append(sum(vals) / len(vals))
    f1_val = (sum(broad_pcts) / len(broad_pcts)) * 100.0 if broad_pcts else 50.0

    # Factor 2: Inverse ERP percentile (25%) — high ERP means cheap equities (cool)
    erp_pct = float(erp.get("percentile", 0.5))
    f2_val = (1.0 - erp_pct) * 100.0

    # Factor 3: Breadth & broken-net sentiment (20%)
    total_tr = max(1, (breadth.get("up_count") or 0) + (breadth.get("down_count") or 0))
    adv_ratio = (breadth.get("up_count") or 0) / total_tr
    bn_ratio = float(breadth.get("broken_net_ratio") or 0.08)
    # Typical A-share broken-net ranges ~3% (hot) to ~18% (cold)
    bn_heat = max(0.0, min(1.0, (0.18 - bn_ratio) / 0.15))
    f3_val = (adv_ratio * 0.5 + bn_heat * 0.5) * 100.0

    # Factor 4: Margin balance / float cap 1Y percentile (15%)
    f4_val = float(margin.get("ratio_pct", 0.5)) * 100.0

    # Factor 5: Index trend breadth above MA60 & MA250 (10%)
    trend_hits = []
    for idx in indices:
        if idx["group"] != "hk":
            if idx.get("above_ma60") is not None:
                trend_hits.append(1.0 if idx["above_ma60"] else 0.0)
            if idx.get("above_ma250") is not None:
                trend_hits.append(1.0 if idx["above_ma250"] else 0.0)
    f5_val = (sum(trend_hits) / len(trend_hits)) * 100.0 if trend_hits else 50.0

    factors = [
        {
            "id": "valuation",
            "label": "宽基估值分位",
            "weight": 0.30,
            "score": round(max(0.0, min(100.0, f1_val)), 1),
            "raw_text": f"PE/PB 均值分位 {f1_val:.1f}%",
            "desc": "沪深300/中证500/中证1000/创业板/国证A指估值历史分位均值",
        },
        {
            "id": "erp",
            "label": "股债性价比 (ERP 逆分位)",
            "weight": 0.25,
            "score": round(max(0.0, min(100.0, f2_val)), 1),
            "raw_text": f"ERP {(erp.get('current', 0) * 100):.2f}%（高于历史 {erp_pct * 100:.0f}% 时间）",
            "desc": "1/PE(沪深300) 减 10年期国债；股债性价比越高，市场越便宜（温度越低）",
        },
        {
            "id": "breadth",
            "label": "市场广度与破净率",
            "weight": 0.20,
            "score": round(max(0.0, min(100.0, f3_val)), 1),
            "raw_text": f"上涨占比 {adv_ratio * 100:.1f}% · 破净率 {bn_ratio * 100:.1f}%",
            "desc": "结合当日全A上涨比例与破净股占比（破净越多越冷）",
        },
        {
            "id": "margin",
            "label": "融资余额占比分位",
            "weight": 0.15,
            "score": round(max(0.0, min(100.0, f4_val)), 1),
            "raw_text": f"占流通市值 {float(margin.get('ratio_pct_raw') or 0):.2f}%（分位 {f4_val:.0f}%）",
            "desc": "近一年两市融资余额占流通市值比例的历史位置",
        },
        {
            "id": "trend",
            "label": "指数均线趋势宽度",
            "weight": 0.10,
            "score": round(max(0.0, min(100.0, f5_val)), 1),
            "raw_text": f"{f5_val:.0f}% 处于 MA60/MA250 上方",
            "desc": "主要A股指数站上 60日与 250日均线的比例",
        },
    ]

    total = round(max(0.0, min(100.0, sum(f["score"] * f["weight"] for f in factors))), 1)
    if total < 20:
        regime, tone, guidance = "极寒", "cold", "估值与情绪均处于历史极低区间，适合分批逆向布局核心宽基与优质红利。"
    elif total < 40:
        regime, tone, guidance = "偏冷", "cool", "整体赔率偏有利，维持定投并优先关注低分位指数与 5 年低估蓝筹。"
    elif total < 60:
        regime, tone, guidance = "均衡", "neutral", "市场冷暖适中，按纪律持有/再平衡即可，精选高 ROE 合理估值白马。"
    elif total < 80:
        regime, tone, guidance = "偏热", "warm", "情绪与估值抬升，避免盲目追高热门板块，可逐步平衡至红利或防守资产。"
    else:
        regime, tone, guidance = "过热", "hot", "市场进入拥挤过热区，注意控制回撤风险并做好分批兑现预案。"

    return {
        "temperature": total,
        "regime": regime,
        "tone": tone,
        "guidance": guidance,
        "factors": factors,
    }


def fetch_danjuan_map(client: httpx.Client) -> dict[str, dict[str, Any]]:
    r = _http_get(client, DANJUAN_EVA_URL)
    items = ((r.json().get("data") or {}).get("items")) or []
    return {str(it.get("index_code")): it for it in items if it.get("index_code")}


def fetch_danjuan_pe_history(client: httpx.Client, dj_code: str = "SH000300") -> list[dict[str, Any]]:
    url = f"https://danjuanfunds.com/djapi/index_eva/pe_history/{dj_code}?day=5y"
    r = _http_get(client, url, retries=3)
    items = ((r.json().get("data") or {}).get("index_eva_pe_growths")) or []
    out: list[dict[str, Any]] = []
    for it in items:
        ts = it.get("ts")
        pe = _safe_float(it.get("pe"))
        if ts is None or pe is None or pe <= 0:
            continue
        dt = datetime.fromtimestamp(float(ts) / 1000.0, tz=UTC).astimezone(BEIJING_TZ).strftime("%Y-%m-%d")
        out.append({"date": dt, "pe": pe})
    out.sort(key=lambda x: x["date"])
    return out


def fetch_tencent_index_kline(client: httpx.Client, sym: str, count: int = 280) -> list[dict[str, Any]]:
    url = f"https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={sym},day,,,{count},qfq"
    r = _http_get(client, url, retries=2)
    payload = ((r.json().get("data") or {}).get(sym)) or {}
    klines = payload.get("day") or payload.get("qfqday") or []
    out: list[dict[str, Any]] = []
    prev_close: float | None = None
    for row in klines:
        if not isinstance(row, list) or len(row) < 3:
            continue
        td = str(row[0])[:10]
        close = _safe_float(row[2])
        if not td or close is None or close <= 0:
            continue
        pct = (close / prev_close - 1.0) if (prev_close and prev_close > 0) else 0.0
        prev_close = close
        out.append({"date": td, "close": close, "pct_chg": pct, "turnover_yi": 0.0, "pe": None})
    return out


def fetch_csi_history(client: httpx.Client, code: str, start_compact: str, end_compact: str) -> list[dict[str, Any]]:
    r = client.get(
        CSI_PERF_URL.format(code=code, start=start_compact, end=end_compact),
        headers={"Referer": "https://www.csindex.com.cn/"},
        timeout=15.0,
    )
    r.raise_for_status()
    rows = r.json().get("data") or []
    out = []
    for x in rows:
        td = str(x.get("tradeDate") or "")
        if len(td) == 8:
            td = f"{td[:4]}-{td[4:6]}-{td[6:8]}"
        close = _safe_float(x.get("close"))
        if not td or close is None or close <= 0:
            continue
        out.append({
            "date": td,
            "close": close,
            "pct_chg": (_safe_float(x.get("changePct")) or 0.0) / 100.0,
            "turnover_yi": _safe_float(x.get("tradingValue")) or 0.0,
            "pe": _safe_float(x.get("peg")),
        })
    out.sort(key=lambda r_: r_["date"])
    return out


def fetch_cni_history(client: httpx.Client, code: str, start_iso: str, end_iso: str) -> list[dict[str, Any]]:
    r = client.get(
        CNINDEX_URL.format(code=code, start=start_iso, end=end_iso),
        headers={"Referer": "https://www.cnindex.com.cn/"},
        timeout=15.0,
    )
    r.raise_for_status()
    data = r.json().get("data") or {}
    klines = data.get("data") or []
    out = []
    for row in klines:
        if not isinstance(row, list) or len(row) < 8:
            continue
        td = str(row[0])[:10]
        close = _safe_float(row[5])
        if not td or close is None or close <= 0:
            continue
        out.append({
            "date": td,
            "close": close,
            "pct_chg": (_safe_float(row[7]) or 0.0) / 100.0,
            "turnover_yi": (_safe_float(row[8]) or 0.0) / 1e8 if len(row) > 8 else 0.0,
            "pe": None,
        })
    out.sort(key=lambda r_: r_["date"])
    return out


def compute_index_technicals(rows: list[dict[str, Any]]) -> dict[str, Any]:
    if not rows:
        return {}
    closes = [r["close"] for r in rows]
    last = closes[-1]
    cur_yr = rows[-1]["date"][:4]
    prev_yr = [r for r in rows if r["date"][:4] < cur_yr]
    ytd_base = prev_yr[-1]["close"] if prev_yr else closes[0]

    def ret_n(n: int) -> float | None:
        if len(closes) <= n:
            return None
        return round(last / closes[-1 - n] - 1.0, 4)

    def ma_above(n: int) -> bool | None:
        if len(closes) < n:
            return None
        ma = sum(closes[-n:]) / n
        return last >= ma

    return {
        "date": rows[-1]["date"],
        "close": round(last, 2),
        "change_1d": round(rows[-1]["pct_chg"], 4),
        "change_20d": ret_n(20),
        "change_60d": ret_n(60),
        "change_ytd": round(last / ytd_base - 1.0, 4) if ytd_base > 0 else None,
        "above_ma20": ma_above(20),
        "above_ma60": ma_above(60),
        "above_ma250": ma_above(250),
    }


def fetch_treasury_history(client: httpx.Client) -> tuple[dict[str, float], dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for page in range(1, 6):
        r = _http_get(
            client,
            EM_DATACENTER_URL,
            params={
                "reportName": "RPTA_WEB_TREASURYYIELD",
                "columns": "SOLAR_DATE,EMM00588704,EMM00166462,EMM00166466,EMM00166469,EMG00001310",
                "pageSize": 500,
                "pageNumber": page,
                "sortColumns": "SOLAR_DATE",
                "sortTypes": "-1",
            },
        )
        batch = ((r.json().get("result") or {}).get("data")) or []
        if not batch:
            break
        rows.extend(batch)
    bond_map: dict[str, float] = {}
    latest_info: dict[str, Any] = {}
    for row in rows:
        dt = str(row.get("SOLAR_DATE") or "")[:10]
        y10 = _safe_float(row.get("EMM00166466"))
        if dt and y10 is not None:
            bond_map[dt] = y10
            if not latest_info:
                latest_info = {
                    "date": dt,
                    "cn2y": _safe_float(row.get("EMM00588704")),
                    "cn5y": _safe_float(row.get("EMM00166462")),
                    "cn10y": y10,
                    "cn30y": _safe_float(row.get("EMM00166469")),
                    "us10y": _safe_float(row.get("EMG00001310")),
                }
    return bond_map, latest_info


def fetch_margin_summary(client: httpx.Client) -> dict[str, Any]:
    r = _http_get(
        client,
        EM_DATACENTER_URL,
        params={
            "reportName": "RPTA_RZRQ_LSHJ",
            "columns": "DIM_DATE,RZYE,RQYE,RZRQYE,RZYEZB,RZJME5D,LTSZ",
            "pageSize": 260,
            "pageNumber": 1,
            "sortColumns": "DIM_DATE",
            "sortTypes": "-1",
        },
    )
    rows = ((r.json().get("result") or {}).get("data")) or []
    rows = sorted(rows, key=lambda x: str(x.get("DIM_DATE") or ""))
    if not rows:
        return {"date": "", "balance_yi": 0.0, "rz_balance_yi": 0.0, "chg_5d_yi": 0.0, "ratio_pct_raw": 0.0, "ratio_pct": 0.5, "series": []}
    ratios = [_safe_float(x.get("RZYEZB")) or 0.0 for x in rows if _safe_float(x.get("RZYEZB")) is not None]
    last = rows[-1]
    cur_ratio = _safe_float(last.get("RZYEZB")) or 0.0
    series = [
        {
            "d": str(x.get("DIM_DATE") or "")[:10],
            "bal_yi": round((_safe_float(x.get("RZRQYE")) or 0.0) / 1e8, 1),
            "ratio": round(_safe_float(x.get("RZYEZB")) or 0.0, 3),
        }
        for x in rows[-60:]
    ]
    return {
        "date": str(last.get("DIM_DATE") or "")[:10],
        "balance_yi": round((_safe_float(last.get("RZRQYE")) or 0.0) / 1e8, 1),
        "rz_balance_yi": round((_safe_float(last.get("RZYE")) or 0.0) / 1e8, 1),
        "rq_balance_yi": round((_safe_float(last.get("RQYE")) or 0.0) / 1e8, 1),
        "chg_5d_yi": round((_safe_float(last.get("RZJME5D")) or 0.0) / 1e8, 1),
        "ratio_pct_raw": round(cur_ratio, 3),
        "ratio_pct": percentile_rank(ratios, cur_ratio),
        "series": series,
    }


def _summarize_breadth_rows(rows: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute breadth/sentiment stats from normalized rows: {code, name, chg, amt, pe, pb, is_bj}."""
    up = down = flat = limit_up = limit_down = broken_net = 0
    turnover_sum = 0.0
    pos_pes: list[float] = []
    valid_pb = 0
    for row in rows:
        chg = row.get("chg")
        amt = row.get("amt")
        pe = row.get("pe")
        pb = row.get("pb")
        code = str(row.get("code") or "")
        name = str(row.get("name") or "")
        is_bj = bool(row.get("is_bj"))
        if amt is not None and amt > 0:
            turnover_sum += amt
        if chg is not None:
            if chg > 0:
                up += 1
            elif chg < 0:
                down += 1
            else:
                flat += 1
            is_20 = code.startswith(("300", "301", "688"))
            is_st = "ST" in name.upper()
            thr = 29.5 if is_bj else (4.8 if is_st else (19.6 if is_20 else 9.7))
            if chg >= thr:
                limit_up += 1
            elif chg <= -thr:
                limit_down += 1
        if pe is not None and 0 < pe < 300:
            pos_pes.append(pe)
        if pb is not None and pb > 0:
            valid_pb += 1
            if pb < 1.0:
                broken_net += 1

    return {
        "total_stocks": len(rows),
        "up_count": up,
        "down_count": down,
        "flat_count": flat,
        "limit_up": limit_up,
        "limit_down": limit_down,
        "turnover_yi": round(turnover_sum / 1e8, 1),
        "median_pe_ttm": round(statistics.median(pos_pes), 2) if pos_pes else None,
        "broken_net_count": broken_net,
        "broken_net_ratio": round(broken_net / valid_pb, 4) if valid_pb else 0.0,
    }


def _fetch_breadth_sina(client: httpx.Client) -> list[dict[str, Any]]:
    """Fetch full A-share snapshot from Sina Finance (~5,580 stocks)."""
    sina_headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
        "Referer": "https://vip.stock.finance.sina.com.cn/",
    }
    cnt_url = "https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeStockCount?node=hs_a"
    data_url = "https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeData"
    rc = client.get(cnt_url, headers=sina_headers, timeout=15.0)
    rc.raise_for_status()
    total_count = int(str(rc.json()).strip('"'))
    page_size = 100
    pages = math.ceil(total_count / page_size)
    rows: list[dict[str, Any]] = []
    for pn in range(1, min(pages + 1, 70)):
        try:
            r = client.get(
                data_url,
                params={"page": str(pn), "num": str(page_size), "sort": "symbol", "asc": "1", "node": "hs_a"},
                headers=sina_headers,
                timeout=15.0,
            )
            r.raise_for_status()
            batch = r.json()
            if not isinstance(batch, list) or not batch:
                break
            for item in batch:
                sym = str(item.get("symbol") or "").lower()
                amt = _safe_float(item.get("amount"))
                vol = _safe_float(item.get("volume"))
                # Skip suspended / zero-trade rows only for breadth? Keep them for broken-net & PE, flat chg if vol==0
                chg = _safe_float(item.get("changepercent")) if (vol is None or vol > 0 or amt is None or amt > 0) else None
                rows.append({
                    "code": str(item.get("code") or ""),
                    "name": str(item.get("name") or ""),
                    "chg": chg,
                    "amt": amt,
                    "pe": _safe_float(item.get("per")),
                    "pb": _safe_float(item.get("pb")),
                    "is_bj": sym.startswith("bj"),
                })
        except Exception:  # noqa: BLE001
            continue
    return rows


def _fetch_breadth_eastmoney(client: httpx.Client) -> list[dict[str, Any]]:
    """Fallback: paginate EastMoney push2 full A-share list (pz=100 cap)."""
    params_base = {
        "po": "1",
        "np": "1",
        "fltt": "2",
        "invt": "2",
        "fid": "f12",
        "fs": "m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23",
        "fields": "f12,f14,f2,f3,f6,f9,f23",
        "pz": "100",
    }
    first = _http_get(client, EM_CLIST_URL, params={**params_base, "pn": "1"}, retries=2).json()
    data = first.get("data") or {}
    total = int(data.get("total") or 0)
    raw_rows: list[dict[str, Any]] = list(data.get("diff") or [])
    pages = math.ceil(total / 100) if total else 1
    for pn in range(2, min(pages + 1, 70)):
        try:
            res = _http_get(client, EM_CLIST_URL, params={**params_base, "pn": str(pn)}, retries=2, backoff=0.4).json()
            batch = (res.get("data") or {}).get("diff") or []
            if not batch:
                break
            raw_rows.extend(batch)
        except Exception:  # noqa: BLE001
            continue
    return [
        {
            "code": str(r.get("f12") or ""),
            "name": str(r.get("f14") or ""),
            "chg": _safe_float(r.get("f3")),
            "amt": _safe_float(r.get("f6")),
            "pe": _safe_float(r.get("f9")),
            "pb": _safe_float(r.get("f23")),
            "is_bj": False,
        }
        for r in raw_rows
    ]


def fetch_market_breadth(client: httpx.Client) -> dict[str, Any]:
    """Fetch full A-share breadth (~5,500 stocks), preferring Sina then EastMoney fallback."""
    rows: list[dict[str, Any]] = []
    try:
        rows = _fetch_breadth_sina(client)
    except Exception:  # noqa: BLE001
        rows = []
    if len(rows) < 3000:
        try:
            em_rows = _fetch_breadth_eastmoney(client)
            if len(em_rows) > len(rows):
                rows = em_rows
        except Exception:  # noqa: BLE001
            pass
    return _summarize_breadth_rows(rows)


def fetch_tencent_quotes(client: httpx.Client, pool: list[dict[str, str]]) -> dict[str, dict[str, float]]:
    out: dict[str, dict[str, float]] = {}
    syms = ",".join(f"{s['exch'].lower()}{s['code']}" for s in pool)
    try:
        r = _http_get(client, TENCENT_QUOTE_URL.format(syms=syms), retries=2)
        for line in r.text.splitlines():
            if '="' not in line:
                continue
            parts = line.split('="', 1)[1].rstrip('";').split("~")
            if len(parts) < 35:
                continue
            code = parts[2]
            px = _safe_float(parts[3])
            prev = _safe_float(parts[4])
            chg_pct = _safe_float(parts[32])
            if px is not None and px > 0:
                out[code] = {
                    "price": px,
                    "change_1d": (chg_pct / 100.0) if chg_pct is not None else ((px / prev - 1.0) if prev and prev > 0 else 0.0),
                }
    except Exception:  # noqa: BLE001
        pass
    return out


def parse_stock_financials(raw_rows: list[dict[str, Any]], limit: int = 8) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for row in raw_rows[:limit]:
        rd = str(row.get("REPORT_DATE") or "")[:10]
        if not rd:
            continue
        rev = _safe_float(row.get("TOTALOPERATEREVE"))
        np_val = _safe_float(row.get("PARENTNETPROFIT"))
        out.append({
            "report_date": rd,
            "period": format_report_label(rd),
            "revenue_yi": round(rev / 1e8, 2) if rev is not None else None,
            "revenue_yoy": round((_safe_float(row.get("TOTALOPERATEREVETZ")) or 0.0) / 100.0, 4) if row.get("TOTALOPERATEREVETZ") is not None else None,
            "profit_yi": round(np_val / 1e8, 2) if np_val is not None else None,
            "profit_yoy": round((_safe_float(row.get("PARENTNETPROFITTZ")) or 0.0) / 100.0, 4) if row.get("PARENTNETPROFITTZ") is not None else None,
            "roe": round((_safe_float(row.get("ROEJQ")) or 0.0) / 100.0, 4) if row.get("ROEJQ") is not None else None,
            "gross_margin": round((_safe_float(row.get("XSMLL")) or 0.0) / 100.0, 4) if row.get("XSMLL") is not None else None,
            "net_margin": round((_safe_float(row.get("XSJLL")) or 0.0) / 100.0, 4) if row.get("XSJLL") is not None else None,
            "debt_ratio": round((_safe_float(row.get("ZCFZL")) or 0.0) / 100.0, 4) if row.get("ZCFZL") is not None else None,
            "eps": round(_safe_float(row.get("EPSJB")), 2) if _safe_float(row.get("EPSJB")) is not None else None,
            "bps": round(_safe_float(row.get("BPS")), 2) if _safe_float(row.get("BPS")) is not None else None,
        })
    return out


def build_stock_entry(
    spec: dict[str, str],
    val_rows: list[dict[str, Any]],
    fin_rows: list[dict[str, Any]],
    tc_quote: dict[str, float] | None,
) -> dict[str, Any] | None:
    if not val_rows:
        return None
    val_rows = sorted(val_rows, key=lambda x: str(x.get("TRADE_DATE") or ""))
    latest = val_rows[-1]
    prev = val_rows[-2] if len(val_rows) >= 2 else latest
    close_px = _safe_float(latest.get("CLOSE_PRICE")) or 0.0
    prev_px = _safe_float(prev.get("CLOSE_PRICE")) or close_px
    chg_1d = (close_px / prev_px - 1.0) if prev_px > 0 else 0.0
    if tc_quote:
        chg_1d = tc_quote.get("change_1d", chg_1d)
        if close_px <= 0:
            close_px = tc_quote["price"]

    pe_hist = [_safe_float(r.get("PE_TTM")) for r in val_rows]
    pe_valid = [v for v in pe_hist if v is not None and 0 < v < 200]
    pb_valid = [v for v in (_safe_float(r.get("PB_MRQ")) for r in val_rows) if v is not None and 0 < v < 40]

    pe_cur = _safe_float(latest.get("PE_TTM"))
    pb_cur = _safe_float(latest.get("PB_MRQ"))
    pe_pct = percentile_rank(pe_valid, pe_cur) if (pe_cur is not None and pe_cur > 0 and pe_valid) else None
    pb_pct = percentile_rank(pb_valid, pb_cur) if (pb_cur is not None and pb_cur > 0 and pb_valid) else None

    sorted_pe = sorted(pe_valid)
    pe_bands = (
        {
            "p20": round(quantile_value(sorted_pe, 0.2), 2),
            "p50": round(quantile_value(sorted_pe, 0.5), 2),
            "p80": round(quantile_value(sorted_pe, 0.8), 2),
        }
        if sorted_pe
        else {"p20": 0.0, "p50": 0.0, "p80": 0.0}
    )

    step = max(1, len(val_rows) // 65)
    sampled = val_rows[::step]
    if sampled[-1]["TRADE_DATE"] != latest["TRADE_DATE"]:
        sampled.append(latest)
    val_series = [
        {
            "d": str(r.get("TRADE_DATE") or "")[:10],
            "px": round(_safe_float(r.get("CLOSE_PRICE")) or 0.0, 2),
            "pe": round(_safe_float(r.get("PE_TTM")), 2) if _safe_float(r.get("PE_TTM")) is not None else None,
            "pb": round(_safe_float(r.get("PB_MRQ")), 2) if _safe_float(r.get("PB_MRQ")) is not None else None,
        }
        for r in sampled
    ]

    financials = parse_stock_financials(fin_rows, limit=8)
    latest_fin = financials[0] if financials else None
    # Approximate annualized ROE for interim reports so Q1/H1/Q3 are comparable
    ann_roe = None
    if latest_fin and latest_fin["roe"] is not None:
        md = latest_fin["report_date"][5:10]
        mult = {"03-31": 4.0, "06-30": 2.0, "09-30": 4.0 / 3.0, "12-31": 1.0}.get(md, 1.0)
        ann_roe = round(latest_fin["roe"] * mult, 4)

    tags: list[str] = []
    if (pe_pct is not None and pe_pct <= 0.30) or (pb_pct is not None and pb_pct <= 0.30):
        tags.append("5年低估")
    if ann_roe is not None and ann_roe >= 0.15:
        tags.append("高ROE")
    if latest_fin and (latest_fin.get("revenue_yoy") or 0) > 0 and (latest_fin.get("profit_yoy") or 0) > 0:
        tags.append("营收利润双增")
    if latest_fin and latest_fin.get("debt_ratio") is not None and latest_fin["debt_ratio"] < 0.45:
        tags.append("低负债稳健")
    if spec["style"] == "blue_chip":
        tags.append("红利压舱候选")

    # Transparent 0-100 fundamentals x valuation reference score
    val_score = 50.0
    v_parts = [1.0 - p for p in (pe_pct, pb_pct) if p is not None]
    if v_parts:
        val_score = (sum(v_parts) / len(v_parts)) * 100.0
    roe_score = min(100.0, max(0.0, (ann_roe or 0.08) / 0.25 * 100.0))
    growth_val = ((latest_fin.get("revenue_yoy") or 0.0) + (latest_fin.get("profit_yoy") or 0.0)) / 2.0 if latest_fin else 0.0
    growth_score = min(100.0, max(0.0, 50.0 + growth_val * 200.0))
    ref_score = round(val_score * 0.45 + roe_score * 0.30 + growth_score * 0.25, 1)

    mcap = _safe_float(latest.get("TOTAL_MARKET_CAP"))
    return {
        "code": spec["code"],
        "exch": spec["exch"],
        "name": spec["name"],
        "style": spec["style"],
        "sector": spec["sector"],
        "date": str(latest.get("TRADE_DATE") or "")[:10],
        "price": round(close_px, 2),
        "change_1d": round(chg_1d, 4),
        "market_cap_yi": round(mcap / 1e8, 0) if mcap is not None else 0.0,
        "pe_ttm": round(pe_cur, 2) if pe_cur is not None else None,
        "pe_5y_pct": pe_pct,
        "pb_mrq": round(pb_cur, 2) if pb_cur is not None else None,
        "pb_5y_pct": pb_pct,
        "ps_ttm": round(_safe_float(latest.get("PS_TTM")), 2) if _safe_float(latest.get("PS_TTM")) is not None else None,
        "pcf_ttm": round(_safe_float(latest.get("PCF_OCF_TTM")), 2) if _safe_float(latest.get("PCF_OCF_TTM")) is not None else None,
        "pe_bands": pe_bands,
        "val_series": val_series,
        "financials": financials,
        "ann_roe": ann_roe,
        "tags": tags,
        "ref_score": ref_score,
    }


def write_snapshot_atomic(snapshot: dict[str, Any], target_path: Path = OUTPUT_PATH) -> None:
    target_path.parent.mkdir(parents=True, exist_ok=True)
    new_idx_cnt = len(snapshot.get("indices") or [])
    new_stk_cnt = len(snapshot.get("stocks") or [])
    new_erp_cnt = len((snapshot.get("erp") or {}).get("series") or [])
    if new_idx_cnt < 15 or new_stk_cnt < 24:
        raise RuntimeError(f"Refusing to write degraded market snapshot: indices={new_idx_cnt}, stocks={new_stk_cnt}")
    if new_erp_cnt < 10:
        raise RuntimeError(f"Refusing to write degraded market snapshot: erp_series={new_erp_cnt}")
    if target_path.exists():
        try:
            old = json.loads(target_path.read_text(encoding="utf-8"))
            old_dt = str((old.get("meta") or {}).get("latest_trade_date") or "")
            new_dt = str((snapshot.get("meta") or {}).get("latest_trade_date") or "")
            if old_dt and new_dt and new_dt < old_dt:
                raise RuntimeError(f"Refusing to regress market snapshot date from {old_dt} to {new_dt}")
        except json.JSONDecodeError:
            pass
    tmp = target_path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(snapshot, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    tmp.replace(target_path)


def build_snapshot() -> dict[str, Any]:
    now_bj = datetime.now(UTC).astimezone(BEIJING_TZ)
    start_5y = (now_bj - timedelta(days=365 * 5 + 30)).strftime("%Y-%m-%d")
    start_5y_c = start_5y.replace("-", "")
    end_iso = now_bj.strftime("%Y-%m-%d")
    end_c = end_iso.replace("-", "")

    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
        "Referer": "https://quote.eastmoney.com/",
    }

    with httpx.Client(timeout=20.0, headers=headers, follow_redirects=True) as client:
        # 1. Danjuan index valuations
        dj_map = fetch_danjuan_map(client)

        # 2. Index price histories + technicals (Tencent primary -> CNIndex -> CSI fallback)
        indices: list[dict[str, Any]] = []
        csi300_pe_rows: list[dict[str, Any]] = []
        try:
            csi300_pe_rows = fetch_danjuan_pe_history(client, "SH000300")
        except Exception as exc:  # noqa: BLE001
            print(f"[WARN] Danjuan PE history failed: {exc}", file=sys.stderr)

        for spec in INDEX_SPECS:
            dj = dj_map.get(spec["dj"]) or {}
            rows: list[dict[str, Any]] = []
            tc_sym = spec.get("tc") or ""
            if tc_sym:
                try:
                    rows = fetch_tencent_index_kline(client, tc_sym, count=280)
                except Exception as exc:  # noqa: BLE001
                    print(f"[WARN] Tencent kline failed for {tc_sym} ({spec['name']}): {exc}", file=sys.stderr)
            if not rows and spec["src"] == "cni":
                try:
                    rows = fetch_cni_history(client, spec["code"], (now_bj - timedelta(days=430)).strftime("%Y-%m-%d"), end_iso)
                except Exception as exc:  # noqa: BLE001
                    print(f"[WARN] CNIndex failed for {spec['code']} ({spec['name']}): {exc}", file=sys.stderr)
            if not rows and spec["src"] == "csi":
                try:
                    time.sleep(0.3)
                    rows = fetch_csi_history(client, spec["code"], (now_bj - timedelta(days=430)).strftime("%Y%m%d"), end_c)
                    if spec["code"] == "000300" and not csi300_pe_rows:
                        csi300_pe_rows = rows
                except Exception as exc:  # noqa: BLE001
                    print(f"[WARN] CSI fallback unavailable for {spec['code']} ({spec['name']}): {exc}", file=sys.stderr)
            tech = compute_index_technicals(rows)
            pe = _safe_float(dj.get("pe"))
            pb = _safe_float(dj.get("pb"))
            indices.append({
                "dj": spec["dj"],
                "code": spec["code"],
                "name": spec["name"],
                "group": spec["group"],
                "pe": round(pe, 2) if (pe is not None and pe > 0) else None,
                "pb": round(pb, 2) if (pb is not None and pb > 0) else None,
                "pe_pct": round(_safe_float(dj.get("pe_percentile")), 4) if _safe_float(dj.get("pe_percentile")) is not None else None,
                "pb_pct": round(_safe_float(dj.get("pb_percentile")), 4) if _safe_float(dj.get("pb_percentile")) is not None else None,
                "dividend_yield": round(_safe_float(dj.get("yeild")) or 0.0, 4),
                "roe": round(_safe_float(dj.get("roe")) or 0.0, 4),
                "eva_type": str(dj.get("eva_type") or "mid"),
                **tech,
            })

        # Fallback: if Danjuan PE history was empty, try CSI 000300 5Y
        if len(csi300_pe_rows) < 10:
            try:
                csi300_pe_rows = fetch_csi_history(client, "000300", start_5y_c, end_c)
            except Exception as exc:  # noqa: BLE001
                print(f"[WARN] CSI 5Y PE fallback failed: {exc}", file=sys.stderr)

        # 3. Treasury yield + ERP
        bond_map, treasury_latest = fetch_treasury_history(client)
        erp = compute_erp_series(csi300_pe_rows, bond_map)

        # 4. Margin & Breadth
        margin = fetch_margin_summary(client)
        try:
            breadth = fetch_market_breadth(client)
        except Exception:  # noqa: BLE001
            breadth = {"total_stocks": 0, "up_count": 0, "down_count": 0, "flat_count": 0, "limit_up": 0, "limit_down": 0, "turnover_yi": 0.0, "median_pe_ttm": None, "broken_net_count": 0, "broken_net_ratio": 0.0}

        # 5. Thermometer
        thermometer = compute_thermometer(indices=indices, erp=erp, breadth=breadth, margin=margin)

        # 6. 30 Blue-chip & White-horse stocks
        tc_quotes = fetch_tencent_quotes(client, STOCK_POOL)
        stocks: list[dict[str, Any]] = []
        stock_errors: list[str] = []
        for spec in STOCK_POOL:
            code = spec["code"]
            try:
                rv = _http_get(
                    client,
                    EM_DATACENTER_URL,
                    params={
                        "reportName": "RPT_VALUEANALYSIS_DET",
                        "columns": "TRADE_DATE,CLOSE_PRICE,PE_TTM,PB_MRQ,PCF_OCF_TTM,PS_TTM,TOTAL_MARKET_CAP",
                        "filter": f'(SECURITY_CODE="{code}")',
                        "pageSize": 1250,
                        "pageNumber": 1,
                        "sortColumns": "TRADE_DATE",
                        "sortTypes": "-1",
                    },
                    retries=2,
                    backoff=0.5,
                )
                val_rows = ((rv.json().get("result") or {}).get("data")) or []
                rf = _http_get(client, EM_F10_URL.format(exch=spec["exch"], code=code), retries=2, backoff=0.5)
                fin_rows = rf.json().get("data") or []
                entry = build_stock_entry(spec, val_rows, fin_rows, tc_quotes.get(code))
                if entry:
                    stocks.append(entry)
                else:
                    stock_errors.append(code)
            except Exception:  # noqa: BLE001
                stock_errors.append(code)

    latest_date = max(
        [i.get("date", "") for i in indices if i.get("date")] + [erp.get("date", ""), treasury_latest.get("date", "")],
        default=end_iso,
    )

    return {
        "meta": {
            "generated_at": now_bj.isoformat(),
            "latest_trade_date": latest_date,
            "index_count": len(indices),
            "stock_count": len(stocks),
            "stock_errors": stock_errors,
            "sources": ["danjuan_eva", "csindex_official", "cnindex_official", "eastmoney_datacenter", "eastmoney_f10", "sina_finance", "tencent_quote"],
            "version": "ashare-thermometer-v1",
        },
        "thermometer": thermometer,
        "treasury": treasury_latest,
        "erp": erp,
        "breadth": breadth,
        "margin": margin,
        "indices": indices,
        "stocks": stocks,
    }


def main() -> int:
    snap = build_snapshot()
    write_snapshot_atomic(snap, OUTPUT_PATH)
    kb = OUTPUT_PATH.stat().st_size / 1024.0
    th = snap["thermometer"]
    print(f"[OK] Wrote {OUTPUT_PATH} ({kb:.1f} KB) latest={snap['meta']['latest_trade_date']}")
    print(f"[THERMO] {th['temperature']}° ({th['regime']}) ERP={snap['erp']['current']*100:.2f}% CN10Y={snap['treasury'].get('cn10y')}%")
    print(f"[BREADTH] total={snap['breadth']['total_stocks']} up={snap['breadth']['up_count']} down={snap['breadth']['down_count']} turnover={snap['breadth']['turnover_yi']}亿")
    print(f"[COVERAGE] indices={len(snap['indices'])} stocks={len(snap['stocks'])} errors={snap['meta']['stock_errors']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
