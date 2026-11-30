import sys
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from bond.xiaokashu_screener import (
    enrich_xiaokashu_screens,
    evaluate_xiaokashu_screen,
)


AS_OF = date(2026, 1, 1)


def candidate(**overrides):
    record = {
        "债券简称": "示例转债",
        "债现价": 105.0,
        "到期收益率": 0.0,
        "剩余规模": 3.0,
        "剩余年限": 1.5,
        "上市日期": "20240101",
        "退市日期": "",
        "到期日期": "20270703",
        "强赎状态": "",
    }
    record.update(overrides)
    return record


class XiaokashuScreenTests(unittest.TestCase):
    def test_boundary_values_pass(self):
        result = evaluate_xiaokashu_screen(candidate(), as_of=AS_OF)

        self.assertEqual("pass", result["status"])
        self.assertEqual("v1", result["version"])
        self.assertEqual(0.0, result["metrics"]["pretax_ytm"])
        self.assertEqual(3.0, result["metrics"]["remaining_scale"])
        self.assertEqual(1.5, result["metrics"]["remaining_years"])

    def test_each_numeric_rule_can_fail(self):
        cases = [
            (candidate(**{"到期收益率": -0.01}), "税前到期收益率低于 0%"),
            (candidate(**{"剩余规模": 3.01}), "剩余规模大于 3 亿元"),
            (candidate(**{"剩余年限": 1.49}), "剩余期限不足 1.5 年"),
        ]

        for record, reason in cases:
            with self.subTest(reason=reason):
                result = evaluate_xiaokashu_screen(record, as_of=AS_OF)
                self.assertEqual("fail", result["status"])
                self.assertIn(reason, result["reasons"])

    def test_strong_redeem_statuses_fail(self):
        for status in ("强赎中", "临近强赎"):
            with self.subTest(status=status):
                result = evaluate_xiaokashu_screen(
                    candidate(**{"强赎状态": status}), as_of=AS_OF
                )
                self.assertEqual("fail", result["status"])
                self.assertIn(f"当前处于{status}状态", result["reasons"])

    def test_missing_key_metric_is_incomplete(self):
        result = evaluate_xiaokashu_screen(
            candidate(**{"到期收益率": None}), as_of=AS_OF
        )

        self.assertEqual("incomplete", result["status"])
        self.assertIn("缺少税前到期收益率", result["reasons"])

    def test_delisted_expired_and_pending_bonds_fail(self):
        cases = [
            candidate(**{"退市日期": "20251231"}),
            candidate(**{"到期日期": "20251231", "剩余年限": None}),
            candidate(**{"上市日期": "", "债现价": None}),
        ]

        for record in cases:
            with self.subTest(record=record):
                result = evaluate_xiaokashu_screen(record, as_of=AS_OF)
                self.assertEqual("fail", result["status"])
                self.assertFalse(result["metrics"]["is_active"])

    def test_missing_listing_date_fails_even_when_price_is_present(self):
        result = evaluate_xiaokashu_screen(
            candidate(**{"上市日期": "", "债现价": 101.2}), as_of=AS_OF
        )
        self.assertEqual("fail", result["status"])
        self.assertFalse(result["metrics"]["is_active"])
        self.assertTrue(any("尚未上市" in reason for reason in result["reasons"]))

    def test_db_and_fallback_record_shapes_get_same_payload(self):
        db_record = candidate()
        fallback_record = dict(candidate())

        enriched_db = enrich_xiaokashu_screens([db_record], as_of=AS_OF)[0]
        enriched_fallback = enrich_xiaokashu_screens([fallback_record], as_of=AS_OF)[0]

        self.assertEqual(
            enriched_db["xiaokashu_screen"],
            enriched_fallback["xiaokashu_screen"],
        )
        self.assertNotIn("xiaokashu_screen", db_record)
        self.assertNotIn("xiaokashu_screen", fallback_record)


if __name__ == "__main__":
    unittest.main()
