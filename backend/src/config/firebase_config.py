import json
import logging
import os

import firebase_admin
from dotenv import load_dotenv
from firebase_admin import auth, credentials

load_dotenv()

logger = logging.getLogger(__name__)
_firebase_initialized = False


def initialize_firebase():
    """Initialize Firebase Admin SDK when valid credentials are configured."""
    global _firebase_initialized

    if firebase_admin._apps:
        _firebase_initialized = True
        return True

    database_url = os.environ.get('FIREBASE_DATABASE_URL', '').strip()
    options = {'databaseURL': database_url} if database_url else None

    service_account_json = os.environ.get('FIREBASE_SERVICE_ACCOUNT_JSON', '').strip()
    gac_path = os.environ.get('GOOGLE_APPLICATION_CREDENTIALS', '').strip()

    try:
        cred = None
        if service_account_json:
            if service_account_json.startswith('{'):
                cred = credentials.Certificate(json.loads(service_account_json))
            elif os.path.isfile(service_account_json):
                cred = credentials.Certificate(service_account_json)
            else:
                logger.warning('FIREBASE_SERVICE_ACCOUNT_JSON is neither valid JSON nor an existing file')
                _firebase_initialized = False
                return False
        elif gac_path:
            if os.path.isfile(gac_path):
                cred = credentials.Certificate(gac_path)
            else:
                logger.warning('GOOGLE_APPLICATION_CREDENTIALS file does not exist')
                _firebase_initialized = False
                return False
        else:
            logger.info('Firebase credentials not configured; token verification will fail closed')
            _firebase_initialized = False
            return False

        if options:
            firebase_admin.initialize_app(cred, options)
        else:
            firebase_admin.initialize_app(cred)
        _firebase_initialized = True
        return True
    except Exception as exc:
        logger.warning('Firebase initialization failed: %s', exc)
        _firebase_initialized = False
        return False


def verify_firebase_token(id_token):
    """Verify Firebase ID token. Always fails closed when uninitialized or invalid."""
    if not id_token or not isinstance(id_token, str) or not id_token.strip():
        return None
    if not _firebase_initialized or not firebase_admin._apps:
        return None

    try:
        decoded_token = auth.verify_id_token(id_token.strip())
        return decoded_token if isinstance(decoded_token, dict) and decoded_token else None
    except Exception:
        return None


def get_user_by_uid(uid):
    """Get user data from Firebase Auth, returning None if unavailable."""
    if not uid or not isinstance(uid, str):
        return None
    if not _firebase_initialized or not firebase_admin._apps:
        return None

    try:
        user = auth.get_user(uid)
        return {
            'uid': user.uid,
            'email': user.email,
            'display_name': user.display_name,
            'photo_url': user.photo_url,
            'email_verified': user.email_verified,
        }
    except Exception:
        return None
