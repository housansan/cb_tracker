from __future__ import annotations

from datetime import date, datetime
import math
from typing import Any, Iterable, Mapping


SCREEN_VERSION = "v1"
MIN_PRETAX_YTM = 0.0
MAX_REMAINING_SCALE = 3.0
MIN_REMAINING_YEARS = 1.5
BLOCKED_STRONG_REDEEM_STATUSES = {"强赎中", "临近强赎"}


def _finite_float(value: Any) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def _parse_date(value: Any) -> date | None:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if value is None:
        return None

    text = str(value).strip()
    if not text:
        return None
    text = text[:10]
    for fmt in ("%Y%m%d", "%Y-%m-%d"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    return None


def _remaining_years(record: Mapping[str, Any], as_of: date) -> float | None:
    provided = _finite_float(record.get("剩余年限"))
    if provided is not None:
        return provided

    expire_date = _parse_date(record.get("到期日期"))
    if expire_date is None:
        return None
    return (expire_date - as_of).days / 365.25


def evaluate_xiaokashu_screen(
    record: Mapping[str, Any],
    *,
    as_of: date | datetime | None = None,
) -> dict[str, Any]:
    """Evaluate the v1 Xiaokashu candidate screen without mutating ``record``.

    This is deliberately a coarse candidate screen. It does not attempt to
    replace credit, liquidity, financial-statement, or event-risk research.
    """
    if isinstance(as_of, datetime):
        evaluation_date = as_of.date()
    else:
        evaluation_date = as_of or date.today()

    pretax_ytm = _finite_float(record.get("到期收益率"))
    remaining_scale = _finite_float(record.get("剩余规模"))
    remaining_years = _remaining_years(record, evaluation_date)
    strong_redeem_status = str(record.get("强赎状态") or "").strip()

    bond_name = str(record.get("债券简称") or "")
    delist_date = _parse_date(record.get("退市日期"))
    expire_date = _parse_date(record.get("到期日期"))
    listing_date = _parse_date(record.get("上市日期"))
    bond_price = _finite_float(record.get("债现价"))

    failures: list[str] = []
    missing: list[str] = []

    is_expired = expire_date is not None and expire_date <= evaluation_date
    # 价格接口偶尔会给出占位价；没有有效上市日期时，不能仅凭价格
    # 把未上市债券当作在市候选。
    is_pending = listing_date is None
    is_active = not delist_date and "退" not in bond_name and not is_expired and not is_pending

    if delist_date or "退" in bond_name:
        failures.append("已退市，不属于在市候选")
    elif is_expired:
        failures.append("已到期，不属于在市候选")
    elif is_pending:
        failures.append("尚未上市或缺少可证明已上市的价格数据")

    if pretax_ytm is None:
        missing.append("缺少税前到期收益率")
    elif pretax_ytm < MIN_PRETAX_YTM:
        failures.append("税前到期收益率低于 0%")

    if remaining_scale is None:
        missing.append("缺少剩余规模")
    elif remaining_scale > MAX_REMAINING_SCALE:
        failures.append("剩余规模大于 3 亿元")

    if remaining_years is None:
        missing.append("缺少有效到期日期，无法计算剩余期限")
    elif remaining_years < MIN_REMAINING_YEARS:
        failures.append("剩余期限不足 1.5 年")

    if strong_redeem_status in BLOCKED_STRONG_REDEEM_STATUSES:
        failures.append(f"当前处于{strong_redeem_status}状态")

    if failures:
        status = "fail"
        reasons = failures + missing
    elif missing:
        status = "incomplete"
        reasons = missing
    else:
        status = "pass"
        reasons = ["满足 v1 初筛条件，仍需核查信用、负债、流动性及重大风险"]

    return {
        "version": SCREEN_VERSION,
        "status": status,
        "reasons": reasons,
        "metrics": {
            "pretax_ytm": pretax_ytm,
            "remaining_scale": remaining_scale,
            "remaining_years": round(remaining_years, 4) if remaining_years is not None else None,
            "strong_redeem_status": strong_redeem_status,
            "is_active": is_active,
        },
    }


def enrich_xiaokashu_screens(
    records: Iterable[Mapping[str, Any]],
    *,
    as_of: date | datetime | None = None,
) -> list[dict[str, Any]]:
    """Return copied records with a consistent ``xiaokashu_screen`` payload."""
    return [
        {
            **record,
            "xiaokashu_screen": evaluate_xiaokashu_screen(record, as_of=as_of),
        }
        for record in records
    ]
