from __future__ import annotations

from datetime import date, datetime
import math
from typing import Any, Mapping


REVIEW_VERSION = "v1"
BOTTOM_DYNAMIC_POLICY = "dynamic_market_curve"
BOTTOM_CATEGORIES = {"treasury", "investment_grade_credit", "high_risk_credit"}
DEFAULT_STRESS_SPREAD_BPS = 50
DEFAULT_EXTREME_SPREAD_BPS = 100
FIELD_STATUSES = {
    "provided",
    "verified",
    "missing",
    "conflict",
    "not_announced",
    "not_applicable",
}
ASSESSMENTS = {"unknown", "normal", "soft_risk", "hard_risk"}

STATUS_LABELS = {
    "provided": "已提供",
    "verified": "已核验",
    "missing": "缺失",
    "conflict": "来源冲突",
    "not_announced": "尚未公告",
    "not_applicable": "不适用",
}

ASSESSMENT_LABELS = {
    "unknown": "待判断",
    "normal": "未发现异常",
    "soft_risk": "软性警报",
    "hard_risk": "发现硬伤",
}


SECTIONS = [
    {
        "id": "basic",
        "title": "1. 基础事实",
        "description": "先把身份、价格、期限、余额和条款摸清，系统带入值仍需核对来源。",
        "items": [
            {"id": "bond_identity", "label": "债券与正股身份", "type": "text", "required": False, "auto_only": True,
             "help": "核对债券代码/名称、正股代码/名称和交易市场。", "rule": "身份字段需与行情和公告一致；无固定数值门槛。"},
            {"id": "bond_price", "label": "转债现价", "type": "number", "required": False, "auto_only": True,
             "help": "记录每百元面值价格及精确行情时间。", "rule": "与理性、感性和市场底部比较；价格本身不构成安全判断。"},
            {"id": "conversion_price", "label": "最新转股价", "type": "number", "required": False, "auto_only": True,
             "help": "以最新生效的转股价公告为准。", "rule": "必须是最新生效口径；无固定数值门槛。"},
            {"id": "maturity_date", "label": "到期日", "type": "date", "required": False, "auto_only": True,
             "help": "核对募集说明书及后续公告。", "rule": "标的应仍在存续期；已到期或已退市不得作为候选。"},
            {"id": "remaining_years", "label": "剩余期限（年）", "type": "number", "required": False, "auto_only": True,
             "help": "按核查日到到期日计算。", "rule": "小卡叔初筛要求：剩余期限 ≥ 1.5 年；低于此值不通过初筛。"},
            {"id": "remaining_balance", "label": "剩余余额（亿元）", "type": "number", "required": False, "auto_only": True,
             "help": "注明余额对应的日期，不能用原发行规模代替。", "rule": "小卡叔初筛要求：剩余规模 ≤ 3 亿元；同时人工判断成交容量。"},
            {"id": "pretax_ytm", "label": "税前到期收益率（%）", "type": "number", "required": False, "auto_only": True,
             "help": "核对价格、剩余现金流和到期赎回口径。", "rule": "小卡叔初筛要求：税前到期收益率 ≥ 0%；正收益不等于信用安全。"},
            {"id": "bottom_price_reference", "label": "三个底部价格与当前价距离", "type": "text", "required": False, "auto_only": True,
             "help": "系统根据三个底部计算结果带入理性、感性和市场底部；结果仍需核对现金流、曲线和历史成交依据。", "rule": "当前价距压力底部的损失应可承受；三底接近只表示攻守条件改善，不代表可以买入。"},
            {"id": "rating", "label": "评级、展望与变化", "type": "text", "required": False,
             "help": "评级只作辅助，不能替代偿债能力核查。"},
            {"id": "strong_redeem_status", "label": "强赎状态与计数", "type": "text", "required": True,
             "help": "核对最新强赎/不强赎公告、计数和重置规则。", "rule": "不得处于强赎中或临近强赎；窗口和公告必须可验证。"},
            {"id": "putback_revision_status", "label": "回售与下修状态", "type": "text", "required": True,
             "help": "记录回售权利、下修条款和已披露决定。"},
        ],
    },
    {
        "id": "gates",
        "title": "2. 硬伤剔除",
        "description": "任一项经核验确认存在硬伤，应先停止普通低风险转债判断。",
        "items": [
            {"id": "repayment_path", "label": "可信兑付路径", "type": "text", "required": True,
             "hard_gate": True, "help": "核对可用现金、同期债务、经营现金流、授信和外部支持。"},
            {"id": "major_risk", "label": "重大风险与受偿顺序", "type": "text", "required": True,
             "hard_gate": True, "help": "检查造假、退市、诉讼、冻结、担保、违约及清偿顺序。"},
            {"id": "operation_window", "label": "关键操作窗口", "type": "text", "required": True,
             "hard_gate": True, "help": "核对最后交易、转股、回售、强赎及结算日期是否仍可执行。"},
            {"id": "liquidity_capacity", "label": "流动性承载能力", "type": "text", "required": True,
             "hard_gate": True, "help": "核对成交额、价差、停牌风险及计划仓位退出时间。"},
            {"id": "verifiable_commitment", "label": "修复依据可验证", "type": "text", "required": True,
             "hard_gate": True, "help": "不能只依赖电话表态、含糊承诺或无法验证的友好态度。"},
        ],
    },
    {
        "id": "defense",
        "title": "3. 防守与弹性",
        "description": "先看防得住，再看涨得动；题材和股东背景不能越过信用硬伤。",
        "items": [
            {"id": "maturity_defense", "label": "到期保本与失败情景", "type": "text", "required": True,
             "help": "说明防守底、压力情景损失、兑现时间和尾部风险。"},
            {"id": "small_balance_value", "label": "小余额与交易容量", "type": "text", "required": True,
             "help": "同时核对余额、交易市值、成交额和持有人集中度。"},
            {"id": "low_debt", "label": "低负债与现金覆盖", "type": "text", "required": True,
             "help": "结合可用现金、流动负债、有息债务和经营现金流判断。"},
            {"id": "historical_volatility", "label": "历史波动与活性", "type": "text", "required": False,
             "help": "记录历史波动、脉冲和活性是否仍存在。"},
            {"id": "theme", "label": "题材与催化", "type": "text", "required": False,
             "help": "题材仅作为额外期权，不能成为唯一估值依据。"},
            {"id": "shareholder_background", "label": "股东背景与行为", "type": "text", "required": False,
             "help": "核对控制人背景、历史行动、利益结构和兑现能力。"},
        ],
    },
    {
        "id": "execution",
        "title": "4. 执行与复核",
        "description": "把买点、卖点、失效条件和自身执行约束写清楚。",
        "items": [
            {"id": "planned_buy_price", "label": "计划买入价格与条件", "type": "text", "required": True,
             "help": "写明价格或事件触发条件，不以持仓成本替代判断。"},
            {"id": "upside_path", "label": "上涨路径", "type": "text", "required": True,
             "help": "区分正股、下修、促转股、小盘脉冲或规则事件。"},
            {"id": "sell_triggers", "label": "卖出与退出触发", "type": "text", "required": True,
             "help": "结合强赎计数、溢价、期限、流动性和规则窗口。"},
            {"id": "invalidation_signals", "label": "逻辑失效信号", "type": "text", "required": True,
             "help": "列出经营恶化、失信、活性消失或证据被推翻等条件。"},
            {"id": "execution_ability", "label": "个人执行能力", "type": "text", "required": False,
             "help": "说明盯盘、转股、回售、条件单和税务方面的约束。"},
            {"id": "portfolio_exposure", "label": "组合与相关风险暴露", "type": "text", "required": False,
             "help": "记录同主体、同行业和相似风险的现有敞口。"},
        ],
    },
]

