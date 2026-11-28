import logging
import os
from pathlib import Path
from typing import Any, Dict

import firebase_admin
from firebase_admin import auth as firebase_auth
from firebase_admin import credentials
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token

from app.config import BACKEND_DIR, get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

_FIREBASE_APP = None
_GOOGLE_REQUEST = google_requests.Request()


def _has_service_account() -> bool:
    cred_path_raw = (settings.FIREBASE_CREDENTIALS_PATH or "").strip()
    if cred_path_raw:
        cred_path = Path(cred_path_raw)
        if not cred_path.is_absolute():
            cred_path = (BACKEND_DIR / cred_path).resolve()
        if cred_path.exists():
            return True
    env_adc = (os.getenv("GOOGLE_APPLICATION_CREDENTIALS") or "").strip()
    return bool(env_adc and Path(env_adc).exists())


def _get_or_init_firebase_app():
    global _FIREBASE_APP
    if _FIREBASE_APP is not None:
        return _FIREBASE_APP

    try:
        _FIREBASE_APP = firebase_admin.get_app()
        return _FIREBASE_APP
    except ValueError:
        pass

    cred_path_raw = (settings.FIREBASE_CREDENTIALS_PATH or "").strip()
    project_id = (settings.FIREBASE_PROJECT_ID or "").strip()

    if cred_path_raw:
        cred_path = Path(cred_path_raw)
        if not cred_path.is_absolute():
            cred_path = (BACKEND_DIR / cred_path).resolve()
        if not cred_path.exists():
            raise RuntimeError(f"Firebase credentials file not found: {cred_path}")
        cred = credentials.Certificate(str(cred_path))
        options = {"projectId": project_id} if project_id else None
        _FIREBASE_APP = firebase_admin.initialize_app(cred, options=options)
        logger.info("Initialized Firebase Admin SDK using service account certificate.")
        return _FIREBASE_APP

    if project_id:
        _FIREBASE_APP = firebase_admin.initialize_app(options={"projectId": project_id})
        logger.info("Initialized Firebase Admin SDK for projectId=%s.", project_id)
        return _FIREBASE_APP

    _FIREBASE_APP = firebase_admin.initialize_app()
    return _FIREBASE_APP


def verify_firebase_id_token(id_token: str) -> Dict[str, Any]:
    """Verify a Firebase ID token cleanly via Firebase Admin SDK or Google Firebase X.509 certificates."""
    token = (id_token or "").strip()
    if not token or token.count(".") != 2:
        raise ValueError("Invalid or malformed Firebase ID token.")

    project_id = (settings.FIREBASE_PROJECT_ID or "").strip()
    decoded: Dict[str, Any]

    if _has_service_account():
        try:
            app = _get_or_init_firebase_app()
            decoded = firebase_auth.verify_id_token(token, app=app)
        except Exception as exc:
            logger.warning("Firebase Admin ID token verification failed: %s", exc)
            raise ValueError("Invalid or expired Firebase authentication token.") from exc
    else:
        if not project_id:
            raise ValueError("FIREBASE_PROJECT_ID or FIREBASE_CREDENTIALS_PATH is not configured on the backend.")
        try:
            decoded = google_id_token.verify_firebase_token(
                token,
                _GOOGLE_REQUEST,
                audience=project_id,
            )
            expected_issuer = f"https://securetoken.google.com/{project_id}"
            if decoded.get("iss") != expected_issuer:
                raise ValueError("Token issuer mismatch.")
        except Exception as exc:
            logger.warning("Firebase ID token verification failed: %s", exc)
            raise ValueError("Invalid or expired Firebase authentication token.") from exc

    uid = (decoded.get("uid") or decoded.get("sub") or "").strip()
    email = (decoded.get("email") or "").strip().lower()
    if not uid or not email:
        raise ValueError("Verified Google account did not include a valid UID and email.")
    decoded["uid"] = uid
    decoded["email"] = email
    return decoded
