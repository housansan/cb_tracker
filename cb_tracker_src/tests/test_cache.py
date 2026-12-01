import json
import os
import tempfile
import unittest
from datetime import date, timedelta
from unittest.mock import patch

from bond import cache


class CacheTests(unittest.TestCase):
    def setUp(self):
        with cache._cache_lock:
            cache._cache.clear()

    def test_memory_cache_is_invalidated_on_date_change(self):
        cache.set_cache("today", {"ok": True})
        self.assertEqual({"ok": True}, cache.get_cache("today"))
        with patch("bond.cache.date") as mocked_date:
            mocked_date.today.return_value = date.today() + timedelta(days=1)
            self.assertIsNone(cache.get_cache("today"))

    def test_file_cache_write_is_valid_json_and_no_temp_files_remain(self):
        with tempfile.TemporaryDirectory() as tmpdir, patch.object(cache, "_LOCAL_CACHE_DIR", tmpdir):
            cache.write_local_cache("history:test", {"value": [1, 2, 3]})
            self.assertEqual({"value": [1, 2, 3]}, cache.read_local_cache("history:test"))
            files = os.listdir(os.path.join(tmpdir, "misc"))
            self.assertEqual(["history_test.json"], files)
            with open(os.path.join(tmpdir, "misc", "history_test.json"), encoding="utf-8") as fh:
                self.assertEqual({"value": [1, 2, 3]}, json.load(fh))


if __name__ == "__main__":
    unittest.main()
