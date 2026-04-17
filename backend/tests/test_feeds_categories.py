"""
Feeds and Categories endpoint tests for CyberFeed API.
Tests: GET /api/feeds, GET /api/categories, GET /api/status, POST /api/refresh
"""
import os
import pytest
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', 'https://93832111-a2bb-4a45-a390-72fbe12f47e2.preview.emergentagent.com').rstrip('/')
ADMIN_EMAIL = "admin@cyberfeed.app"
ADMIN_PASSWORD = "CyberAdmin!23"


def get_auth_token():
    """Helper to get auth token"""
    session = requests.Session()
    resp = session.post(
        f"{BASE_URL}/api/auth/login",
        json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD}
    )
    if resp.status_code == 200:
        return resp.json()["access_token"]
    return None


class TestCategoriesEndpoint:
    """GET /api/categories tests"""
    
    def test_categories_returns_totals_and_labels(self):
        """GET /api/categories returns per-category totals and labels"""
        token = get_auth_token()
        assert token, "Failed to get auth token"
        
        response = requests.get(
            f"{BASE_URL}/api/categories",
            headers={"Authorization": f"Bearer {token}"}
        )
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        # Verify response structure
        assert "categories" in data, "Response should contain categories array"
        assert "labels" in data, "Response should contain labels object"
        
        # Verify categories structure
        assert isinstance(data["categories"], list)
        if len(data["categories"]) > 0:
            cat = data["categories"][0]
            assert "category" in cat, "Category should have 'category' field"
            assert "total" in cat, "Category should have 'total' field"
        
        # Verify labels
        assert isinstance(data["labels"], dict)
        expected_categories = ["vulnerabilities", "threats", "industry", "detections"]
        for cat in expected_categories:
            assert cat in data["labels"], f"Labels should contain '{cat}'"
        
        print(f"✓ Categories endpoint returns {len(data['categories'])} categories with labels")
    
    def test_categories_without_auth_returns_401(self):
        """GET /api/categories without auth returns 401"""
        response = requests.get(f"{BASE_URL}/api/categories")
        
        assert response.status_code == 401, f"Expected 401, got {response.status_code}"
        print("✓ Categories endpoint requires auth (401 without)")


class TestFeedsEndpoint:
    """GET /api/feeds tests"""
    
    def test_feeds_returns_metadata(self):
        """GET /api/feeds returns feed metadata with item_count & last_fetched"""
        token = get_auth_token()
        assert token, "Failed to get auth token"
        
        response = requests.get(
            f"{BASE_URL}/api/feeds",
            headers={"Authorization": f"Bearer {token}"}
        )
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        # Verify response structure
        assert "feeds" in data, "Response should contain feeds array"
        assert isinstance(data["feeds"], list)
        assert len(data["feeds"]) > 0, "Should have feeds configured"
        
        # Verify feed structure
        feed = data["feeds"][0]
        assert "id" in feed, "Feed should have 'id'"
        assert "name" in feed, "Feed should have 'name'"
        assert "category" in feed, "Feed should have 'category'"
        assert "meta" in feed, "Feed should have 'meta'"
        
        # Verify meta structure
        meta = feed["meta"]
        assert "item_count" in meta, "Meta should have 'item_count'"
        assert "last_fetched" in meta, "Meta should have 'last_fetched'"
        
        print(f"✓ Feeds endpoint returns {len(data['feeds'])} feeds with metadata")
        
        # Print some feed info
        for f in data["feeds"][:3]:
            print(f"  - {f['name']}: {f['meta']['item_count']} items")
    
    def test_feeds_without_auth_returns_401(self):
        """GET /api/feeds without auth returns 401"""
        response = requests.get(f"{BASE_URL}/api/feeds")
        
        assert response.status_code == 401, f"Expected 401, got {response.status_code}"
        print("✓ Feeds endpoint requires auth (401 without)")


class TestStatusEndpoint:
    """GET /api/status tests"""
    
    def test_status_returns_scheduler_info(self):
        """GET /api/status returns scheduler info (running, lastRun, nextRun, lastResult)"""
        token = get_auth_token()
        assert token, "Failed to get auth token"
        
        response = requests.get(
            f"{BASE_URL}/api/status",
            headers={"Authorization": f"Bearer {token}"}
        )
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        # Verify response structure
        assert "scheduler" in data, "Response should contain scheduler object"
        
        scheduler = data["scheduler"]
        assert "running" in scheduler, "Scheduler should have 'running' field"
        assert "lastRun" in scheduler, "Scheduler should have 'lastRun' field"
        assert "nextRun" in scheduler, "Scheduler should have 'nextRun' field"
        assert "lastResult" in scheduler, "Scheduler should have 'lastResult' field"
        
        assert isinstance(scheduler["running"], bool)
        
        print(f"✓ Status endpoint returns scheduler info: running={scheduler['running']}")
    
    def test_status_without_auth_returns_401(self):
        """GET /api/status without auth returns 401"""
        response = requests.get(f"{BASE_URL}/api/status")
        
        assert response.status_code == 401, f"Expected 401, got {response.status_code}"
        print("✓ Status endpoint requires auth (401 without)")


class TestRefreshEndpoint:
    """POST /api/refresh tests"""
    
    def test_refresh_triggers_background_refresh(self):
        """POST /api/refresh triggers background refresh for admin (returns {started:true})"""
        token = get_auth_token()
        assert token, "Failed to get auth token"
        
        response = requests.post(
            f"{BASE_URL}/api/refresh",
            headers={"Authorization": f"Bearer {token}"}
        )
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        # Should return started: true or started: false (if already running)
        assert "started" in data, "Response should contain 'started' field"
        assert isinstance(data["started"], bool)
        
        print(f"✓ Refresh endpoint returns started={data['started']}")
    
    def test_refresh_without_auth_returns_401(self):
        """POST /api/refresh without auth returns 401"""
        response = requests.post(f"{BASE_URL}/api/refresh")
        
        assert response.status_code == 401, f"Expected 401, got {response.status_code}"
        print("✓ Refresh endpoint requires auth (401 without)")


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
