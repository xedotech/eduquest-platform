from functools import wraps
import logging

from flask import Blueprint, jsonify, request
from src.config.firebase_config import get_user_by_uid, verify_firebase_token

auth_bp = Blueprint('auth', __name__)
logger = logging.getLogger(__name__)


def _extract_bearer_token(auth_header):
    """Extract a Bearer token from an Authorization header."""
    if not auth_header or not isinstance(auth_header, str):
        return None
    parts = auth_header.strip().split(None, 1)
    if len(parts) != 2 or parts[0].lower() != 'bearer':
        return None
    token = parts[1].strip()
    return token if token else None


def require_auth(f):
    """Decorator to require valid Firebase Bearer authentication."""
    @wraps(f)
    def decorated_function(*args, **kwargs):
        auth_header = request.headers.get('Authorization')
        if not auth_header:
            return jsonify({'error': 'No authorization header'}), 401

        token = _extract_bearer_token(auth_header)
        if not token:
            return jsonify({'error': 'Invalid authorization header format'}), 401

        try:
            decoded_token = verify_firebase_token(token)
            if not decoded_token or not isinstance(decoded_token, dict) or not decoded_token.get('uid'):
                return jsonify({'error': 'Invalid token'}), 401

            request.user = decoded_token
            return f(*args, **kwargs)
        except Exception:
            return jsonify({'error': 'Token verification failed'}), 401

    return decorated_function


@auth_bp.route('/verify-token', methods=['POST'])
def verify_token():
    """Verify Firebase ID token."""
    try:
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return jsonify({'error': 'Invalid JSON payload'}), 400

        id_token = data.get('idToken')
        if not isinstance(id_token, str) or not id_token.strip():
            return jsonify({'error': 'No token provided'}), 400

        decoded_token = verify_firebase_token(id_token.strip())
        if not decoded_token or not isinstance(decoded_token, dict) or not decoded_token.get('uid'):
            return jsonify({'error': 'Invalid token'}), 401

        user_info = get_user_by_uid(decoded_token['uid'])
        return jsonify({
            'success': True,
            'user': {
                'uid': decoded_token['uid'],
                'email': decoded_token.get('email'),
                'email_verified': decoded_token.get('email_verified', False),
                'display_name': user_info.get('display_name') if user_info else None,
                'photo_url': user_info.get('photo_url') if user_info else None,
            },
        })
    except Exception as exc:
        logger.exception('Token verification failed: %s', exc)
        return jsonify({'error': 'Token verification failed'}), 500


@auth_bp.route('/user-info', methods=['GET'])
@require_auth
def get_user_info():
    """Get current user information."""
    try:
        user_uid = request.user['uid']
        user_info = get_user_by_uid(user_uid)

        if user_info:
            return jsonify({
                'success': True,
                'user': user_info,
            })
        return jsonify({'error': 'User not found'}), 404
    except Exception as exc:
        logger.exception('Failed to get user info: %s', exc)
        return jsonify({'error': 'Failed to retrieve user information'}), 500


@auth_bp.route('/refresh-token', methods=['POST'])
@require_auth
def refresh_token():
    """Confirm current authenticated token validity."""
    try:
        return jsonify({
            'success': True,
            'message': 'Token is valid',
            'user': {
                'uid': request.user['uid'],
                'email': request.user.get('email'),
            },
        })
    except Exception as exc:
        logger.exception('Failed to refresh token: %s', exc)
        return jsonify({'error': 'Failed to refresh token'}), 500