ITEMS = {item["id"]: item for section in SECTIONS for item in section["items"]}


def checklist_definition() -> dict[str, Any]:
    return {
        "version": REVIEW_VERSION,
        "statuses": STATUS_LABELS,
        "assessments": ASSESSMENT_LABELS,
        "sections": SECTIONS,
    }


def _has_value(value: Any) -> bool:
    return value is not None and (not isinstance(value, str) or bool(value.strip()))


def _validate_value(item: Mapping[str, Any], value: Any) -> None:
    if not _has_value(value):
        raise ValueError(f'{item["label"]}：需要填写核查值')
    kind = item.get("type")
    if kind == "number":
        if isinstance(value, bool):
            raise ValueError(f'{item["label"]}：需要有限数值')
        try:
            number = float(value)
        except (TypeError, ValueError, OverflowError) as exc:
            raise ValueError(f'{item["label"]}：需要有限数值') from exc
        if not math.isfinite(number):
            raise ValueError(f'{item["label"]}：需要有限数值')
    elif kind == "date":
        try:
            date.fromisoformat(str(value))
        except ValueError as exc:
            raise ValueError(f'{item["label"]}：日期格式应为 YYYY-MM-DD') from exc
    elif not isinstance(value, str):
        raise ValueError(f'{item["label"]}：需要文本内容')


