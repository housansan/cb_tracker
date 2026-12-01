import unittest

from app import app


class ApiValidationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = app.test_client()

    def test_history_rejects_invalid_code_before_network(self):
        response = self.client.get("/api/history?bond_code=123")
        self.assertEqual(400, response.status_code)
        self.assertFalse(response.get_json()["success"])

    def test_history_rejects_invalid_date_range(self):
        response = self.client.get(
            "/api/history?bond_code=113050&start_date=20261202&end_date=20261201"
        )
        self.assertEqual(400, response.status_code)
        self.assertIn("start_date", response.get_json()["message"])

    def test_detail_rejects_invalid_code(self):
        response = self.client.get("/api/bond_info?bond_code=abc")
        self.assertEqual(400, response.status_code)


if __name__ == "__main__":
    unittest.main()
