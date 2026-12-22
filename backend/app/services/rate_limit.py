"""In-memory sliding-window rate limiting and suspected spam detection."""

from collections import defaultdict, deque
import math
import re
import threading
import time

_WINDOW_SECONDS = 60.0
_LOCK = threading.Lock()
_BUCKETS: dict[tuple[str, str], deque[float]] = defaultdict(deque)

_URL_RE = re.compile(r"https?://\S+", re.IGNORECASE)
_PROMO_SPAM_RE = re.compile(
    r"\b(?:buy now|click here|free prize|casino|crypto giveaway|earn fast)\b",
    re.IGNORECASE,
)


def reset_rate_limiter() -> None:
    """Clear tracked request timestamps (used by tests)."""
    with _LOCK:
        _BUCKETS.clear()


def check_rate_limit(
    bucket: str,
    client_ip: str,
    limit_per_minute: int,
    *,
    now_monotonic: float | None = None,
) -> tuple[bool, int, int]:
    """Record a request and return (allowed, retry_after_seconds, count_in_window)."""
    now = time.monotonic() if now_monotonic is None else now_monotonic
    cutoff = now - _WINDOW_SECONDS
    key = (bucket, client_ip or "unknown")

    with _LOCK:
        queue = _BUCKETS[key]
        while queue and queue[0] <= cutoff:
            queue.popleft()

        if len(queue) >= limit_per_minute:
            retry_after = max(1, math.ceil(_WINDOW_SECONDS - (now - queue[0])))
            return False, retry_after, len(queue)

        queue.append(now)
        return True, 0, len(queue)


def detect_spam_signals(
    description: str,
    *,
    count_in_window: int,
    burst_threshold: int,
) -> str | None:
    """Flag suspected spam bursts or promo/URL patterns without deleting the report."""
    urls = _URL_RE.findall(description)
    if _PROMO_SPAM_RE.search(description) or len(urls) >= 2:
        return "Suspected promotional or URL spam pattern; queued for operator review."
    if count_in_window >= burst_threshold:
        return (
            f"High submission burst ({count_in_window} requests/min from same IP); "
            "flagged for operator review."
        )
    return None