def validate_review_items(raw_items: Any) -> dict[str, dict[str, Any]]:
    if raw_items is None:
        return {}
    if not isinstance(raw_items, Mapping):
        raise ValueError("items 必须是对象")

    unknown = sorted(set(raw_items) - set(ITEMS))
    if unknown:
        raise ValueError(f"未知核查项：{', '.join(unknown)}")

    normalized: dict[str, dict[str, Any]] = {}
    for item_id, raw in raw_items.items():
        if not isinstance(raw, Mapping):
            raise ValueError(f"{item_id}：核查内容必须是对象")
        status = str(raw.get("status") or "missing")
        assessment = str(raw.get("assessment") or "unknown")
        if ITEMS[item_id].get("auto_only"):
            assessment = "unknown"
        if status not in FIELD_STATUSES:
            raise ValueError(f"{item_id}：无效资料状态")
        if assessment not in ASSESSMENTS:
            raise ValueError(f"{item_id}：无效风险判断")

        value = raw.get("value")
        as_of = str(raw.get("as_of") or "").strip()
        source = str(raw.get("source") or "").strip()
        note = str(raw.get("note") or "").strip()
        reason = str(raw.get("reason") or "").strip()

        if status in {"provided", "verified"}:
            _validate_value(ITEMS[item_id], value)
            if not as_of:
                raise ValueError(f'{ITEMS[item_id]["label"]}：需要数据时间或报告期')
            if not source:
                raise ValueError(f'{ITEMS[item_id]["label"]}：需要填写来源')
        if status in {"not_announced", "not_applicable"} and not reason:
            raise ValueError(f'{ITEMS[item_id]["label"]}：当前状态需要填写理由')

        normalized[item_id] = {
            "value": value,
            "as_of": as_of,
            "source": source,
            "status": status,
            "assessment": assessment,
            "note": note,
            "reason": reason,
        }
    return normalized


def summarize_review(items: Mapping[str, Mapping[str, Any]]) -> dict[str, Any]:
    required_ids = [item_id for item_id, item in ITEMS.items() if item.get("required")]
    completed_statuses = {"provided", "verified", "not_announced", "not_applicable"}
    resolved_statuses = {"verified", "not_announced", "not_applicable"}

    # 库里可能残留旧版本清单的条目或脏数据，汇总时直接忽略，避免整页打不开。
    items = {
        item_id: value
        for item_id, value in (items or {}).items()
        if item_id in ITEMS and isinstance(value, Mapping)
    }

    hard_risks = [
        item_id for item_id, value in items.items()
        if ITEMS[item_id].get("hard_gate")
        and value.get("status") == "verified"
        and value.get("assessment") == "hard_risk"
    ]
    incomplete = [
        item_id for item_id in required_ids
        if item_id not in items or items[item_id].get("status") not in completed_statuses
    ]
    completed_count = sum(
        1 for item_id in required_ids
        if item_id in items and items[item_id].get("status") in completed_statuses
    )
    verified_count = sum(
        1 for item_id in required_ids
        if item_id in items and items[item_id].get("status") in resolved_statuses
    )
    warnings = [
        item_id for item_id, value in items.items()
        if value.get("assessment") in {"soft_risk", "hard_risk"}
    ]
    pending_verification = [
        item_id for item_id in required_ids
        if item_id in items and items[item_id].get("status") == "provided"
    ]

    if hard_risks:
        status = "hard_risk"
        label = "发现硬伤"
    elif incomplete:
        status = "incomplete"
        label = "未完成"
    elif pending_verification or warnings:
        status = "manual_review"
        label = "待人工判断"
    else:
        status = "complete"
        label = "已完成核查"

    section_progress = []
    for section in SECTIONS:
        section_required = [item for item in section["items"] if item.get("required")]
        section_done = sum(
            1 for item in section_required
            if item["id"] in items and items[item["id"]].get("status") in completed_statuses
        )
        section_progress.append({
            "id": section["id"],
            "title": section["title"],
            "completed": section_done,
            "total": len(section_required),
        })

    return {
        "status": status,
        "label": label,
        "completed": completed_count,
        "verified": verified_count,
        "total": len(required_ids),
        "hard_risks": hard_risks,
        "warnings": warnings,
        "incomplete": incomplete,
        "pending_verification": pending_verification,
        "sections": section_progress,
    }


