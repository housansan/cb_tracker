import tempfile
import unittest
from datetime import date

from bond import db
from bond.xiaokashu_review import (
    ITEMS,
    REVIEW_VERSION,
    build_auto_fill,
    calculate_bottom_analysis,
    summarize_review,
    validate_bottom_analysis,
    validate_review_items,
)


def valid_item(value="已核查", *, status="verified", assessment="normal"):
    return {
        "value": value,
        "as_of": "2026-09-29",
        "source": "测试公告",
        "status": status,
        "assessment": assessment,
        "note": "",
        "reason": "",
    }


def complete_required_items():
    result = {}
    for item_id, definition in ITEMS.items():
        if not definition.get("required"):
            continue
        value = "已核查"
        if definition["type"] == "number":
            value = 1.0
        elif definition["type"] == "date":
            value = "2027-12-31"
        result[item_id] = valid_item(value)
    return result


class XiaokashuReviewTests(unittest.TestCase):
    def _bottom_payload(self, **overrides):
        payload = {
            "settlement_date": "2026-09-30",
            "bond_price": 100,
            "purchase_fee": 0,
            "target_yield_basis": "同期限利率与信用安全的测试依据",
            "target_yield_scenarios": [
                {"label": "合理情景", "yield_pct": 3.5},
                {"label": "压力情景", "yield_pct": 4.0},
            ],
            "cash_flows": [
                {"date": "2027-09-30", "amount": 2, "tax": 0, "fee": 0, "kind": "coupon"},
                {"date": "2028-09-30", "amount": 115, "tax": 0, "fee": 0,
                 "kind": "redemption", "includes_final_coupon": True},
            ],
            "sentimental": {"low": 96, "high": 103, "basis": "历史成交密集区", "invalidation": "信用恶化"},
            "market": {"window_start": "2025-09-30", "window_end": "2026-09-30",
                       "low_price": 98, "low_date": "2026-06-01", "source": "历史行情"},
        }
        payload.update(overrides)
        return payload

    def test_bottom_calculation_has_two_scenarios_and_taxed_result(self):
        result = calculate_bottom_analysis(self._bottom_payload())
        scenarios = result["calculation"]["rational_bottom_scenarios"]
        self.assertEqual(2, len(scenarios))
        self.assertIn("pretax_rational_bottom_price", scenarios[0])
        self.assertIn("after_tax_fee_rational_bottom_price", scenarios[0])
        self.assertEqual("处于感性区间", result["calculation"]["sentimental"]["position"])
        self.assertIn("实际最低成交价", result["calculation"]["market"]["status"])

    def test_bottom_missing_tax_and_fee_default_to_zero(self):
        payload = self._bottom_payload()
        payload["cash_flows"][1].pop("tax")
        payload["cash_flows"][1].pop("fee")
        result = calculate_bottom_analysis(payload)
        scenario = result["calculation"]["rational_bottom_scenarios"][0]
        self.assertIn("pretax_rational_bottom_price", scenario)
        self.assertIn("after_tax_fee_rational_bottom_price", scenario)
        self.assertEqual(0, result["purchase_fee"])
        self.assertEqual(0, result["cash_flows"][1]["tax"])
        self.assertEqual(0, result["cash_flows"][1]["fee"])

    def test_bottom_defaults_basis_and_rejects_duplicate_final_coupon_and_one_scenario(self):
        with self.assertRaisesRegex(ValueError, "目标收益率依据"):
            calculate_bottom_analysis(self._bottom_payload(target_yield_basis=""))
        with self.assertRaisesRegex(ValueError, "至少需要两个"):
            calculate_bottom_analysis(self._bottom_payload(target_yield_scenarios=[{"label": "单一", "yield_pct": 3}]))
        duplicate = self._bottom_payload()
        duplicate["cash_flows"].insert(1, {"date": "2028-09-30", "amount": 2, "kind": "coupon"})
        with self.assertRaisesRegex(ValueError, "不能在同日再次列入票息"):
            validate_bottom_analysis(duplicate)

    def test_dynamic_curve_generates_base_stress_extreme(self):
        payload = self._bottom_payload(
            target_yield_policy="dynamic_market_curve",
            target_yield_scenarios=None,
            target_yield_basis="",
            rate_benchmark={
                "category": "investment_grade_credit",
                "curve_name": "测试信用债曲线",
                "rate_pct": 2.75,
                "remaining_years": 2.4,
                "as_of": "2026-09-30",
                "source": "测试来源",
                "interpolation_method": "linear",
                "lower_tenor_years": 1,
                "upper_tenor_years": 3,
                "classification_reason": "普通民企代理曲线",
                "status": "provided",
            },
        )
        result = calculate_bottom_analysis(payload)
        scenarios = result["target_yield_scenarios"]
        self.assertEqual(["基准", "压力", "极端"], [item["label"] for item in scenarios])
        self.assertEqual([2.75, 3.25, 3.75], [item["yield_pct"] for item in scenarios])
        self.assertEqual([0, 50, 100], [item["spread_bps"] for item in scenarios])
        self.assertEqual("dynamic_market_curve", result["calculation"]["target_yield_policy"])
        self.assertIn("动态同期限市场曲线", result["target_yield_basis"])

    def test_dynamic_curve_rejects_missing_or_unreliable_benchmark(self):
        base = self._bottom_payload(target_yield_policy="dynamic_market_curve", target_yield_scenarios=None)
        with self.assertRaisesRegex(ValueError, "缺少 rate_benchmark"):
            calculate_bottom_analysis(base)
        base["rate_benchmark"] = {"category": "treasury", "status": "missing"}
        with self.assertRaisesRegex(ValueError, "状态不可靠"):
            calculate_bottom_analysis(base)

    def test_dynamic_curve_rejects_invalid_spread_order(self):
        payload = self._bottom_payload(
            target_yield_policy="dynamic_market_curve",
            target_yield_scenarios=None,
            rate_benchmark={"category": "treasury", "rate_pct": 2.0, "status": "provided"},
            stress_spread_bps=100,
            extreme_spread_bps=50,
        )
        with self.assertRaisesRegex(ValueError, "极端利差不能小于压力利差"):
            calculate_bottom_analysis(payload)

    def test_dynamic_curve_requires_reproducible_source_metadata(self):
        payload = self._bottom_payload(
            target_yield_policy="dynamic_market_curve",
            target_yield_scenarios=None,
            rate_benchmark={
                "category": "treasury", "rate_pct": 2.0, "status": "provided",
            },
        )
        with self.assertRaisesRegex(ValueError, "曲线名称"):
            calculate_bottom_analysis(payload)

    def test_validation_rejects_unknown_item_and_invalid_number(self):
        with self.assertRaisesRegex(ValueError, "未知核查项"):
            validate_review_items({"not_a_field": valid_item()})
        with self.assertRaisesRegex(ValueError, "需要有限数值"):
            validate_review_items({"bond_price": valid_item("not-number")})

    def test_special_status_requires_reason(self):
        item = valid_item("")
        item.update({"status": "not_announced", "source": "", "as_of": ""})
        with self.assertRaisesRegex(ValueError, "需要填写理由"):
            validate_review_items({"strong_redeem_status": item})

        item["reason"] = "尚未发现对应公告"
        normalized = validate_review_items({"strong_redeem_status": item})
        self.assertEqual("not_announced", normalized["strong_redeem_status"]["status"])

    def test_summary_precedence(self):
        complete = complete_required_items()
        self.assertEqual("complete", summarize_review(complete)["status"])

        provided = dict(complete)
        provided["repayment_path"] = valid_item("待核对", status="provided")
        self.assertEqual("manual_review", summarize_review(provided)["status"])

        incomplete = dict(complete)
        incomplete["repayment_path"] = {
            **valid_item(100), "status": "missing", "value": "", "source": "", "as_of": ""
        }
        self.assertEqual("incomplete", summarize_review(incomplete)["status"])

        hard_risk = dict(incomplete)
        hard_risk["major_risk"] = valid_item("存在无法估算的冻结风险", assessment="hard_risk")
        summary = summarize_review(hard_risk)
        self.assertEqual("hard_risk", summary["status"])
        self.assertIn("major_risk", summary["hard_risks"])

    def test_auto_fill_is_provided_not_verified(self):
        auto = build_auto_fill({
            "债券代码": "113000",
            "债券简称": "示例转债",
            "正股代码": "600000",
            "正股简称": "示例股份",
            "债现价": 103.2,
            "转股价": 9.8,
            "剩余规模": 2.5,
            "剩余年限": 2.1,
            "到期收益率": 0.3,
            "信用评级": "AA",
            "强赎状态": "",
            "回售状态": "",
            "付息信息": {"到期日": "20281231"},
        }, as_of=date(2026, 9, 29))

        self.assertTrue(auto)
        self.assertTrue(all(item["status"] == "provided" for item in auto.values()))
        self.assertTrue(all(item["assessment"] == "unknown" for item in auto.values()))
        self.assertEqual("2028-12-31", auto["maturity_date"]["value"])

    def test_auto_filled_objective_fields_do_not_block_review(self):
        items = complete_required_items()
        items.pop("bond_identity", None)
        items["bond_price"] = valid_item(100, status="provided")
        summary = summarize_review(items)
        self.assertEqual("complete", summary["status"])
        self.assertNotIn("bond_price", summary["incomplete"])

    def test_auto_only_field_can_be_filled_manually(self):
        normalized = validate_review_items({"bond_identity": valid_item("用户手填的债券身份")})
        self.assertEqual("用户手填的债券身份", normalized["bond_identity"]["value"])
        self.assertEqual("unknown", normalized["bond_identity"]["assessment"])


