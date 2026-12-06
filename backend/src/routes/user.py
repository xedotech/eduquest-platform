import re

from flask import Blueprint, jsonify, request
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from src.models.user import User, db
from src.routes.auth import require_auth

user_bp = Blueprint('user', __name__)

USERNAME_PATTERN = re.compile(r'^[a-zA-Z0-9_.-]{3,40}$')
EMAIL_PATTERN = re.compile(r"^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$")


def _is_admin(decoded_token):
    """Return True if the authenticated Firebase token has admin privileges."""
    if not isinstance(decoded_token, dict):
        return False
    return decoded_token.get('admin') is True or decoded_token.get('role') == 'admin'


def _normalized_token_email(decoded_token):
    email = decoded_token.get('email') if isinstance(decoded_token, dict) else None
    return email.strip().lower() if isinstance(email, str) and email.strip() else None


def _is_owner_or_admin(decoded_token, user):
    """Verify the authenticated user owns the record or holds an admin claim."""
    if _is_admin(decoded_token):
        return True

    uid = decoded_token.get('uid') if isinstance(decoded_token, dict) else None
    if user.firebase_uid and uid and user.firebase_uid == uid:
        return True

    token_email = _normalized_token_email(decoded_token)
    if token_email and user.email and user.email.strip().lower() == token_email:
        return True

    return False


def _validate_username(value):
    if not isinstance(value, str) or not USERNAME_PATTERN.fullmatch(value):
        return None
    return value


def _validate_email(value):
    if not isinstance(value, str):
        return None
    normalized = value.strip().lower()
    if not normalized or len(normalized) > 120 or not EMAIL_PATTERN.fullmatch(normalized):
        return None
    return normalized


@user_bp.route('/users', methods=['GET'])
@require_auth
def get_users():
    if _is_admin(request.user):
        users = User.query.all()
        return jsonify([user.to_dict() for user in users])

    uid = request.user.get('uid')
    token_email = _normalized_token_email(request.user)
    filters = []
    if uid:
        filters.append(User.firebase_uid == uid)
    if token_email:
        filters.append(User.email == token_email)

    if not filters:
        return jsonify([])

    users = User.query.filter(or_(*filters)).all()
    return jsonify([user.to_dict() for user in users])


@user_bp.route('/users', methods=['POST'])
@require_auth
def create_user():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({'error': 'Invalid JSON payload'}), 400

    username = _validate_username(data.get('username'))
    if not username:
        return jsonify({'error': 'Invalid username; expected 3-40 chars [a-zA-Z0-9_.-]'}), 400

    email = _validate_email(data.get('email'))
    if not email:
        return jsonify({'error': 'Invalid email address'}), 400

    if not _is_admin(request.user):
        token_email = _normalized_token_email(request.user)
        if token_email and email != token_email:
            return jsonify({'error': 'Forbidden: cannot create a user with another email'}), 403
        firebase_uid = request.user.get('uid')
    else:
        raw_uid = data.get('firebase_uid')
        firebase_uid = raw_uid.strip() if isinstance(raw_uid, str) and raw_uid.strip() else None

    user = User(username=username, email=email, firebase_uid=firebase_uid)
    db.session.add(user)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return jsonify({'error': 'Username or email already exists'}), 409

    return jsonify(user.to_dict()), 201


@user_bp.route('/users/<int:user_id>', methods=['GET'])
@require_auth
def get_user(user_id):
    user = db.session.get(User, user_id)
    if user is None:
        return jsonify({'error': 'User not found'}), 404
    if not _is_owner_or_admin(request.user, user):
        return jsonify({'error': 'Forbidden'}), 403
    return jsonify(user.to_dict())


@user_bp.route('/users/<int:user_id>', methods=['PUT'])
@require_auth
def update_user(user_id):
    user = db.session.get(User, user_id)
    if user is None:
        return jsonify({'error': 'User not found'}), 404
    if not _is_owner_or_admin(request.user, user):
        return jsonify({'error': 'Forbidden'}), 403

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({'error': 'Invalid JSON payload'}), 400

    if 'username' not in data and 'email' not in data:
        return jsonify({'error': 'At least one of username or email is required'}), 400

    if 'username' in data:
        username = _validate_username(data.get('username'))
        if not username:
            return jsonify({'error': 'Invalid username; expected 3-40 chars [a-zA-Z0-9_.-]'}), 400
        user.username = username

    if 'email' in data:
        email = _validate_email(data.get('email'))
        if not email:
            return jsonify({'error': 'Invalid email address'}), 400
        if not _is_admin(request.user):
            token_email = _normalized_token_email(request.user)
            if token_email and email != token_email:
                return jsonify({'error': 'Forbidden: cannot change email to another user email'}), 403
        user.email = email

    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return jsonify({'error': 'Username or email already exists'}), 409

    return jsonify(user.to_dict())


@user_bp.route('/users/<int:user_id>', methods=['DELETE'])
@require_auth
def delete_user(user_id):
    user = db.session.get(User, user_id)
    if user is None:
        return jsonify({'error': 'User not found'}), 404
    if not _is_owner_or_admin(request.user, user):
        return jsonify({'error': 'Forbidden'}), 403

    db.session.delete(user)
    db.session.commit()
    return '', 204
