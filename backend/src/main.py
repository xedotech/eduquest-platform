import os
import secrets
import sys

# Ensure backend package root is on sys.path when executed directly
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from dotenv import load_dotenv
from flask import Flask, jsonify, send_from_directory
from flask_cors import CORS
from src.config.firebase_config import initialize_firebase
from src.models.user import db
from src.routes.auth import auth_bp
from src.routes.user import user_bp

load_dotenv()

DEFAULT_ALLOWED_ORIGINS = 'http://localhost:5173,http://localhost:3000'


def _is_production():
    return (
        os.environ.get('FLASK_ENV', '').strip().lower() == 'production'
        or os.environ.get('ENVIRONMENT', '').strip().lower() == 'production'
    )


def _resolve_secret_key():
    secret_key = os.environ.get('FLASK_SECRET_KEY', '')
    if _is_production():
        if not secret_key or len(secret_key) < 32:
            raise RuntimeError(
                'FLASK_SECRET_KEY must be set and at least 32 characters in production.'
            )
        return secret_key
    return secret_key if secret_key else secrets.token_hex(32)


def _resolve_allowed_origins():
    raw_origins = os.environ.get('ALLOWED_ORIGINS', DEFAULT_ALLOWED_ORIGINS)
    origins = [origin.strip() for origin in raw_origins.split(',') if origin.strip() and origin.strip() != '*']
    if not origins:
        return [origin.strip() for origin in DEFAULT_ALLOWED_ORIGINS.split(',')]
    return origins


def _resolve_database_uri():
    database_url = os.environ.get('DATABASE_URL', '').strip()
    if database_url:
        if database_url.startswith('sqlite:///') and database_url != 'sqlite:///:memory:':
            db_path = database_url[len('sqlite:///'):]
            db_parent = os.path.dirname(db_path)
            if db_parent:
                os.makedirs(db_parent, exist_ok=True)
        return database_url

    db_dir = os.path.join(os.path.dirname(__file__), 'database')
    os.makedirs(db_dir, exist_ok=True)
    return f"sqlite:///{os.path.join(db_dir, 'app.db')}"


def create_app(test_config=None):
    flask_app = Flask(
        __name__,
        static_folder=os.path.join(os.path.dirname(__file__), 'static'),
    )
    flask_app.config['SECRET_KEY'] = _resolve_secret_key()
    flask_app.config['SQLALCHEMY_DATABASE_URI'] = _resolve_database_uri()
    flask_app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

    if test_config:
        flask_app.config.update(test_config)

    CORS(flask_app, origins=_resolve_allowed_origins())

    initialize_firebase()

    flask_app.register_blueprint(user_bp, url_prefix='/api')
    flask_app.register_blueprint(auth_bp, url_prefix='/api/auth')

    db.init_app(flask_app)
    with flask_app.app_context():
        db.create_all()

    @flask_app.after_request
    def add_security_headers(response):
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['X-Frame-Options'] = 'DENY'
        response.headers['Referrer-Policy'] = 'strict-origin-when-cross-origin'
        return response

    @flask_app.route('/api/health')
    def health_check():
        return jsonify({
            'status': 'healthy',
            'message': 'EduQuest API is running',
            'version': '1.0.0',
        })

    @flask_app.route('/', defaults={'path': ''})
    @flask_app.route('/<path:path>')
    def serve(path):
        static_folder_path = flask_app.static_folder
        if static_folder_path is None:
            return 'Static folder not configured', 404

        if path != '' and os.path.exists(os.path.join(static_folder_path, path)):
            return send_from_directory(static_folder_path, path)

        index_path = os.path.join(static_folder_path, 'index.html')
        if os.path.exists(index_path):
            return send_from_directory(static_folder_path, 'index.html')

        return jsonify({
            'message': 'EduQuest API is running. Frontend not built yet.',
            'endpoints': [
                '/api/health',
                '/api/auth/verify-token',
                '/api/users',
            ],
        })

    return flask_app


app = create_app()

if __name__ == '__main__':
    debug_enabled = os.environ.get('FLASK_DEBUG', '').strip().lower() == 'true' and not _is_production()
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=debug_enabled)
