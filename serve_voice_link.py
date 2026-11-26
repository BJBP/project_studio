# Speech recognition choice for the Studio page: this computer's Whisper model, and lending it to an edge through the
# SSH tunnel (whisper-tunnel service). Files in <data>/voice_link: whisper_model, edge_whisper.json and the tunnel's
# edge_whisper_status.json. get_link(dir) -> (status, payload);  set_link(dir, data, restart) -> (status, payload).
import json
import os
import re
from pathlib import Path

WHISPER_CONTAINER = os.environ.get("WHISPER_CONTAINER", "domotica-voz-whisper-1")
DEFAULT_MODEL = os.environ.get("WHISPER_MODEL", "small-int8")
MODELS_FILE = Path(__file__).resolve().parent / "stack" / "domotica-voz" / "whisper_models.json"
HOST_PATTERN = re.compile(r"^[A-Za-z0-9.-]{1,253}$")
DEFAULT_TUNNEL = {"enabled": False, "host": "", "user": "whisper-tunnel", "port": 10310}


def models() -> list[dict]:
    return json.loads(MODELS_FILE.read_text(encoding="utf-8"))["models"]


def _read_json(path: Path, default: dict) -> dict:
    try:
        return {**default, **json.loads(path.read_text(encoding="utf-8"))}
    except (OSError, ValueError):
        return dict(default)


def get_link(link_dir: Path) -> tuple[int, dict]:
    model_file = link_dir / "whisper_model"
    model = model_file.read_text(encoding="utf-8").strip() if model_file.exists() else DEFAULT_MODEL
    return 200, {"model": model, "models": models(),
                 "tunnel": _read_json(link_dir / "edge_whisper.json", DEFAULT_TUNNEL),
                 "status": _read_json(link_dir / "edge_whisper_status.json", {"state": "off", "message": ""})}


def _check(data: dict) -> str | None:
    """Returns an error code and message, or None when the choice is valid."""
    if data.get("model") not in {m["id"] for m in models()}:
        return "E_WHISPER_MODEL: ese modelo no está en la lista."
    tunnel = data.get("tunnel") or {}
    if tunnel.get("enabled") and not HOST_PATTERN.match(str(tunnel.get("host", ""))):
        return "E_TUNNEL_HOST: escribe la dirección del edge (p. ej. 192.168.1.20)."
    if not isinstance(tunnel.get("port", 10310), int) or not 1024 < tunnel.get("port", 10310) < 65536:
        return "E_TUNNEL_PORT: el puerto debe estar entre 1025 y 65535."
    return None


def set_link(link_dir: Path, data: dict, restart) -> tuple[int, dict]:
    """Saves the choice; restarts this computer's Whisper only when its model changed (restart(name) -> bool)."""
    error = _check(data)
    if error:
        return 400, {"ok": False, "code": error.split(":")[0], "message": error}
    previous = get_link(link_dir)[1]["model"]
    tunnel = {**DEFAULT_TUNNEL, **{k: data["tunnel"][k] for k in DEFAULT_TUNNEL if k in (data.get("tunnel") or {})}}
    (link_dir / "edge_whisper.json").write_text(json.dumps(tunnel, indent=2), encoding="utf-8")
    (link_dir / "whisper_model").write_text(data["model"], encoding="utf-8")
    if data["model"] != previous and not restart(WHISPER_CONTAINER):
        return 200, {"ok": True, "code": "E_WHISPER_RESTART",
                     "message": "Guardado. Reinicia el stack de voz para usar el modelo nuevo."}
    return 200, {"ok": True, "code": None, "message": "Guardado."}
