"""Shared validation helpers for public API parameters."""

import re


def normalize_bond_code(raw: str) -> str:
    """Validate a bond code and return the six-digit form."""
    value = str(raw or "").strip().lower()
    if value.startswith(("sh", "sz")):
        value = value[2:]
    if not re.fullmatch(r"\d{6}", value):
        raise ValueError("可转债代码必须是六位数字")
    return value


def normalize_api_date(raw: str, field_name: str) -> str:
    """Normalize YYYYMMDD / YYYY-MM-DD input, preserving empty values."""
    value = str(raw or "").strip().replace("-", "")
    if value and not re.fullmatch(r"\d{8}", value):
        raise ValueError(f"{field_name} 必须是 YYYYMMDD 或 YYYY-MM-DD")
    return value
