import json

from pydantic import BaseModel, ValidationError

from app.llm.base import ProviderError


def parse_model_json(text: str, schema: type[BaseModel]) -> BaseModel:
    clean = text.strip()
    if clean.startswith("```"):
        clean = clean.removeprefix("```json").removeprefix("```").removesuffix("```").strip()
    try:
        return schema.model_validate(json.loads(clean))
    except (json.JSONDecodeError, ValidationError) as exc:
        raise ProviderError("Provider returned invalid structured output") from exc