def _iso_date(value: Any) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    if not text:
        return None
    text = text[:10].replace("/", "-")
    if len(text) == 8 and text.isdigit():
        text = f"{text[:4]}-{text[4:6]}-{text[6:]}"
    try:
        return date.fromisoformat(text).isoformat()
    except ValueError:
        return None


def build_auto_fill(bond_info: Mapping[str, Any], *, as_of: date | datetime | None = None) -> dict[str, dict[str, Any]]:
    evaluation_date = as_of.date() if isinstance(as_of, datetime) else (as_of or date.today())
    pay_info = bond_info.get("付息信息") or {}
    bond_code = str(bond_info.get("债券代码") or "").zfill(6)
    identity_parts = [
        f'{bond_info.get("债券简称") or "未知转债"}（{bond_code}）',
        f'{bond_info.get("正股简称") or "未知正股"}（{str(bond_info.get("正股代码") or "").zfill(6)}）',
    ]
    raw = {
        "bond_identity": " / ".join(identity_parts),
        "bond_price": bond_info.get("债现价"),
        "conversion_price": bond_info.get("转股价"),
        "maturity_date": _iso_date(pay_info.get("到期日") or bond_info.get("到期日期")),
        "remaining_years": bond_info.get("剩余年限"),
        "remaining_balance": bond_info.get("剩余规模"),
        "pretax_ytm": bond_info.get("到期收益率"),
        "rating": bond_info.get("信用评级"),
        "strong_redeem_status": bond_info.get("强赎状态"),
    }
    putback = str(bond_info.get("回售状态") or "").strip()
    revision = "存在转股价调整记录" if bond_info.get("has_adj_logs") else "未发现转股价调整记录"
    raw["putback_revision_status"] = f"回售：{putback or '无可用数据'}；下修：{revision}"

    source = "系统现有可转债数据（自动带入，待人工核验）"
    result: dict[str, dict[str, Any]] = {}
    for item_id, value in raw.items():
        if not _has_value(value):
            continue
        result[item_id] = {
            "value": value,
            "as_of": evaluation_date.isoformat(),
            "source": source,
            "status": "provided",
            "assessment": "unknown",
            "note": "",
            "reason": "",
        }
    return result


def _finite_number(
    value: Any,
    name: str,
    *,
    minimum: float | None = None,
    maximum: float | None = None,
) -> float:
    if isinstance(value, bool):
        raise ValueError(f"{name}：需要有限数值")
    try:
        number = float(value)
    except (TypeError, ValueError, OverflowError) as exc:
        raise ValueError(f"{name}：需要有限数值") from exc
    if not math.isfinite(number):
        raise ValueError(f"{name}：需要有限数值")
    if minimum is not None and number < minimum:
        raise ValueError(f"{name}：必须大于等于 {minimum}")
    if maximum is not None and number > maximum:
        raise ValueError(f"{name}：必须小于等于 {maximum}")
    return number


def _required_iso_date(value: Any, name: str) -> date:
    try:
        return date.fromisoformat(str(value))
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{name}：日期格式应为 YYYY-MM-DD") from exc


