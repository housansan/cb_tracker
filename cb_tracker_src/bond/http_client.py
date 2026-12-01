"""Small shared HTTP client for external market-data requests."""

from __future__ import annotations

import logging
import time
from typing import Any

import requests

logger = logging.getLogger("bond_http")


class ExternalRequestError(RuntimeError):
    """Raised when an external data request fails after retries."""


def get_json(
    url: str,
    *,
    params: dict | None = None,
    headers: dict | None = None,
    timeout: float = 10,
    proxies: dict | None = None,
    retries: int = 3,
    retry_delay: float = 1.0,
) -> Any:
    """GET JSON with bounded retries and HTTP status validation."""
    last_error: Exception | None = None
    for attempt in range(1, max(1, retries) + 1):
        try:
            response = requests.get(
                url, params=params, headers=headers, timeout=timeout, proxies=proxies
            )
            response.raise_for_status()
            return response.json()
        except (requests.RequestException, ValueError) as exc:
            last_error = exc
            logger.warning(
                "external request failed attempt=%d/%d url=%s error=%s",
                attempt, max(1, retries), url, exc,
            )
            if attempt < max(1, retries):
                time.sleep(retry_delay)
    raise ExternalRequestError(f"external request failed: {url}") from last_error
