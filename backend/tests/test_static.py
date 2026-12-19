from pathlib import Path

import pytest
from starlette.applications import Starlette
from starlette.routing import Mount
from starlette.testclient import TestClient

from app.core.static import SPAStaticFiles


def test_spa_static_files_serve_index_for_deep_routes(tmp_path: Path) -> None:
    (tmp_path / "index.html").write_text("<h1>Sable pilot</h1>", encoding="utf-8")
    app = Starlette(routes=[Mount("/", app=SPAStaticFiles(tmp_path))])
    with TestClient(app) as client:
        response = client.get("/vault")
    assert response.status_code == 200
    assert "Sable pilot" in response.text


def test_spa_static_files_require_a_real_build(tmp_path: Path) -> None:
    with pytest.raises(RuntimeError):
        SPAStaticFiles(tmp_path / "missing")
