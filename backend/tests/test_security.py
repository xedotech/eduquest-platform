import os
import sys

import pytest

BACKEND_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
if BACKEND_ROOT not in sys.path:
    sys.path.insert(0, BACKEND_ROOT)

# Prevent module-level app initialization from creating backend/src/database/app.db during test imports
os.environ.setdefault('DATABASE_URL', 'sqlite:///:memory:')

import src.config.firebase_config as firebase_config
import src.routes.auth as auth_routes
from src.main import create_app


@pytest.fixture
def app_instance(tmp_path, monkeypatch):
    db_file = tmp_path / 'test_eduquest.db'
    monkeypatch.setenv('DATABASE_URL', f'sqlite:///{db_file}')
    monkeypatch.setenv('FLASK_ENV', 'development')
    monkeypatch.setenv('ALLOWED_ORIGINS', 'http://localhost:5173,http://localhost:3000')
    monkeypatch.delenv('FLASK_SECRET_KEY', raising=False)
    return create_app()


@pytest.fixture
def client(app_instance):
    return app_instance.test_client()


def _mock_auth_tokens(monkeypatch, token_map):
    monkeypatch.setattr(
        auth_routes,
        'verify_firebase_token',
        lambda token: token_map.get(token),
    )


def test_health_and_security_headers(client):
    res = client.get('/api/health')
    assert res.status_code == 200
    data = res.get_json()
    assert data['status'] == 'healthy'
    assert res.headers.get('X-Content-Type-Options') == 'nosniff'
    assert res.headers.get('X-Frame-Options') == 'DENY'
    assert res.headers.get('Referrer-Policy') == 'strict-origin-when-cross-origin'


def test_cors_is_not_wildcard(client):
    allowed = client.get('/api/health', headers={'Origin': 'http://localhost:5173'})
    assert allowed.headers.get('Access-Control-Allow-Origin') == 'http://localhost:5173'
    assert allowed.headers.get('Access-Control-Allow-Origin') != '*'

    disallowed = client.get('/api/health', headers={'Origin': 'https://evil.example'})
    assert disallowed.headers.get('Access-Control-Allow-Origin') is None


def test_production_requires_strong_secret_key(tmp_path, monkeypatch):
    monkeypatch.setenv('DATABASE_URL', f"sqlite:///{tmp_path / 'prod.db'}")
    monkeypatch.setenv('FLASK_ENV', 'production')
    monkeypatch.delenv('FLASK_SECRET_KEY', raising=False)
    with pytest.raises(RuntimeError):
        create_app()

    monkeypatch.setenv('FLASK_SECRET_KEY', 'too-short')
    with pytest.raises(RuntimeError):
        create_app()

    monkeypatch.setenv('FLASK_SECRET_KEY', 'a' * 32)
    prod_app = create_app()
    assert prod_app.config['SECRET_KEY'] == 'a' * 32


def test_firebase_verify_fails_closed_when_uninitialized(monkeypatch):
    monkeypatch.setattr(firebase_config, '_firebase_initialized', False)
    assert firebase_config.verify_firebase_token('fake.jwt.token') is None
    assert firebase_config.verify_firebase_token('') is None
    assert firebase_config.verify_firebase_token(None) is None


def test_unauthenticated_users_routes_return_401(client):
    assert client.get('/api/users').status_code == 401
    assert client.post('/api/users', json={'username': 'alice', 'email': 'alice@example.com'}).status_code == 401
    assert client.get('/api/users/1').status_code == 401
    assert client.put('/api/users/1', json={'username': 'alice2'}).status_code == 401
    assert client.delete('/api/users/1').status_code == 401

    assert client.get('/api/users', headers={'Authorization': 'Basic dXNlcjpwYXNz'}).status_code == 401
    assert client.get('/api/users', headers={'Authorization': 'Bearer invalid-token'}).status_code == 401


