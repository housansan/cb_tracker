import unittest
from unittest.mock import Mock, patch

import requests

from bond.http_client import ExternalRequestError, get_json


class HttpClientTests(unittest.TestCase):
    def test_get_json_checks_status_and_returns_json(self):
        response = Mock()
        response.json.return_value = {"ok": True}
        with patch("bond.http_client.requests.get", return_value=response) as request:
            self.assertEqual({"ok": True}, get_json("https://example.test", retries=1))
        response.raise_for_status.assert_called_once_with()
        request.assert_called_once()

    def test_get_json_retries_then_raises(self):
        error = requests.Timeout("timeout")
        with patch("bond.http_client.requests.get", side_effect=error) as request:
            with patch("bond.http_client.time.sleep"):
                with self.assertRaises(ExternalRequestError):
                    get_json("https://example.test", retries=2, retry_delay=0)
        self.assertEqual(2, request.call_count)


if __name__ == "__main__":
    unittest.main()
