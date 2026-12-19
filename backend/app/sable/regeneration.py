from typing import Any

from itsdangerous import BadSignature, URLSafeSerializer

from app.sable.models import SignedRegenerationContext


class SableRegenerationSigner:
    def __init__(self, secret: str) -> None:
        self.serializer = URLSafeSerializer(secret, salt="sable-regeneration-v1")

    def sign(self, context: SignedRegenerationContext) -> str:
        return self.serializer.dumps(context.model_dump(mode="json"))

    def unsign(self, value: str) -> SignedRegenerationContext | None:
        try:
            payload: Any = self.serializer.loads(value)
            return SignedRegenerationContext.model_validate(payload)
        except (BadSignature, ValueError):
            return None