def validate_bottom_analysis(raw: Any) -> dict[str, Any]:
    """Validate and normalize persisted bottom-analysis inputs.

    Missing purchase/tax/fee values are normalized to zero so the default
    coupon schedule can be calculated immediately. Users can overwrite them
    with actual costs before treating the result as a net estimate. Flows that
    omit tax or fee clear ``tax_complete``, which makes the calculation attach
    a note instead of presenting the zero-tax number as a true net figure.
    """
    if raw is None:
        raw = {}
    if not isinstance(raw, Mapping):
        raise ValueError("bottom_analysis 必须是对象")

    settlement = _required_iso_date(raw.get("settlement_date"), "结算日")
    policy = str(raw.get("target_yield_policy") or "").strip() or None
    dynamic_meta = None
    if policy == BOTTOM_DYNAMIC_POLICY:
        benchmark_raw = raw.get("rate_benchmark")
        if not isinstance(benchmark_raw, Mapping):
            raise ValueError("动态收益率缺少 rate_benchmark；不能回退到固定历史收益率")
        status = str(benchmark_raw.get("status") or "provided").strip()
        if status != "provided":
            raise ValueError("动态收益率基准状态不可靠；不能计算理性底部")
        category = str(benchmark_raw.get("category") or "").strip()
        if category not in BOTTOM_CATEGORIES:
            raise ValueError("rate_benchmark.category 必须是 treasury/investment_grade_credit/high_risk_credit")
        if benchmark_raw.get("rate_pct") in (None, ""):
            raise ValueError("动态收益率缺少 rate_benchmark.rate_pct；不能回退到固定历史收益率")
        rate_pct = _finite_number(
            benchmark_raw.get("rate_pct"), "rate_benchmark.rate_pct", minimum=-99, maximum=1000
        )
        if rate_pct <= -100:
            raise ValueError("rate_benchmark.rate_pct 必须大于 -100%")
        stress_spread = _finite_number(
            raw.get("stress_spread_bps", DEFAULT_STRESS_SPREAD_BPS),
            "压力利差（bp）", minimum=0,
        )
        extreme_spread = _finite_number(
            raw.get("extreme_spread_bps", DEFAULT_EXTREME_SPREAD_BPS),
            "极端利差（bp）", minimum=0,
        )
        if extreme_spread < stress_spread:
            raise ValueError("极端利差不能小于压力利差")
        # 动态曲线必须能被复核，不能只提交一个裸收益率数字。
        for key, label in (
            ("curve_name", "曲线名称"),
            ("as_of", "曲线数据日期"),
            ("source", "曲线来源"),
            ("interpolation_method", "曲线插值方式"),
        ):
            if benchmark_raw.get(key) in (None, ""):
                raise ValueError(f"动态收益率缺少 {label}，无法复核曲线口径")
        _required_iso_date(benchmark_raw.get("as_of"), "曲线数据日期")
        dynamic_meta = {
            key: benchmark_raw.get(key)
            for key in (
                "category", "curve_name", "rate_pct", "remaining_years", "as_of", "source",
                "interpolation_method", "lower_tenor_years", "upper_tenor_years",
                "classification_reason", "status",
            )
            if benchmark_raw.get(key) not in (None, "")
        }
        dynamic_meta["status"] = status
        raw_scenarios = [
            {"label": "基准", "yield_pct": rate_pct, "spread_bps": 0},
            {"label": "压力", "yield_pct": rate_pct + stress_spread / 100, "spread_bps": stress_spread},
            {"label": "极端", "yield_pct": rate_pct + extreme_spread / 100, "spread_bps": extreme_spread},
        ]
        basis = str(raw.get("target_yield_basis") or "").strip()
        if not basis:
            curve_name = dynamic_meta.get("curve_name") or category
            as_of = dynamic_meta.get("as_of") or "未提供日期"
            source = dynamic_meta.get("source") or "未提供来源"
            basis = (
                f"动态同期限市场曲线：{curve_name}，数据日期 {as_of}，来源 {source}；"
                f"基准、压力和极端情景分别加 {stress_spread:g}bp / {extreme_spread:g}bp。"
            )
    elif policy:
        raise ValueError("target_yield_policy 只能是 dynamic_market_curve")
    else:
        raw_scenarios = raw.get("target_yield_scenarios")
        basis = str(raw.get("target_yield_basis") or "").strip()
        if not basis:
            raise ValueError("必须填写目标收益率依据；不能无依据套用历史收益率")

    if not isinstance(raw_scenarios, list) or len(raw_scenarios) < 2:
        raise ValueError("至少需要两个目标收益率情景")
    scenarios = []
    for index, scenario in enumerate(raw_scenarios):
        if not isinstance(scenario, Mapping):
            raise ValueError(f"收益率情景 {index + 1} 必须是对象")
        label = str(scenario.get("label") or "").strip()
        if not label:
            raise ValueError(f"收益率情景 {index + 1} 缺少名称")
        yield_pct = _finite_number(
            scenario.get("yield_pct"), f"收益率情景 {index + 1}", minimum=-99, maximum=1000
        )
        if yield_pct <= -100:
            raise ValueError(f"收益率情景 {index + 1} 必须大于 -100%")
        item = {"label": label, "yield_pct": yield_pct}
        if "spread_bps" in scenario:
            item["spread_bps"] = _finite_number(scenario["spread_bps"], f"收益率情景 {index + 1} 利差", minimum=0)
        scenarios.append(item)

    raw_flows = raw.get("cash_flows")
    if not isinstance(raw_flows, list) or not raw_flows:
        raise ValueError("cash_flows 需要非空列表")
    flows = []
    redemption_dates_with_coupon = set()
    has_redemption = False
    all_net_complete = True
    for index, flow in enumerate(raw_flows):
        if not isinstance(flow, Mapping):
            raise ValueError(f"现金流 {index + 1} 必须是对象")
        flow_date = _required_iso_date(flow.get("date"), f"现金流 {index + 1} 日期")
        if flow_date <= settlement:
            raise ValueError("底部测算只纳入结算日后有权取得的现金流")
        amount = _finite_number(
            flow.get("amount"), f"现金流 {index + 1} 金额", minimum=0, maximum=1e9
        )
        kind = str(flow.get("kind") or "")
        if kind not in {"coupon", "redemption", "other"}:
            raise ValueError("现金流类型只能是 coupon/redemption/other")
        includes_final_coupon = flow.get("includes_final_coupon")
        if kind == "redemption":
            if not isinstance(includes_final_coupon, bool):
                raise ValueError("赎回现金流必须明确是否含末期利息")
            has_redemption = True
            if includes_final_coupon:
                redemption_dates_with_coupon.add(flow_date)

        item = {
            "date": flow_date.isoformat(),
            "amount": amount,
            "kind": kind,
        }
        if kind == "redemption":
            item["includes_final_coupon"] = includes_final_coupon
        tax_value = flow.get("tax", 0)
        fee_value = flow.get("fee", 0)
        if ("tax" not in flow or tax_value in (None, "")
                or "fee" not in flow or fee_value in (None, "")):
            # 缺税额或费用时不能把折现结果当成税后净额口径。
            all_net_complete = False
        item["tax"] = 0 if tax_value in (None, "") else _finite_number(
            tax_value, f"现金流 {index + 1} 税费", minimum=0, maximum=1e9
        )
        item["fee"] = 0 if fee_value in (None, "") else _finite_number(
            fee_value, f"现金流 {index + 1} 费用", minimum=0, maximum=1e9
        )
        flows.append(item)

    if not has_redemption:
        raise ValueError("现金流缺少 redemption 终值")
    if any(
        flow["kind"] == "coupon" and _required_iso_date(flow["date"], "现金流日期") in redemption_dates_with_coupon
        for flow in flows
    ):
        raise ValueError("赎回金额已含末期利息，不能在同日再次列入票息")

    normalized: dict[str, Any] = {
        "settlement_date": settlement.isoformat(),
        "bond_price": None,
        "purchase_fee": 0,
        "target_yield_basis": basis,
        "target_yield_scenarios": scenarios,
        "target_yield_policy": policy,
        "cash_flows": flows,
        "sentimental": {},
        "market": {},
    }
    if dynamic_meta is not None:
        normalized["rate_benchmark"] = dynamic_meta
        normalized["stress_spread_bps"] = stress_spread
        normalized["extreme_spread_bps"] = extreme_spread
    if raw.get("bond_price") is not None and raw.get("bond_price") != "":
        normalized["bond_price"] = _finite_number(raw.get("bond_price"), "当前价格", minimum=0)
    if raw.get("purchase_fee") not in (None, ""):
        normalized["purchase_fee"] = _finite_number(raw.get("purchase_fee"), "买入费用", minimum=0)

    sentimental_raw = raw.get("sentimental") or {}
    if not isinstance(sentimental_raw, Mapping):
        raise ValueError("感性底部必须是对象")
    sentimental = {"low": None, "high": None, "basis": "", "invalidation": ""}
    for key in ("low", "high"):
        if sentimental_raw.get(key) not in (None, ""):
            sentimental[key] = _finite_number(sentimental_raw[key], f"感性底部{key}", minimum=0)
    if sentimental["low"] is not None and sentimental["high"] is not None and sentimental["low"] > sentimental["high"]:
        raise ValueError("感性底部下限不能高于上限")
    sentimental["basis"] = str(sentimental_raw.get("basis") or "").strip()
    sentimental["invalidation"] = str(sentimental_raw.get("invalidation") or "").strip()
    normalized["sentimental"] = sentimental

    market_raw = raw.get("market") or {}
    if not isinstance(market_raw, Mapping):
        raise ValueError("市场底部必须是对象")
    market = {
        "window_start": str(market_raw.get("window_start") or "").strip(),
        "window_end": str(market_raw.get("window_end") or "").strip(),
        "low_price": None,
        "low_date": str(market_raw.get("low_date") or "").strip(),
        "source": str(market_raw.get("source") or "").strip(),
        "note": str(market_raw.get("note") or "").strip(),
    }
    if market_raw.get("low_price") not in (None, ""):
        market["low_price"] = _finite_number(market_raw["low_price"], "市场底部最低价", minimum=0)
    normalized["market"] = market
    normalized["tax_complete"] = bool(all_net_complete)
    return normalized


