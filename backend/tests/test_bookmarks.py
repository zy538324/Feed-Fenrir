"""
Bookmarks endpoint tests for CyberFeed API.
Tests: GET /api/bookmarks, POST /api/bookmarks, DELETE /api/bookmarks/{id}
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


def get_first_article_id(token):
    """Helper to get first article ID for bookmark tests"""
    response = requests.get(
        f"{BASE_URL}/api/articles?limit=1",
        headers={"Authorization": f"Bearer {token}"}
    )
    if response.status_code == 200:
        articles = response.json().get("articles", [])
        if articles:
            return articles[0]["id"]
    return None


class TestBookmarksEndpoint:
    """Bookmarks CRUD tests"""
    
    def test_get_bookmarks_returns_user_articles(self):
        """GET /api/bookmarks returns user's saved articles"""
        token = get_auth_token()
        assert token, "Failed to get auth token"
        
        response = requests.get(
            f"{BASE_URL}/api/bookmarks",
            headers={"Authorization": f"Bearer {token}"}
        )
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        # Verify response structure
        assert "articles" in data, "Response should contain articles array"
        assert "ids" in data, "Response should contain ids array"
        assert isinstance(data["articles"], list)
        assert isinstance(data["ids"], list)
        
        print(f"✓ Bookmarks endpoint returns {len(data['articles'])} bookmarked articles")
    
    def test_add_bookmark_success(self):
        """POST /api/bookmarks with {article_id} adds bookmark"""
        token = get_auth_token()
        assert token, "Failed to get auth token"
        
        article_id = get_first_article_id(token)
        assert article_id, "Failed to get article ID for testing"
        
        response = requests.post(
            f"{BASE_URL}/api/bookmarks",
            headers={"Authorization": f"Bearer {token}"},
            json={"article_id": article_id}
        )
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        
        data = response.json()
        assert data.get("ok") == True, "Response should have ok: true"
        
        # Verify bookmark was added by fetching bookmarks
        get_resp = requests.get(
            f"{BASE_URL}/api/bookmarks",
            headers={"Authorization": f"Bearer {token}"}
        )
        assert get_resp.status_code == 200
        bookmarks = get_resp.json()
        assert article_id in bookmarks["ids"], "Article should be in bookmarks"
        
        print(f"✓ Bookmark added successfully for article {article_id[:20]}...")
    
    def test_add_bookmark_idempotent(self):
        """POST /api/bookmarks is idempotent (adding same article twice succeeds)"""
        token = get_auth_token()
        assert token, "Failed to get auth token"
        
        article_id = get_first_article_id(token)
        assert article_id, "Failed to get article ID for testing"
        
        # Add bookmark twice
        for i in range(2):
            response = requests.post(
                f"{BASE_URL}/api/bookmarks",
                headers={"Authorization": f"Bearer {token}"},
                json={"article_id": article_id}
            )
            assert response.status_code == 200, f"Attempt {i+1}: Expected 200, got {response.status_code}"
        
        # Verify only one bookmark exists
        get_resp = requests.get(
            f"{BASE_URL}/api/bookmarks",
            headers={"Authorization": f"Bearer {token}"}
        )
        assert get_resp.status_code == 200
        bookmarks = get_resp.json()
        
        # Count occurrences of article_id
        count = bookmarks["ids"].count(article_id)
        assert count == 1, f"Article should appear only once, found {count} times"
        
        print("✓ Bookmark is idempotent (no duplicates)")
    
    def test_add_bookmark_invalid_article_returns_404(self):
        """POST /api/bookmarks with invalid article_id returns 404"""
        token = get_auth_token()
        assert token, "Failed to get auth token"
        
        response = requests.post(
            f"{BASE_URL}/api/bookmarks",
            headers={"Authorization": f"Bearer {token}"},
            json={"article_id": "nonexistent_article_id_12345"}
        )
        
        assert response.status_code == 404, f"Expected 404, got {response.status_code}"
        print("✓ Invalid article_id correctly returns 404")
    
    def test_delete_bookmark_success(self):
        """DELETE /api/bookmarks/{id} removes bookmark"""
        token = get_auth_token()
        assert token, "Failed to get auth token"
        
        article_id = get_first_article_id(token)
        assert article_id, "Failed to get article ID for testing"
        
        # First add the bookmark
        add_resp = requests.post(
            f"{BASE_URL}/api/bookmarks",
            headers={"Authorization": f"Bearer {token}"},
            json={"article_id": article_id}
        )
        assert add_resp.status_code == 200
        
        # Delete the bookmark
        del_resp = requests.delete(
            f"{BASE_URL}/api/bookmarks/{article_id}",
            headers={"Authorization": f"Bearer {token}"}
        )
        
        assert del_resp.status_code == 200, f"Expected 200, got {del_resp.status_code}: {del_resp.text}"
        
        data = del_resp.json()
        assert data.get("ok") == True, "Response should have ok: true"
        
        # Verify bookmark was removed
        get_resp = requests.get(
            f"{BASE_URL}/api/bookmarks",
            headers={"Authorization": f"Bearer {token}"}
        )
        assert get_resp.status_code == 200
        bookmarks = get_resp.json()
        assert article_id not in bookmarks["ids"], "Article should not be in bookmarks after delete"
        
        print(f"✓ Bookmark deleted successfully for article {article_id[:20]}...")
    
    def test_bookmarks_without_auth_returns_401(self):
        """Bookmarks endpoints require auth (401 without)"""
        # GET
        get_resp = requests.get(f"{BASE_URL}/api/bookmarks")
        assert get_resp.status_code == 401, f"GET: Expected 401, got {get_resp.status_code}"
        
        # POST
        post_resp = requests.post(
            f"{BASE_URL}/api/bookmarks",
            json={"article_id": "test"}
        )
        assert post_resp.status_code == 401, f"POST: Expected 401, got {post_resp.status_code}"
        
        # DELETE
        del_resp = requests.delete(f"{BASE_URL}/api/bookmarks/test")
        assert del_resp.status_code == 401, f"DELETE: Expected 401, got {del_resp.status_code}"
        
        print("✓ All bookmark endpoints require auth (401 without)")


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
