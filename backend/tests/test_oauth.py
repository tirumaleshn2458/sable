import pytest
from fastapi import HTTPException

from app.services.oauth import OAuthVerifier


@pytest.mark.asyncio
async def test_google_identity_requires_configured_audience() -> None:
    verifier = OAuthVerifier([], [])
    with pytest.raises(HTTPException) as raised:
        await verifier.verify("google", "token", None)
    assert raised.value.status_code == 503


@pytest.mark.asyncio
async def test_verified_google_identity(monkeypatch: pytest.MonkeyPatch) -> None:
    verifier = OAuthVerifier(["mobile-client"], [])
    monkeypatch.setattr(
        verifier,
        "_decode",
        lambda *_args: {
            "iss": "https://accounts.google.com",
            "sub": "provider-user",
            "email": "person@example.com",
            "email_verified": True,
        },
    )
    identity = await verifier.verify("google", "token", None)
    assert identity.email == "person@example.com"
    assert identity.email_verified is True


@pytest.mark.asyncio
async def test_oauth_nonce_must_match(monkeypatch: pytest.MonkeyPatch) -> None:
    verifier = OAuthVerifier([], ["com.sable.mobile"])
    monkeypatch.setattr(
        verifier,
        "_decode",
        lambda *_args: {
            "iss": "https://appleid.apple.com",
            "sub": "provider-user",
            "email": "person@example.com",
            "email_verified": True,
            "nonce": "different",
        },
    )
    with pytest.raises(HTTPException) as raised:
        await verifier.verify("apple", "token", "expected-nonce")
    assert raised.value.status_code == 401
