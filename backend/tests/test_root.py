"""
Root endpoint test for CyberFeed API.
Tests: GET /api/ (public endpoint)
"""
import os
import pytest
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', 'https://93832111-a2bb-4a45-a390-72fbe12f47e2.preview.emergentagent.com').rstrip('/')


class TestRootEndpoint:
    """GET /api/ tests"""
    
    def test_root_returns_ok(self):
        """GET /api/ returns {app: 'CyberFeed', ok: true} without auth"""
        response = requests.get(f"{BASE_URL}/api/")
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        assert data.get("app") == "CyberFeed", "Response should have app: 'CyberFeed'"
        assert data.get("ok") == True, "Response should have ok: true"
        
        print("✓ Root endpoint returns ok without auth")


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
