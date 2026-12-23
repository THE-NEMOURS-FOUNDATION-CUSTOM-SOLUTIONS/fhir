"""Inference server settings, read from environment variables so the same code runs locally and in the container.

GROWSMART_DEBUG=1          Print per-request diagnostics (patient name, DOB, BMI values, model outputs).
                           For local testing with synthetic patients only; off by default so production logs
                           carry no patient data (InfoSec intake Q18).
GROWSMART_ALLOWED_ORIGINS  Comma-separated web app origins that may call this API from a browser
                           (default: the local web server, http://localhost:8000 and http://127.0.0.1:8000).
GROWSMART_HOST, PORT       Address and port to listen on when run with `python main.py`
                           (default 127.0.0.1:4000, this computer only; the container listens on 0.0.0.0).
GROWSMART_TLS_CERT,        Certificate and key files for HTTPS with `python main.py`. Optional: in production,
GROWSMART_TLS_KEY          Nemours' web server or reverse proxy handles TLS. Keep key files outside the app folders.
"""
import os

BASE_DIR = os.path.dirname(os.path.abspath(__file__))


def _flag(name):
    return os.environ.get(name, "").strip().lower() in ("1", "true", "yes", "on")


def _list(name, default):
    return [v.strip().rstrip("/") for v in os.environ.get(name, default).split(",") if v.strip()]


config = {
    "DEBUG": _flag("GROWSMART_DEBUG"),
    # Data and model folders sit next to this file, wherever the app is run from.
    "DATA_DIR": os.path.join(BASE_DIR, "data", ""),
    "MODEL_DIR": os.path.join(BASE_DIR, "new_saved_models_d", ""),
    "MODEL_DIR_REG": os.path.join(BASE_DIR, "new_saved_models_reg_d", ""),
    "ALLOWED_ORIGINS": _list("GROWSMART_ALLOWED_ORIGINS", "http://localhost:8000,http://127.0.0.1:8000"),
    "HOST": os.environ.get("GROWSMART_HOST", "127.0.0.1"),
    "PORT": int(os.environ.get("PORT", 4000)),
    "TLS_CERT": os.environ.get("GROWSMART_TLS_CERT", ""),
    "TLS_KEY": os.environ.get("GROWSMART_TLS_KEY", ""),
}
