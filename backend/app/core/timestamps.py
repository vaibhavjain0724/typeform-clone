"""Normalize response timestamps to second precision ISO 8601 UTC."""

from datetime import datetime, timezone


def iso_utc(value: str | None) -> str | None:
    if value is None or value == "":
        return value
    parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        # Historical SQLite defaults wrote naive values that represented UTC.
        parsed = parsed.replace(tzinfo=timezone.utc)
    else:
        parsed = parsed.astimezone(timezone.utc)
    return parsed.isoformat(timespec="seconds").replace("+00:00", "Z")
