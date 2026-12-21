"""Unit tests for A-share thermometer, ERP, valuation & financial report collector."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

APP_ROOT = Path(__file__).resolve().parents[1]
SCRIPTS_DIR = APP_ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from update_market import (
    build_hk_stock_entry,
    build_plain_diagnosis,
    build_stock_entry,
    compute_erp_series,
    compute_thermometer,
    parse_hk_financials,
    parse_stock_financials,
    percentile_rank,
    write_snapshot_atomic,
)


def test_erp_arithmetic_and_bands() -> None:
    rows = [
        {"date": "2024-01-02", "pe": 10.0},  # EY 10%
        {"date": "2025-01-02", "pe": 12.5},  # EY 8%
        {"date": "2026-12-18", "pe": 13.17},
    ]
    bonds = {"2024-01-02": 2.5, "2025-01-02": 2.0, "2026-12-18": 1.5054}
    res = compute_erp_series(rows, bonds)
    expected_cur = (1.0 / 13.17) - 0.015054
    assert abs(res["current"] - expected_cur) < 1e-4
    assert res["plus1"] >= res["mean"] >= res["minus1"]
    assert 0.0 <= res["percentile"] <= 1.0


def test_thermometer_bounds_and_monotonicity() -> None:
    cold_idx = [{"dj": "SH000300", "group": "broad", "pe_pct": 0.1, "pb_pct": 0.1, "above_ma60": False, "above_ma250": False}]
    hot_idx = [{"dj": "SH000300", "group": "broad", "pe_pct": 0.9, "pb_pct": 0.9, "above_ma60": True, "above_ma250": True}]
    t_cold = compute_thermometer(
        indices=cold_idx,
        erp={"current": 0.07, "percentile": 0.95},
        breadth={"up_count": 800, "down_count": 4200, "broken_net_ratio": 0.18},
        margin={"ratio_pct_raw": 1.9, "ratio_pct": 0.1},
    )
    t_hot = compute_thermometer(
        indices=hot_idx,
        erp={"current": 0.02, "percentile": 0.05},
        breadth={"up_count": 4300, "down_count": 700, "broken_net_ratio": 0.03},
        margin={"ratio_pct_raw": 3.0, "ratio_pct": 0.9},
    )
    assert 0.0 <= t_cold["temperature"] < t_hot["temperature"] <= 100.0
    assert abs(sum(f["weight"] for f in t_cold["factors"]) - 1.0) < 1e-9
    assert t_cold["regime"] in {"极寒", "偏冷"}
    assert t_hot["regime"] in {"偏热", "过热"}


def test_stock_financials_and_5y_percentile_tags() -> None:
    val_rows = [
        {"TRADE_DATE": f"2024-01-{d:02d} 00:00:00", "CLOSE_PRICE": 100 + d, "PE_TTM": 10 + d, "PB_MRQ": 2.0 + d * 0.1, "TOTAL_MARKET_CAP": 5e11}
        for d in range(1, 11)
    ]
    # Push latest PE to lowest point
    val_rows.append({"TRADE_DATE": "2026-12-18 00:00:00", "CLOSE_PRICE": 95.0, "PE_TTM": 10.5, "PB_MRQ": 1.9, "TOTAL_MARKET_CAP": 4.9e11})
    fin_rows = [
        {
            "REPORT_DATE": "2026-09-30 00:00:00",
            "TOTALOPERATEREVE": 1.2e11,
            "TOTALOPERATEREVETZ": 12.5,
            "PARENTNETPROFIT": 5e10,
            "PARENTNETPROFITTZ": 15.0,
            "ROEJQ": 18.0,
            "XSMLL": 60.0,
            "XSJLL": 41.0,
            "ZCFZL": 20.0,
            "EPSJB": 4.5,
            "BPS": 30.0,
        }
    ]
    parsed = parse_stock_financials(fin_rows)
    assert parsed[0]["period"] == "2026三季报"
    entry = build_stock_entry({"code": "600519", "exch": "SH", "name": "贵州茅台", "style": "white_horse", "sector": "消费白马"}, val_rows, fin_rows, None)
    assert entry is not None
    assert entry["pe_5y_pct"] == percentile_rank([10 + d for d in range(1, 11)] + [10.5], 10.5)
    assert {"5年低估", "高ROE", "营收利润双增", "低负债稳健"}.issubset(set(entry["tags"]))


def test_fail_closed_guard(tmp_path: Path) -> None:
    target = tmp_path / "market.json"
    good = {
        "meta": {"latest_trade_date": "2026-12-18"},
        "indices": [{"dj": str(i)} for i in range(20)],
        "stocks": [{"code": str(i)} for i in range(42)],
        "erp": {"series": [{"d": f"2026-01-{d:02d}", "erp": 0.05} for d in range(1, 13)]},
    }
    write_snapshot_atomic(good, target)
    with pytest.raises(RuntimeError, match="degraded"):
        write_snapshot_atomic({"meta": {"latest_trade_date": "2026-12-19"}, "indices": [], "stocks": []}, target)
    with pytest.raises(RuntimeError, match="erp_series"):
        write_snapshot_atomic({**good, "erp": {"series": []}}, target)
    with pytest.raises(RuntimeError, match="regress"):
        write_snapshot_atomic({**good, "meta": {"latest_trade_date": "2026-12-15"}}, target)
    assert json.loads(target.read_text(encoding="utf-8"))["meta"]["latest_trade_date"] == "2026-12-18"


def test_hk_entry_and_plain_diagnosis() -> None:
    hk_fin = [
        {
            "REPORT_DATE": "2026-09-30 00:00:00",
            "OPERATE_INCOME": 6e11,
            "OPERATE_INCOME_YOY": 9.2,
            "HOLDER_PROFIT": 1.77e11,
            "HOLDER_PROFIT_YOY": 6.7,
            "ROE_AVG": 15.0,
            "GROSS_PROFIT_RATIO": 56.8,
            "NET_PROFIT_RATIO": 30.0,
            "DEBT_ASSET_RATIO": 44.7,
            "BASIC_EPS": 19.7,
            "BPS": 133.3,
        }
    ]
    parsed = parse_hk_financials(hk_fin)
    assert parsed[0]["period"] == "2026三季报"
    entry = build_hk_stock_entry(
        {"code": "00700", "exch": "HK", "name": "腾讯控股", "style": "hk_unicorn", "sector": "港股科技独角兽", "one_liner": "微信生态", "moat": "社交网络"},
        {"price": 349.4, "change_1d": 0.0246, "pe_ttm": 12.76, "pb_mrq": 2.93, "market_cap_yi": 31762.4, "date": "2026-12-21"},
        [{"d": f"2026-01-{d:02d}", "px": 340.0 + d * 5.0} for d in range(1, 12)],
        hk_fin,
    )
    assert entry is not None and entry["currency"] == "HKD"
    assert entry["plain_diagnosis"]["valuation_badge"] == "便宜"
    assert entry["plain_diagnosis"]["profit_badge"] == "印钞机级"

    # Financial sector high debt ratio should be explained as normal leverage
    fin_diag = build_plain_diagnosis({
        "pe_5y_pct": 0.2,
        "pe_ttm": 6.0,
        "ann_roe": 0.14,
        "style": "blue_chip",
        "sector": "大金融蓝筹",
        "financials": [{"revenue_yoy": 0.03, "profit_yoy": 0.04, "debt_ratio": 0.91}],
    })
    assert fin_diag["safety_badge"] == "金融正常杠杆"
