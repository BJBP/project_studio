# Checks the speech recognition choice: valid model and edge address, restart only when the model changes.
# Usage: uv run --no-project --with pytest pytest tests/server -q
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import serve_voice_link as link  # noqa: E402


def test_defaults_without_files(tmp_path):
    payload = link.get_link(tmp_path)[1]
    assert payload["model"] == link.DEFAULT_MODEL and payload["tunnel"]["enabled"] is False
    assert payload["status"]["state"] == "off" and any(m["id"] == "small-int8" for m in payload["models"])


def test_saves_and_restarts_only_when_model_changes(tmp_path):
    restarts = []
    restart = lambda name: restarts.append(name) or True
    choice = {"model": "medium-int8", "tunnel": {"enabled": True, "host": "192.0.2.10", "port": 10310}}
    assert link.set_link(tmp_path, choice, restart)[0] == 200
    assert link.set_link(tmp_path, choice, restart)[0] == 200
    assert restarts == [link.WHISPER_CONTAINER]
    saved = json.loads((tmp_path / "edge_whisper.json").read_text(encoding="utf-8"))
    assert saved == {"enabled": True, "host": "192.0.2.10", "user": "whisper-tunnel", "port": 10310}
    assert link.get_link(tmp_path)[1]["model"] == "medium-int8"


def test_rejects_unknown_model_and_bad_host(tmp_path):
    never = lambda name: (_ for _ in ()).throw(AssertionError("no restart"))
    assert link.set_link(tmp_path, {"model": "huge"}, never)[1]["code"] == "E_WHISPER_MODEL"
    bad_host = {"model": "small-int8", "tunnel": {"enabled": True, "host": "a b; rm"}}
    assert link.set_link(tmp_path, bad_host, never)[1]["code"] == "E_TUNNEL_HOST"
    assert not (tmp_path / "edge_whisper.json").exists()
