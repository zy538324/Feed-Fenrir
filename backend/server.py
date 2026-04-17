"""CyberFeed — Cybersecurity RSS Dashboard backend."""
from dotenv import load_dotenv
load_dotenv()

import os
import re
import asyncio
import hashlib
import logging
from datetime import datetime, timezone, timedelta
from typing import Optional, List

import bcrypt
import jwt
import feedparser
import httpx
from bs4 import BeautifulSoup
from bson import ObjectId
from fastapi import FastAPI, Request, Response, HTTPException, Depends, APIRouter, Query
from fastapi.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, EmailStr, Field

from feeds import FEEDS, CATEGORY_LABELS

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("cyberfeed")

# ── DB ────────────────────────────────────────────────────────────────────
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]
client = AsyncIOMotorClient(MONGO_URL)
db = client[DB_NAME]

# ── Auth helpers ──────────────────────────────────────────────────────────
JWT_ALGORITHM = "HS256"
def get_jwt_secret() -> str:
    return os.environ["JWT_SECRET"]

def hash_password(p: str) -> str:
    return bcrypt.hashpw(p.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")

def verify_password(p: str, h: str) -> bool:
    try:
        return bcrypt.checkpw(p.encode("utf-8"), h.encode("utf-8"))
    except Exception:
        return False

def create_access_token(user_id: str, email: str) -> str:
    payload = {"sub": user_id, "email": email,
               "exp": datetime.now(timezone.utc) + timedelta(minutes=60), "type": "access"}
    return jwt.encode(payload, get_jwt_secret(), algorithm=JWT_ALGORITHM)

def create_refresh_token(user_id: str) -> str:
    payload = {"sub": user_id,
               "exp": datetime.now(timezone.utc) + timedelta(days=7), "type": "refresh"}
    return jwt.encode(payload, get_jwt_secret(), algorithm=JWT_ALGORITHM)

def set_auth_cookies(response: Response, access: str, refresh: str) -> None:
    response.set_cookie("access_token", access, httponly=True, secure=True,
                        samesite="none", max_age=3600, path="/")
    response.set_cookie("refresh_token", refresh, httponly=True, secure=True,
                        samesite="none", max_age=604800, path="/")

async def get_current_user(request: Request) -> dict:
    token = request.cookies.get("access_token")
    if not token:
        auth = request.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            token = auth[7:]
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(token, get_jwt_secret(), algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "access":
            raise HTTPException(status_code=401, detail="Invalid token type")
        user = await db.users.find_one({"_id": ObjectId(payload["sub"])})
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
        user["id"] = str(user["_id"])
        user.pop("_id", None)
        user.pop("password_hash", None)
        return user
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")

# ── Models ────────────────────────────────────────────────────────────────
class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)
    display_name: Optional[str] = None

class LoginIn(BaseModel):
    email: EmailStr
    password: str

class UserOut(BaseModel):
    id: str
    email: str
    display_name: str
    role: str = "user"

class BookmarkIn(BaseModel):
    article_id: str

# ── FastAPI app ───────────────────────────────────────────────────────────
app = FastAPI(title="CyberFeed API")
api = APIRouter(prefix="/api")

# CORS — allow origin with credentials
cors_origins_env = os.environ.get("CORS_ORIGINS", "*")
if cors_origins_env == "*":
    # Using allow_origin_regex to support credentials with any origin
    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=".*",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
else:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[o.strip() for o in cors_origins_env.split(",")],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

# ── Auth endpoints ────────────────────────────────────────────────────────
async def _brute_check(identifier: str) -> None:
    doc = await db.login_attempts.find_one({"identifier": identifier})
    if doc and doc.get("count", 0) >= 5:
        locked_until = doc.get("locked_until")
        if locked_until and locked_until > datetime.now(timezone.utc):
            raise HTTPException(status_code=429, detail="Too many attempts. Try again later.")

async def _brute_record_fail(identifier: str) -> None:
    await db.login_attempts.update_one(
        {"identifier": identifier},
        {"$inc": {"count": 1},
         "$set": {"locked_until": datetime.now(timezone.utc) + timedelta(minutes=15)}},
        upsert=True,
    )

async def _brute_clear(identifier: str) -> None:
    await db.login_attempts.delete_one({"identifier": identifier})

@api.post("/auth/register")
async def register(data: RegisterIn, request: Request, response: Response):
    email = data.email.lower()
    existing = await db.users.find_one({"email": email})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    doc = {
        "email": email,
        "password_hash": hash_password(data.password),
        "display_name": data.display_name or email.split("@")[0],
        "role": "user",
        "created_at": datetime.now(timezone.utc),
    }
    res = await db.users.insert_one(doc)
    uid = str(res.inserted_id)
    access = create_access_token(uid, email)
    refresh = create_refresh_token(uid)
    set_auth_cookies(response, access, refresh)
    return {"id": uid, "email": email, "display_name": doc["display_name"],
            "role": "user", "access_token": access}

@api.post("/auth/login")
async def login(data: LoginIn, request: Request, response: Response):
    email = data.email.lower()
    ip = request.client.host if request.client else "?"
    ident = f"{ip}:{email}"
    await _brute_check(ident)
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(data.password, user["password_hash"]):
        await _brute_record_fail(ident)
        raise HTTPException(status_code=401, detail="Invalid credentials")
    await _brute_clear(ident)
    uid = str(user["_id"])
    access = create_access_token(uid, email)
    refresh = create_refresh_token(uid)
    set_auth_cookies(response, access, refresh)
    return {"id": uid, "email": email,
            "display_name": user.get("display_name", email),
            "role": user.get("role", "user"),
            "access_token": access}

@api.post("/auth/logout")
async def logout(response: Response):
    response.delete_cookie("access_token", path="/")
    response.delete_cookie("refresh_token", path="/")
    return {"ok": True}

@api.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    return user

# ── Feeds / Articles ──────────────────────────────────────────────────────

CVE_RE = re.compile(r"CVE-\d{4}-\d{4,7}", re.IGNORECASE)
CRITICAL_WORDS = {"critical", "rce", "remote code execution", "zero-day", "0-day", "0day",
                  "actively exploited", "wormable", "ransomware"}
HIGH_WORDS = {"high severity", "exploit", "vulnerability", "privilege escalation",
              "patch now", "under attack", "breach"}

def _extract_severity(title: str, desc: str) -> Optional[str]:
    text = f"{title} {desc}".lower()
    if any(w in text for w in CRITICAL_WORDS):
        return "critical"
    if any(w in text for w in HIGH_WORDS):
        return "high"
    return None

def _extract_cves(title: str, desc: str) -> List[str]:
    found = set()
    for t in (title, desc):
        for m in CVE_RE.findall(t or ""):
            found.add(m.upper())
    return sorted(found)

def _clean_html(s: str) -> str:
    if not s:
        return ""
    soup = BeautifulSoup(s, "lxml")
    for tag in soup(["script", "style"]):
        tag.decompose()
    text = soup.get_text(" ", strip=True)
    return re.sub(r"\s+", " ", text)[:600]

def _extract_image(entry) -> Optional[str]:
    # media thumbnail / content
    for key in ("media_thumbnail", "media_content"):
        media = entry.get(key) or []
        for m in media:
            url = m.get("url") if isinstance(m, dict) else None
            if url:
                return url
    # enclosures
    for enc in entry.get("enclosures", []) or []:
        if enc.get("type", "").startswith("image"):
            return enc.get("href") or enc.get("url")
    # image in summary HTML
    summary = entry.get("summary", "") or entry.get("description", "")
    if summary:
        soup = BeautifulSoup(summary, "lxml")
        img = soup.find("img")
        if img and img.get("src"):
            return img["src"]
    return None

def _pub_ms(entry) -> Optional[int]:
    for k in ("published_parsed", "updated_parsed"):
        val = entry.get(k)
        if val:
            try:
                return int(datetime(*val[:6], tzinfo=timezone.utc).timestamp() * 1000)
            except Exception:
                pass
    return None

def _article_id(feed_id: str, link: str) -> str:
    return hashlib.sha1(f"{feed_id}|{link}".encode("utf-8")).hexdigest()

async def _fetch_feed(client: httpx.AsyncClient, feed: dict) -> dict:
    try:
        headers = {
            "User-Agent": "Mozilla/5.0 (compatible; FeedFetcher-Google; http://www.google.com/bot.html)",
            "Accept": "application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.8",
        }
        r = await client.get(feed["url"], headers=headers, timeout=20.0,
                              follow_redirects=True)
        r.raise_for_status()
        parsed = feedparser.parse(r.content)
        items = []
        for entry in parsed.entries[:40]:
            link = entry.get("link") or ""
            title = entry.get("title") or "Untitled"
            desc = _clean_html(entry.get("summary", "") or entry.get("description", ""))
            pub = _pub_ms(entry)
            image = _extract_image(entry)
            cves = _extract_cves(title, desc)
            severity = _extract_severity(title, desc)
            items.append({
                "_id": _article_id(feed["id"], link),
                "feed_id": feed["id"],
                "feed_name": feed["name"],
                "category": feed["category"],
                "title": title,
                "link": link,
                "description": desc,
                "image_url": image,
                "pub_date": pub,
                "author": entry.get("author", ""),
                "cves": cves,
                "severity": severity,
                "fetched_at": datetime.now(timezone.utc),
            })
        return {"feed": feed, "items": items, "ok": True, "error": None}
    except Exception as e:
        log.warning("feed fail %s: %s", feed["id"], e)
        return {"feed": feed, "items": [], "ok": False, "error": str(e)}

REFRESH_STATE = {"running": False, "last_run": None, "last_result": None, "next_run": None}

async def refresh_all_feeds() -> dict:
    if REFRESH_STATE["running"]:
        return {"started": False, "reason": "already running"}
    REFRESH_STATE["running"] = True
    try:
        total_new = 0
        errors = 0
        async with httpx.AsyncClient() as http_client:
            tasks = [_fetch_feed(http_client, f) for f in FEEDS]
            results = await asyncio.gather(*tasks)
        for res in results:
            feed = res["feed"]
            items = res["items"]
            new_count = 0
            for item in items:
                r = await db.articles.update_one(
                    {"_id": item["_id"]},
                    {"$setOnInsert": item},
                    upsert=True,
                )
                if r.upserted_id is not None:
                    new_count += 1
            total_new += new_count
            if not res["ok"]:
                errors += 1
            await db.feed_meta.update_one(
                {"_id": feed["id"]},
                {"$set": {
                    "_id": feed["id"],
                    "name": feed["name"],
                    "category": feed["category"],
                    "url": feed["url"],
                    "item_count": len(items),
                    "last_fetched": datetime.now(timezone.utc),
                    "last_error": res["error"],
                    "last_new": new_count,
                }},
                upsert=True,
            )
        REFRESH_STATE["last_run"] = int(datetime.now(timezone.utc).timestamp() * 1000)
        REFRESH_STATE["last_result"] = {"totalNew": total_new, "errors": errors,
                                        "feeds": len(FEEDS)}
        REFRESH_STATE["next_run"] = int((datetime.now(timezone.utc) +
                                          timedelta(minutes=15)).timestamp() * 1000)
        return {"started": True, "totalNew": total_new, "errors": errors}
    finally:
        REFRESH_STATE["running"] = False

@api.post("/refresh")
async def refresh_now(user: dict = Depends(get_current_user)):
    if REFRESH_STATE["running"]:
        return {"started": False, "message": "A refresh is already in progress"}
    asyncio.create_task(refresh_all_feeds())
    return {"started": True}

@api.get("/status")
async def status(user: dict = Depends(get_current_user)):
    return {"scheduler": {
        "running": REFRESH_STATE["running"],
        "lastRun": REFRESH_STATE["last_run"],
        "nextRun": REFRESH_STATE["next_run"],
        "lastResult": REFRESH_STATE["last_result"],
    }}

def _serialize_article(doc: dict) -> dict:
    doc = dict(doc)
    doc["id"] = doc.pop("_id")
    if isinstance(doc.get("fetched_at"), datetime):
        doc["fetched_at"] = doc["fetched_at"].isoformat()
    return doc

@api.get("/articles")
async def list_articles(
    user: dict = Depends(get_current_user),
    category: str = Query("", max_length=40),
    search: str = Query("", max_length=140),
    severity: str = Query("", max_length=20),
    limit: int = Query(30, ge=1, le=120),
    offset: int = Query(0, ge=0),
):
    query = {}
    if category:
        query["category"] = category
    if severity:
        query["severity"] = severity
    if search:
        query["$or"] = [
            {"title": {"$regex": re.escape(search), "$options": "i"}},
            {"description": {"$regex": re.escape(search), "$options": "i"}},
            {"cves": {"$regex": re.escape(search), "$options": "i"}},
        ]
    total = await db.articles.count_documents(query)
    cursor = db.articles.find(query).sort("pub_date", -1).skip(offset).limit(limit)
    articles = [_serialize_article(d) async for d in cursor]
    return {"articles": articles, "total": total, "limit": limit, "offset": offset}

@api.get("/categories")
async def list_categories(user: dict = Depends(get_current_user)):
    pipe = [{"$group": {"_id": "$category", "total": {"$sum": 1}}}]
    rows = [d async for d in db.articles.aggregate(pipe)]
    return {"categories": [{"category": r["_id"], "total": r["total"]} for r in rows],
            "labels": CATEGORY_LABELS}

@api.get("/feeds")
async def list_feeds(user: dict = Depends(get_current_user)):
    out = []
    for f in FEEDS:
        meta = await db.feed_meta.find_one({"_id": f["id"]}) or {}
        out.append({
            "id": f["id"],
            "name": f["name"],
            "category": f["category"],
            "meta": {
                "item_count": meta.get("item_count", 0),
                "last_fetched": meta["last_fetched"].isoformat()
                    if isinstance(meta.get("last_fetched"), datetime) else None,
                "last_error": meta.get("last_error"),
                "last_new": meta.get("last_new", 0),
            },
        })
    return {"feeds": out}

# ── Bookmarks ─────────────────────────────────────────────────────────────
@api.get("/bookmarks")
async def get_bookmarks(user: dict = Depends(get_current_user)):
    cursor = db.bookmarks.find({"user_id": user["id"]}).sort("created_at", -1)
    ids = [d["article_id"] async for d in cursor]
    if not ids:
        return {"articles": [], "ids": []}
    articles = [_serialize_article(d) async for d in db.articles.find({"_id": {"$in": ids}})]
    # preserve order
    order = {aid: i for i, aid in enumerate(ids)}
    articles.sort(key=lambda a: order.get(a["id"], 0))
    return {"articles": articles, "ids": ids}

@api.post("/bookmarks")
async def add_bookmark(body: BookmarkIn, user: dict = Depends(get_current_user)):
    art = await db.articles.find_one({"_id": body.article_id})
    if not art:
        raise HTTPException(status_code=404, detail="Article not found")
    await db.bookmarks.update_one(
        {"user_id": user["id"], "article_id": body.article_id},
        {"$setOnInsert": {"user_id": user["id"], "article_id": body.article_id,
                           "created_at": datetime.now(timezone.utc)}},
        upsert=True,
    )
    return {"ok": True}

@api.delete("/bookmarks/{article_id}")
async def del_bookmark(article_id: str, user: dict = Depends(get_current_user)):
    await db.bookmarks.delete_one({"user_id": user["id"], "article_id": article_id})
    return {"ok": True}

@api.get("/")
async def root():
    return {"app": "CyberFeed", "ok": True}

app.include_router(api)

# ── Startup ───────────────────────────────────────────────────────────────
async def seed_admin():
    email = os.environ.get("ADMIN_EMAIL", "admin@cyberfeed.local").lower()
    pw = os.environ.get("ADMIN_PASSWORD", "CyberAdmin!23")
    existing = await db.users.find_one({"email": email})
    if existing is None:
        await db.users.insert_one({
            "email": email,
            "password_hash": hash_password(pw),
            "display_name": "CyberFeed Admin",
            "role": "admin",
            "created_at": datetime.now(timezone.utc),
        })
        log.info("seeded admin %s", email)
    elif not verify_password(pw, existing["password_hash"]):
        await db.users.update_one(
            {"email": email},
            {"$set": {"password_hash": hash_password(pw)}},
        )
        log.info("updated admin password")

async def _periodic_refresh():
    # initial refresh after brief delay
    await asyncio.sleep(3)
    while True:
        try:
            await refresh_all_feeds()
        except Exception as e:
            log.exception("refresh loop error: %s", e)
        await asyncio.sleep(15 * 60)

@app.on_event("startup")
async def on_startup():
    await db.users.create_index("email", unique=True)
    await db.login_attempts.create_index("identifier")
    await db.articles.create_index([("pub_date", -1)])
    await db.articles.create_index("category")
    await db.articles.create_index("severity")
    await db.bookmarks.create_index([("user_id", 1), ("article_id", 1)], unique=True)
    await seed_admin()
    asyncio.create_task(_periodic_refresh())
