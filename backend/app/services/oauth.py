from __future__ import annotations

import asyncio
import hashlib
from dataclasses import dataclass
from typing import Literal, cast

import jwt
from fastapi import HTTPException, status

Provider = Literal["google", "apple"]


@dataclass(frozen=True)
class VerifiedIdentity:
    provider: Provider
    subject: str
    email: str
    email_verified: bool


PROVIDERS = {
    "google": {
        "jwks": "https://www.googleapis.com/oauth2/v3/certs",
        "issuers": {"accounts.google.com", "https://accounts.google.com"},
    },
    "apple": {
        "jwks": "https://appleid.apple.com/auth/keys",
        "issuers": {"https://appleid.apple.com"},
    },
}


class OAuthVerifier:
    def __init__(self, google_client_ids: list[str], apple_client_ids: list[str]) -> None:
        self.audiences = {"google": google_client_ids, "apple": apple_client_ids}

    async def verify(
        self, provider: Provider, id_token: str, nonce: str | None
    ) -> VerifiedIdentity:
        audiences = self.audiences[provider]
        if not audiences:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"{provider.title()} auth is not configured",
            )
        try:
            claims = await asyncio.to_thread(self._decode, provider, id_token, audiences)
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid identity token"
            ) from exc
        token_nonce = claims.get("nonce")
        if nonce and token_nonce not in {nonce, hashlib.sha256(nonce.encode()).hexdigest()}:
            raise HTTPException(status_code=401, detail="Invalid identity token nonce")
        subject, email = claims.get("sub"), claims.get("email")
        verified = claims.get("email_verified")
        if isinstance(verified, str):
            verified = verified.lower() == "true"
        if not isinstance(subject, str) or not isinstance(email, str) or verified is not True:
            raise HTTPException(status_code=401, detail="Verified email is required")
        return VerifiedIdentity(provider, subject, email, True)

    @staticmethod
    def _decode(provider: Provider, token: str, audiences: list[str]) -> dict[str, object]:
        config = PROVIDERS[provider]
        key = jwt.PyJWKClient(str(config["jwks"])).get_signing_key_from_jwt(token).key
        claims = jwt.decode(
            token,
            key,
            algorithms=["RS256"],
            audience=audiences,
            options={"require": ["exp", "iat", "iss", "sub", "aud"]},
        )
        if claims.get("iss") not in config["issuers"]:
            raise jwt.InvalidIssuerError("Unexpected issuer")
        return cast(dict[str, object], claims)
