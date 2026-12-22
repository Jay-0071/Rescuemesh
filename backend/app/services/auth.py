"""Operator password hashing and HMAC-signed bearer token helpers (stdlib only)."""

import base64
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import secrets
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models.user import User

_EPHEMERAL_SECRET = secrets.token_urlsafe(32)
_PBKDF2_ITERATIONS = 120_000


@dataclass(frozen=True)
class TokenPayload:
    """Verified bearer token claims."""

    user_id: uuid.UUID
    username: str
    role: str
    exp: int


def _signing_key(settings: Settings) -> bytes:
    secret = settings.auth_secret_key.strip() or _EPHEMERAL_SECRET
    return secret.encode("utf-8")


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(text: str) -> bytes:
    padding = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode((text + padding).encode("ascii"))


def hash_password(password: str) -> str:
    """Hash a password using PBKDF2-HMAC-SHA256 with a random 16-byte salt."""
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, _PBKDF2_ITERATIONS
    )
    return f"pbkdf2_sha256${_PBKDF2_ITERATIONS}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against a stored PBKDF2 hash."""
    parts = stored_hash.split("$")
    if len(parts) != 4 or parts[0] != "pbkdf2_sha256":
        return False
    try:
        iterations = int(parts[1])
        salt = bytes.fromhex(parts[2])
        expected = bytes.fromhex(parts[3])
    except ValueError:
        return False

    candidate = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, iterations
    )
    return hmac.compare_digest(candidate, expected)


def create_access_token(
    user: User, settings: Settings, *, now: datetime | None = None
) -> str:
    """Issue an HMAC-SHA256 signed token for an authenticated user."""
    ref_now = now or datetime.now(timezone.utc)
    exp = int((ref_now + timedelta(hours=settings.auth_token_ttl_hours)).timestamp())
    claims = {
        "sub": str(user.id),
        "username": user.username,
        "role": user.role,
        "exp": exp,
    }
    payload_part = _b64url_encode(
        json.dumps(claims, separators=(",", ":"), sort_keys=True).encode("utf-8")
    )
    sig = hmac.new(
        _signing_key(settings), payload_part.encode("ascii"), hashlib.sha256
    ).digest()
    return f"{payload_part}.{_b64url_encode(sig)}"


def decode_access_token(
    token: str, settings: Settings, *, now: datetime | None = None
) -> TokenPayload:
    """Validate token signature and expiry and return decoded claims."""
    parts = token.split(".")
    if len(parts) != 2:
        raise ValueError("Invalid token format")

    payload_part, sig_part = parts
    expected_sig = hmac.new(
        _signing_key(settings), payload_part.encode("ascii"), hashlib.sha256
    ).digest()
    try:
        actual_sig = _b64url_decode(sig_part)
    except Exception as exc:
        raise ValueError("Malformed token signature") from exc

    if not hmac.compare_digest(actual_sig, expected_sig):
        raise ValueError("Invalid token signature")

    try:
        data = json.loads(_b64url_decode(payload_part).decode("utf-8"))
        user_id = uuid.UUID(str(data["sub"]))
        username = str(data["username"])
        role = str(data["role"])
        exp = int(data["exp"])
    except Exception as exc:
        raise ValueError("Malformed token claims") from exc

    ref_now = now or datetime.now(timezone.utc)
    if exp <= int(ref_now.timestamp()):
        raise ValueError("Token expired")

    return TokenPayload(user_id=user_id, username=username, role=role, exp=exp)


def ensure_dev_operator(db: Session, settings: Settings) -> User | None:
    """Create the configured dev operator user if credentials are set in .env."""
    username = settings.dev_operator_username.strip()
    password = settings.dev_operator_password
    if not username or not password:
        return None

    existing = db.scalar(select(User).where(User.username == username))
    if existing is not None:
        return existing

    user = User(
        username=username,
        full_name="RESCUEMESH Operator",
        role="operator",
        password_hash=hash_password(password),
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user