def test_authenticated_crud_and_ownership_enforcement(client, monkeypatch):
    tokens = {
        'alice-token': {'uid': 'uid-alice', 'email': 'alice@example.com'},
        'bob-token': {'uid': 'uid-bob', 'email': 'bob@example.com'},
        'admin-token': {'uid': 'uid-admin', 'email': 'admin@example.com', 'admin': True},
    }
    _mock_auth_tokens(monkeypatch, tokens)

    # Alice cannot create a user for Bob's email
    forbidden_create = client.post(
        '/api/users',
        json={'username': 'bob_fake', 'email': 'bob@example.com'},
        headers={'Authorization': 'Bearer alice-token'},
    )
    assert forbidden_create.status_code == 403

    # Alice creates her own user
    create_alice = client.post(
        '/api/users',
        json={'username': 'alice_dev', 'email': 'alice@example.com'},
        headers={'Authorization': 'Bearer alice-token'},
    )
    assert create_alice.status_code == 201
    alice_id = create_alice.get_json()['id']

    # Duplicate email/username returns 409
    dup_res = client.post(
        '/api/users',
        json={'username': 'alice_dev', 'email': 'alice@example.com'},
        headers={'Authorization': 'Bearer alice-token'},
    )
    assert dup_res.status_code == 409

    # Bob creates his own user
    create_bob = client.post(
        '/api/users',
        json={'username': 'bob_dev', 'email': 'bob@example.com'},
        headers={'Authorization': 'Bearer bob-token'},
    )
    assert create_bob.status_code == 201
    bob_id = create_bob.get_json()['id']

    # Non-admin GET /api/users returns only caller's own record
    bob_list = client.get('/api/users', headers={'Authorization': 'Bearer bob-token'})
    assert bob_list.status_code == 200
    assert [u['id'] for u in bob_list.get_json()] == [bob_id]

    # Admin GET /api/users returns all users
    admin_list = client.get('/api/users', headers={'Authorization': 'Bearer admin-token'})
    assert admin_list.status_code == 200
    assert {u['id'] for u in admin_list.get_json()} == {alice_id, bob_id}

    # Bob cannot GET, PUT, or DELETE Alice's record
    assert client.get(f'/api/users/{alice_id}', headers={'Authorization': 'Bearer bob-token'}).status_code == 403
    assert client.put(
        f'/api/users/{alice_id}',
        json={'username': 'hijacked'},
        headers={'Authorization': 'Bearer bob-token'},
    ).status_code == 403
    assert client.delete(f'/api/users/{alice_id}', headers={'Authorization': 'Bearer bob-token'}).status_code == 403

    # Alice can GET, PUT, and DELETE her own record
    get_own = client.get(f'/api/users/{alice_id}', headers={'Authorization': 'Bearer alice-token'})
    assert get_own.status_code == 200
    assert get_own.get_json()['username'] == 'alice_dev'

    put_own = client.put(
        f'/api/users/{alice_id}',
        json={'username': 'alice.updated'},
        headers={'Authorization': 'Bearer alice-token'},
    )
    assert put_own.status_code == 200
    assert put_own.get_json()['username'] == 'alice.updated'

    del_own = client.delete(f'/api/users/{alice_id}', headers={'Authorization': 'Bearer alice-token'})
    assert del_own.status_code == 204
    assert client.get(f'/api/users/{alice_id}', headers={'Authorization': 'Bearer alice-token'}).status_code == 404


def test_invalid_payloads_return_400(client, monkeypatch):
    _mock_auth_tokens(monkeypatch, {
        'alice-token': {'uid': 'uid-alice', 'email': 'alice@example.com'},
    })
    headers = {'Authorization': 'Bearer alice-token'}

    # Non-dict JSON / missing body
    assert client.post('/api/users', data='["not-a-dict"]', content_type='application/json', headers=headers).status_code == 400
    assert client.post('/api/users', data='not json', content_type='text/plain', headers=headers).status_code == 400

    # Invalid username (too short, bad chars)
    assert client.post('/api/users', json={'username': 'ab', 'email': 'alice@example.com'}, headers=headers).status_code == 400
    assert client.post('/api/users', json={'username': 'bad name!', 'email': 'alice@example.com'}, headers=headers).status_code == 400

    # Invalid email
    assert client.post('/api/users', json={'username': 'valid_user', 'email': 'not-an-email'}, headers=headers).status_code == 400

    # Create valid user then test invalid PUT
    created = client.post('/api/users', json={'username': 'valid_user', 'email': 'alice@example.com'}, headers=headers)
    assert created.status_code == 201
    user_id = created.get_json()['id']

    assert client.put(f'/api/users/{user_id}', json={}, headers=headers).status_code == 400
    assert client.put(f'/api/users/{user_id}', json={'username': 'x'}, headers=headers).status_code == 400
    assert client.put(f'/api/users/{user_id}', json={'email': 'bad'}, headers=headers).status_code == 400
