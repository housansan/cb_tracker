import unittest

from bond.api_utils import normalize_api_date, normalize_bond_code


class ApiUtilsTests(unittest.TestCase):
    def test_normalize_bond_code_accepts_exchange_prefix(self):
        self.assertEqual("113050", normalize_bond_code("sh113050"))
        self.assertEqual("123456", normalize_bond_code(" 123456 "))

    def test_normalize_bond_code_rejects_invalid_values(self):
        for value in ("", "123", "abc123", "sh12345"):
            with self.subTest(value=value):
                with self.assertRaises(ValueError):
                    normalize_bond_code(value)

    def test_normalize_api_date(self):
        self.assertEqual("20261201", normalize_api_date("2026-12-01", "start_date"))
        self.assertEqual("", normalize_api_date("", "start_date"))
        with self.assertRaises(ValueError):
            normalize_api_date("2026/12/01", "start_date")


if __name__ == "__main__":
    unittest.main()
