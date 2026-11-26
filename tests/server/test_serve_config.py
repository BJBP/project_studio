# Checks the Home Assistant address the page receives: HA_PUBLIC_URL when the server reaches HA another way (Docker).
# Usage: uv run --no-project --with pytest pytest tests/server -q
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import serve  # noqa: E402


def test_page_gets_public_url_when_set(monkeypatch):
    monkeypatch.setenv("HA_URL", "http://homeassistant:8123")
    monkeypatch.setenv("HA_PUBLIC_URL", "http://127.0.0.1:8123")
    assert serve.build_config()["haUrl"] == "http://127.0.0.1:8123"


def test_page_gets_server_url_without_public_url(monkeypatch):
    monkeypatch.setenv("HA_URL", "http://127.0.0.1:9123")
    monkeypatch.delenv("HA_PUBLIC_URL", raising=False)
    assert serve.build_config()["haUrl"] == "http://127.0.0.1:9123"


def test_page_talks_to_another_home_assistant_with_page_ha(monkeypatch, tmp_path):
    (tmp_path / "ha.json").write_text('{"token": "studio"}', encoding="utf-8")
    (tmp_path / "ha_edge.json").write_text('{"url": "http://192.0.2.10:8123", "token": "edge"}', encoding="utf-8")
    monkeypatch.setattr(serve, "SECRETS_FILE", tmp_path / "ha.json")
    monkeypatch.setenv("PAGE_HA", "ha_edge.json")
    config = serve.build_config()
    assert (config["haUrl"], config["haToken"], config["error"]) == ("http://192.0.2.10:8123", "edge", None)
    monkeypatch.setenv("PAGE_HA", "missing.json")
    assert serve.build_config()["error"].startswith("E_NO_PAGE_HA")
    monkeypatch.delenv("PAGE_HA")
    assert serve.build_config()["haToken"] == "studio"


def test_audio_is_fetched_from_the_page_home_assistant(monkeypatch, tmp_path):
    (tmp_path / "ha_edge.json").write_text('{"url": "http://192.0.2.10:8123/", "token": "edge"}', encoding="utf-8")
    monkeypatch.setattr(serve, "SECRETS_FILE", tmp_path / "ha.json")
    monkeypatch.setenv("HA_URL", "http://homeassistant:8123")
    monkeypatch.setenv("PAGE_HA", "ha_edge.json")
    assert serve.server_ha_url() == "http://192.0.2.10:8123"
    monkeypatch.delenv("PAGE_HA")
    assert serve.server_ha_url() == "http://homeassistant:8123"
