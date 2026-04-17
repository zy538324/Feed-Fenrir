"""
Articles endpoint tests for CyberFeed API.
Tests: GET /api/articles with filters (category, severity, search)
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


class TestArticlesEndpoint:
    """GET /api/articles tests"""
    
    def test_articles_returns_paginated_response(self):
        """GET /api/articles returns {articles, total, limit, offset}"""
        token = get_auth_token()
        assert token, "Failed to get auth token"
        
        response = requests.get(
            f"{BASE_URL}/api/articles",
            headers={"Authorization": f"Bearer {token}"}
        )
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        # Verify response structure
        assert "articles" in data, "Response should contain articles array"
        assert "total" in data, "Response should contain total count"
        assert "limit" in data, "Response should contain limit"
        assert "offset" in data, "Response should contain offset"
        
        assert isinstance(data["articles"], list)
        assert isinstance(data["total"], int)
        assert data["total"] > 0, "Should have articles in database"
        
        print(f"✓ Articles endpoint returns {len(data['articles'])} articles, total={data['total']}")
    
    def test_articles_structure(self):
        """Articles contain required fields: id, title, feed_name, category, pub_date, description, severity, cves"""
        token = get_auth_token()
        assert token, "Failed to get auth token"
        
        response = requests.get(
            f"{BASE_URL}/api/articles?limit=5",
            headers={"Authorization": f"Bearer {token}"}
        )
        
        assert response.status_code == 200
        data = response.json()
        
        assert len(data["articles"]) > 0, "Should have at least one article"
        
        article = data["articles"][0]
        required_fields = ["id", "title", "feed_name", "category", "pub_date", "description", "cves"]
        
        for field in required_fields:
            assert field in article, f"Article should contain '{field}' field"
        
        # severity can be null, high, or critical
        assert "severity" in article, "Article should contain 'severity' field"
        assert article["severity"] in [None, "high", "critical"], f"Invalid severity: {article['severity']}"
        
        # cves should be an array
        assert isinstance(article["cves"], list), "cves should be an array"
        
        print(f"✓ Article structure valid: id={article['id'][:20]}..., severity={article['severity']}")
    
    def test_articles_filter_by_category(self):
        """GET /api/articles?category=vulnerabilities filters by category"""
        token = get_auth_token()
        assert token, "Failed to get auth token"
        
        response = requests.get(
            f"{BASE_URL}/api/articles?category=vulnerabilities&limit=20",
            headers={"Authorization": f"Bearer {token}"}
        )
        
        assert response.status_code == 200
        data = response.json()
        
        # All returned articles should be in vulnerabilities category
        for article in data["articles"]:
            assert article["category"] == "vulnerabilities", f"Expected vulnerabilities, got {article['category']}"
        
        print(f"✓ Category filter works: {len(data['articles'])} vulnerabilities articles")
    
    def test_articles_filter_by_severity_critical(self):
        """GET /api/articles?severity=critical filters by severity"""
        token = get_auth_token()
        assert token, "Failed to get auth token"
        
        response = requests.get(
            f"{BASE_URL}/api/articles?severity=critical&limit=50",
            headers={"Authorization": f"Bearer {token}"}
        )
        
        assert response.status_code == 200
        data = response.json()
        
        # All returned articles should have critical severity
        for article in data["articles"]:
            assert article["severity"] == "critical", f"Expected critical, got {article['severity']}"
        
        print(f"✓ Severity filter works: {len(data['articles'])} critical articles")
    
    def test_articles_filter_by_severity_high(self):
        """GET /api/articles?severity=high filters by high severity"""
        token = get_auth_token()
        assert token, "Failed to get auth token"
        
        response = requests.get(
            f"{BASE_URL}/api/articles?severity=high&limit=50",
            headers={"Authorization": f"Bearer {token}"}
        )
        
        assert response.status_code == 200
        data = response.json()
        
        # All returned articles should have high severity
        for article in data["articles"]:
            assert article["severity"] == "high", f"Expected high, got {article['severity']}"
        
        print(f"✓ High severity filter works: {len(data['articles'])} high severity articles")
    
    def test_articles_search_case_insensitive(self):
        """GET /api/articles?search=ransomware filters via case-insensitive regex"""
        token = get_auth_token()
        assert token, "Failed to get auth token"
        
        # Search for a common security term
        response = requests.get(
            f"{BASE_URL}/api/articles?search=security&limit=20",
            headers={"Authorization": f"Bearer {token}"}
        )
        
        assert response.status_code == 200
        data = response.json()
        
        # Verify search works (should find articles with 'security' in title/description)
        if len(data["articles"]) > 0:
            # Check that at least one article contains the search term
            found_match = False
            for article in data["articles"]:
                text = f"{article['title']} {article['description']}".lower()
                if "security" in text:
                    found_match = True
                    break
            assert found_match, "Search should return articles containing the search term"
        
        print(f"✓ Search filter works: {len(data['articles'])} articles matching 'security'")
    
    def test_articles_pagination(self):
        """Articles pagination with limit and offset works"""
        token = get_auth_token()
        assert token, "Failed to get auth token"
        
        # Get first page
        resp1 = requests.get(
            f"{BASE_URL}/api/articles?limit=5&offset=0",
            headers={"Authorization": f"Bearer {token}"}
        )
        assert resp1.status_code == 200
        page1 = resp1.json()
        
        # Get second page
        resp2 = requests.get(
            f"{BASE_URL}/api/articles?limit=5&offset=5",
            headers={"Authorization": f"Bearer {token}"}
        )
        assert resp2.status_code == 200
        page2 = resp2.json()
        
        # Verify different articles
        if len(page1["articles"]) > 0 and len(page2["articles"]) > 0:
            page1_ids = {a["id"] for a in page1["articles"]}
            page2_ids = {a["id"] for a in page2["articles"]}
            assert page1_ids.isdisjoint(page2_ids), "Pagination should return different articles"
        
        print(f"✓ Pagination works: page1={len(page1['articles'])}, page2={len(page2['articles'])}")
    
    def test_articles_without_auth_returns_401(self):
        """GET /api/articles without auth returns 401"""
        response = requests.get(f"{BASE_URL}/api/articles")
        
        assert response.status_code == 401, f"Expected 401, got {response.status_code}"
        print("✓ Articles endpoint requires auth (401 without)")


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
