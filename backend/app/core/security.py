import hashlib
import hmac
import secrets
from base64 import urlsafe_b64decode, urlsafe_b64encode
from typing import Any

from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer

from app.core.config import Settings

SESSION_COOKIE = "sable_session"
CSRF_COOKIE = "sable_csrf"
REFRESH_COOKIE = "sable_refresh"

SCRYPT_N = 16_384
SCRYPT_R = 8
SCRYPT_P = 1
SCRYPT_DKLEN = 64


def digest_user_code(code: str, pepper: str) -> str:
    return hmac.new(pepper.encode(), code.encode(), hashlib.sha256).hexdigest()


def digest_secret(value: str, pepper: str) -> str:
    return hmac.new(pepper.encode(), value.encode(), hashlib.sha256).hexdigest()


def normalize_email(email: str) -> str:
    return email.strip().casefold()


def _b64(value: bytes) -> str:
    return urlsafe_b64encode(value).decode().rstrip("=")


def _unb64(value: str) -> bytes:
    return urlsafe_b64decode(value + "=" * (-len(value) % 4))


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    hashed = hashlib.scrypt(
        password.encode(),
        salt=salt,
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
        dklen=SCRYPT_DKLEN,
    )
    return f"scrypt$1${SCRYPT_N}${SCRYPT_R}${SCRYPT_P}${_b64(salt)}${_b64(hashed)}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algorithm, version, n_value, r_value, p_value, salt_value, hash_value = stored_hash.split(
            "$"
        )
        if algorithm != "scrypt" or version != "1":
            return False
        expected = _unb64(hash_value)
        candidate = hashlib.scrypt(
            password.encode(),
            salt=_unb64(salt_value),
            n=int(n_value),
            r=int(r_value),
            p=int(p_value),
            dklen=len(expected),
        )
        return secrets.compare_digest(candidate, expected)
    except Exception:
        return False


class SessionSigner:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.serializer = URLSafeTimedSerializer(settings.session_secret, salt="sable-session-v1")

    def sign(self, session_id: str) -> str:
        return self.serializer.dumps({"sid": session_id})

    def unsign(self, value: str, max_age_seconds: int | None = None) -> str | None:
        try:
            payload = self.serializer.loads(
                value, max_age=max_age_seconds or self.settings.session_max_age_seconds
            )
        except (BadSignature, SignatureExpired):
            return None
        session_id = payload.get("sid") if isinstance(payload, dict) else None
        return session_id if isinstance(session_id, str) else None

    def sign_refresh(self, session_id: str, refresh_token: str) -> str:
        return self.serializer.dumps({"sid": session_id, "rt": refresh_token})

    def unsign_refresh(self, value: str) -> tuple[str, str] | None:
        try:
            payload: Any = self.serializer.loads(
                value, max_age=self.settings.refresh_token_max_age_seconds
            )
        except (BadSignature, SignatureExpired):
            return None
        if not isinstance(payload, dict):
            return None
        session_id = payload.get("sid")
        refresh_token = payload.get("rt")
        if not isinstance(session_id, str) or not isinstance(refresh_token, str):
            return None
        return session_id, refresh_token


def new_csrf_token() -> str:
    return secrets.token_urlsafe(32)


def new_token() -> str:
    return secrets.token_urlsafe(48)
