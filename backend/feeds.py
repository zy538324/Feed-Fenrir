"""Cybersecurity RSS Dashboard — feed registry."""
from __future__ import annotations

FEEDS = [
    # ── Vulnerabilities & CVE advisories ───────────────────────────────────
    {"id": "msrc", "name": "Microsoft Security Response Center",
     "url": "https://msrc.microsoft.com/update-guide/rss",
     "category": "vulnerabilities"},
    {"id": "project_zero", "name": "Google Project Zero",
     "url": "https://googleprojectzero.blogspot.com/feeds/posts/default",
     "category": "vulnerabilities"},
    {"id": "rapid7", "name": "Rapid7 Blog",
     "url": "https://www.rapid7.com/blog/rss/",
     "category": "vulnerabilities"},
    {"id": "tenable", "name": "Tenable Research",
     "url": "https://www.tenable.com/blog/feed",
     "category": "vulnerabilities"},

    # ── Threats, malware & breaches ───────────────────────────────────────
    {"id": "the_hacker_news", "name": "The Hacker News",
     "url": "https://feeds.feedburner.com/TheHackersNews",
     "category": "threats"},
    {"id": "bleeping_computer", "name": "BleepingComputer",
     "url": "https://www.bleepingcomputer.com/feed/",
     "category": "threats"},
    {"id": "krebs", "name": "Krebs on Security",
     "url": "https://krebsonsecurity.com/feed/",
     "category": "threats"},
    {"id": "threatpost", "name": "Threatpost",
     "url": "https://threatpost.com/feed/",
     "category": "threats"},

    # ── Industry news & analysis ──────────────────────────────────────────
    {"id": "dark_reading", "name": "Dark Reading",
     "url": "https://www.darkreading.com/rss.xml",
     "category": "industry"},
    {"id": "security_week", "name": "SecurityWeek",
     "url": "https://feeds.feedburner.com/securityweek",
     "category": "industry"},
    {"id": "schneier", "name": "Schneier on Security",
     "url": "https://www.schneier.com/feed/atom/",
     "category": "industry"},
    {"id": "helpnet", "name": "Help Net Security",
     "url": "https://www.helpnetsecurity.com/feed/",
     "category": "industry"},

    # ── Detections & research ─────────────────────────────────────────────
    {"id": "sans_isc", "name": "SANS Internet Storm Center",
     "url": "https://isc.sans.edu/rssfeed.xml",
     "category": "detections"},
    {"id": "unit42", "name": "Palo Alto Unit 42",
     "url": "https://unit42.paloaltonetworks.com/feed/",
     "category": "detections"},
    {"id": "mandiant", "name": "Mandiant Threat Intelligence",
     "url": "https://www.mandiant.com/resources/blog/rss.xml",
     "category": "detections"},
    {"id": "crowdstrike", "name": "CrowdStrike Blog",
     "url": "https://www.crowdstrike.com/blog/feed/",
     "category": "detections"},
]

CATEGORY_LABELS = {
    "vulnerabilities": "Vulnerabilities",
    "threats": "Threats & Breaches",
    "industry": "Industry & Analysis",
    "detections": "Detections & Research",
}
