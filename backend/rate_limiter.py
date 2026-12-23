"""In-memory sliding-window rate limiter keyed by client IP / pseudonymous token."""

from __future__ import annotations

import threading
import time
from collections import defaultdict, deque
from typing import Deque, Dict, Tuple


class SlidingWindowRateLimiter:
    def __init__(self) -> None:
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def allow(self, key: str, limit: int, window_sec: float = 60.0, now: float | None = None) -> Tuple[bool, int]:
        """
        Records a hit for `key` if under `limit` within `window_sec`.
        Returns `(allowed, retry_after_seconds)`.
        """
        current = time.monotonic() if now is None else now
        cutoff = current - window_sec

        with self._lock:
            q = self._hits[key]
            while q and q[0] <= cutoff:
                q.popleft()
            if len(q) >= limit:
                retry_after = max(1, int(window_sec - (current - q[0])) + 1)
                return False, retry_after
            q.append(current)
            return True, 0

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()