def calculate_bottom_analysis(raw: Any) -> dict[str, Any]:
    """Calculate rational bottom scenarios and describe the other two bottoms."""
    data = validate_bottom_analysis(raw)
    settlement = date.fromisoformat(data["settlement_date"])
    gross_flows = [
        (_required_iso_date(flow["date"], "现金流日期"), flow["amount"])
        for flow in data["cash_flows"]
    ]
    net_complete = data["tax_complete"]
    net_flows = [
        (_required_iso_date(flow["date"], "现金流日期"), flow["amount"] - flow["tax"] - flow["fee"])
        for flow in data["cash_flows"]
    ]
    current_price = data.get("bond_price")
    results = []
    for scenario in data["target_yield_scenarios"]:
        rate = scenario["yield_pct"] / 100
        pretax = sum(amount / (1 + rate) ** ((day - settlement).days / 365.0) for day, amount in gross_flows)
        item = {
            "label": scenario["label"],
            "target_yield_pct": scenario["yield_pct"],
            "pretax_rational_bottom_price": round(pretax, 4),
        }
        if data.get("target_yield_policy") == BOTTOM_DYNAMIC_POLICY:
            item["spread_bps"] = scenario.get("spread_bps", 0)
            item["rate_benchmark"] = data.get("rate_benchmark", {})
        if current_price is not None and current_price > 0:
            item["pretax_distance"] = round(current_price - pretax, 4)
            item["pretax_downside_pct"] = round((pretax / current_price - 1) * 100, 4)
        net = sum(amount / (1 + rate) ** ((day - settlement).days / 365.0) for day, amount in net_flows)
        net -= data["purchase_fee"] or 0
        item["after_tax_fee_rational_bottom_price"] = round(net, 4)
        if current_price is not None and current_price > 0:
            item["after_tax_fee_distance"] = round(current_price - net, 4)
            item["after_tax_fee_downside_pct"] = round((net / current_price - 1) * 100, 4)
        if not net_complete:
            # 未填税费的现金流按 0 计算，此时「税后」只是口径占位，不是真实净额。
            item["net_note"] = "部分现金流未填税额或费用，已按 0 计算，税后结果不能当作净额口径。"
        results.append(item)

    sentimental = data["sentimental"]
    if current_price is not None and sentimental["low"] is not None and sentimental["high"] is not None:
        if current_price < sentimental["low"]:
            sentimental["position"] = "低于感性区间"
        elif current_price <= sentimental["high"]:
            sentimental["position"] = "处于感性区间"
        else:
            sentimental["position"] = "高于感性区间"
    market = data["market"]
    if market.get("low_price") is None:
        market["status"] = "未加载历史行情，无法确认市场底部"
    else:
        market["status"] = "当前查询区间的实际最低成交价，不代表未来最低价"

    data["calculation"] = {
        "rational_bottom_scenarios": results,
        "sentimental": sentimental,
        "market": market,
        "bottom_model": "理性底部按目标到期收益率折现逐笔现金流；感性底部为经验区间；市场底部为实际成交观察。",
        "boundary": "底部计算不证明现金流一定兑现，也不构成买入建议。",
    }
    if data.get("target_yield_policy") == BOTTOM_DYNAMIC_POLICY:
        data["calculation"]["target_yield_policy"] = BOTTOM_DYNAMIC_POLICY
        data["calculation"]["rate_benchmark"] = data.get("rate_benchmark", {})
    return data