class XiaokashuReviewDbTests(unittest.TestCase):
    def setUp(self):
        self._old_conn = db._user_conn
        self._tmp = tempfile.TemporaryDirectory()
        db._user_conn = None
        db.init_user_db(self._tmp.name)

    def tearDown(self):
        if db._user_conn is not None:
            db._user_conn.close()
        db._user_conn = self._old_conn
        self._tmp.cleanup()

    def test_save_update_read_delete_and_bond_isolation(self):
        first = {"bond_identity": valid_item("甲转债（113001）")}
        second = {"bond_identity": valid_item("乙转债（113002）")}
        db.upsert_xiaokashu_review("113001", REVIEW_VERSION, first, "incomplete")
        db.upsert_xiaokashu_review("113002", REVIEW_VERSION, second, "incomplete")

        self.assertEqual(first, db.query_xiaokashu_review("113001", REVIEW_VERSION)["items"])
        self.assertEqual(second, db.query_xiaokashu_review("113002", REVIEW_VERSION)["items"])

        updated = {"bond_identity": valid_item("甲转债（已复核）")}
        db.upsert_xiaokashu_review("113001", REVIEW_VERSION, updated, "manual_review")
        saved = db.query_xiaokashu_review("113001", REVIEW_VERSION)
        self.assertEqual(updated, saved["items"])
        self.assertEqual("manual_review", saved["summary_status"])

        bottom = {"settlement_date": "2026-09-30", "target_yield_basis": "测试", "calculation": {"ok": True}}
        db.upsert_xiaokashu_review("113001", REVIEW_VERSION, updated, "manual_review", bottom_analysis=bottom)
        saved = db.query_xiaokashu_review("113001", REVIEW_VERSION)
        self.assertEqual(bottom, saved["bottom_analysis"])

        # Saving SOP items later preserves the independently saved bottom analysis.
        db.upsert_xiaokashu_review("113001", REVIEW_VERSION, first, "incomplete")
        self.assertEqual(bottom, db.query_xiaokashu_review("113001", REVIEW_VERSION)["bottom_analysis"])

        db.delete_xiaokashu_review("113001", REVIEW_VERSION)
        self.assertIsNone(db.query_xiaokashu_review("113001", REVIEW_VERSION))
        self.assertIsNotNone(db.query_xiaokashu_review("113002", REVIEW_VERSION))


if __name__ == "__main__":
    unittest.main()
