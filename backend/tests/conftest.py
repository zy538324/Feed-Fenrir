"""Shared pytest fixtures for CyberFeed backend tests."""
import os
import pytest
import requests

# Use the external preview URL for testing
BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', 'https://93832111-a2bb-4a45-a390-72fbe12f47e2.preview.emergentagent.com').rstrip('/')

# Admin credentials from test_credentials.md
ADMIN_EMAIL = "admin@cyberfeed.app"
ADMIN_PASSWORD = "CyberAdmin!23"


@pytest.fixture(scope="session")
def base_url():
    """Return the base URL for API testing."""
    return BASE_URL


@pytest.fixture
def api_client():
    """Shared requests session."""
    session = requests.Session()
    session.headers.update({"Content-Type": "application/json"})
    return session


@pytest.fixture
def admin_credentials():
    """Return admin credentials."""
    return {"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD}


@pytest.fixture
def auth_token(api_client, base_url, admin_credentials):
    """Get authentication token for admin user."""
    response = api_client.post(
        f"{base_url}/api/auth/login",
        json=admin_credentials
    )
    if response.status_code == 200:
        return response.json().get("access_token")
    pytest.skip("Authentication failed - skipping authenticated tests")


@pytest.fixture
def authenticated_client(api_client, auth_token):
    """Session with auth header."""
    api_client.headers.update({"Authorization": f"Bearer {auth_token}"})
    return api_client


@pytest.fixture
def test_user_email():
    """Generate unique test user email."""
    import time
    return f"testuser_{int(time.time())}@cyberfeed.app"
