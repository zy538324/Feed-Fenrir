// Ranks recent stories by how concerning they are and fixes one pick per weekday.
// Pure functions only: worker.js reads and writes the database.

const HOUR_MS = 60 * 60 * 1000;
export const DIGEST_WINDOW_MS = 72 * HOUR_MS; // Monday's pick still sees Friday's news
const PICK_HOUR = 6; // London time. The first refresh after this fixes the day's pick
const PICKS_REMEMBERED = 30; // a story already picked is not offered again
const RUNNERS_UP = 9;
const KEV_RECENT_MS = 30 * 24 * HOUR_MS;

// Full points when the headline says it, half when only the summary does.
const SIGNALS = [
  {
    why: "Reported as exploited in attacks",
    points: 25,
    re: /\bactively exploit|\bexploited (?:in|by|as|against)\b|\b(?:hackers?|attackers?|actors?|gangs?) (?:(?:are|is|have|has|been|now|already|actively) )*exploit|\b(?:active|mass|ongoing|widespread) exploitation\b|\bunder (?:active )?(?:attack|exploitation)\b/i
  },
  { why: "Zero-day", points: 15, re: /\b(?:zero|0)[ -]?days?\b/i },
  {
    why: "Rated critical",
    points: 15,
    re: /\b(?:critical|maximum|max)(?:[ -]severity)?(?! infrastructure)(?: [\w.&/-]+){0,5}? (?:flaws?|vulnerabilit(?:y|ies)|bugs?|rce)\b/i,
    fact: /\bcvss\b[\s\w.:=-]{0,20}?\b(?:9\.\d|10(?:\.0)?)\b/i // a published score counts in full wherever it appears
  },
  {
    why: "Runs attacker code or bypasses login",
    points: 15,
    re: /\b(?:remote code|command|code) execution\b|\brce\b|\b(?:execute|run) (?:arbitrary |malicious )?(?:code|commands)\b|\bauth(?:entication)?[ -]bypass\b|\bbypass(?:es|ing)? authentication\b|\bunauthenticated\b|\bwithout authentication\b|\bwormable\b/i
  },
  {
    // Not "CISA flags" or "CISA adds": those announce its known-exploited list, which is scored separately.
    why: "Urgent warning from a national cyber agency",
    points: 25,
    re: /\b(?:ncsc|cisa|nsa|fbi|gchq|enisa|five eyes)\b[^.]{0,60}?\b(?:warn|urge|order|emergency)/i
  },
  { why: "Ransomware or extortion", points: 15, re: /\b(?:ransomware|extortion)\b/i },
  {
    why: "Supply-chain compromise",
    points: 15,
    re: /\bsupply[ -]chain (?:attack|compromise|breach|incident)|\b(?:malicious|compromised|backdoored|poisoned|trojani[sz]ed|hijacked) (?:\w+ ){0,2}?(?:packages?|extensions?|plugins?|updates?|librar(?:y|ies)|installers?)\b/i
  },
  { why: "Breach or data theft", points: 15, re: /\bbreach|\bdata (?:theft|leak)|\b(?:stole|stolen|leaked|exfiltrated|hacked)\b/i }
];

// "Could be exploited" and "no evidence it was exploited" are not reports of attacks.
const NOT_REPORTED = /\b(?:could|can|may|might|would) (?:be )?(?:\w+ly )?exploit\w*|\bno (?:known|evidence|signs?|indications?|reports?)\b[^.;]{0,60}?exploit\w*|\b(?:not|never) (?:\w+ ){0,4}?exploit\w*/gi;

// Round-ups mention everything, so they would win every day without being a story.
const ROUNDUP = /\bweekly\b|\bweek in review\b|\bthis week in\b|\brecap\b|\bround-?up\b|\bthreatsday\b|\bin other news\b|\bpodcast\b|\bstormcast\b|\bwebinar\b|\bnewsletter\b/i;

// Words too common in security headlines to show that two of them are about the same event.
const COMMON_WORDS = new Set(
  ("the and for with from that this has have had are was were its their into over after before amid via use uses used using new now says said " +
    "more most than not you your can could may will how why what when who which two three out off all lets let gives behind " +
    "hacker hackers attacker attackers attack attacks cyberattack cyberattacks hack hacks hacked breach breaches breached data security cyber " +
    "cybersecurity vulnerability vulnerabilities flaw flaws bug bugs exploit exploits exploited exploiting exploitation actively critical severity " +
    "high zero day days patch patches patched update updates fix fixes fixed warn warns warning urge urges flag flags alert cisa fbi nsa ncsc " +
    "ransomware malware phishing threat threats actor actors campaign user users customer customers million stole steal stolen theft leak leaks leaked " +
    "confirm confirms confirmed disclose discloses disclosed reveals compromise compromised compromises compromising remote code execution rce " +
    "authentication bypass access cve microsoft windows google apple android linux").split(" ")
);

function titleWords(title) {
  const words = String(title).toLowerCase().split(/[^a-z0-9]+/);
  return [...new Set(words.filter((w) => w.length > 2 && !/^\d+$/.test(w) && !COMMON_WORDS.has(w)))];
}

const storyKey = ({ title, cves = [] }) => ({ cves, words: titleWords(title) });

// CVEs settle it when both name some. Otherwise the headlines must share at least two distinctive words.
function sameStory(a, b) {
  if (a.cves.length && b.cves.length) return a.cves.some((cve) => b.cves.includes(cve));
  const shared = a.words.filter((w) => b.words.includes(w)).length;
  return shared >= 2 && shared >= Math.min(a.words.length, b.words.length) / 2;
}

function textPoints(article) {
  const title = article.title.replace(NOT_REPORTED, " ");
  const summary = article.description.replace(NOT_REPORTED, " ");
  return SIGNALS.map(({ points, re, fact }) => {
    if (re.test(title) || (fact && fact.test(`${title} ${summary}`))) return points;
    return re.test(summary) ? Math.ceil(points / 2) : 0;
  });
}

function knownExploited(cves, kev) {
  return cves.filter((cve) => kev[cve]).map((cve) => ({ cve, added: kev[cve][0], ransomware: Boolean(kev[cve][1]) }));
}

function kevReasons(listed, now) {
  if (!listed.length) return [];
  const newest = listed.map((k) => k.added).sort().pop();
  const recent = now - Date.parse(newest) <= KEV_RECENT_MS;
  const reasons = [{ why: `On CISA's known-exploited list since ${newest}`, points: recent ? 40 : 20 }];
  if (listed.some((k) => k.ransomware)) reasons.push({ why: "CISA links it to ransomware", points: 10 });
  return reasons;
}

const total = (reasons) => reasons.reduce((sum, r) => sum + r.points, 0);

// kev maps a CVE to [date added, 1 if used by ransomware groups]. See compactKev.
export function rankStories(articles, kev, now) {
  const candidates = articles
    .filter((a) => /^https?:\/\//i.test(a.link) && !ROUNDUP.test(a.title))
    .map((a) => {
      const points = textPoints(a);
      const score = points.reduce((sum, p) => sum + p, 0) + total(kevReasons(knownExploited(a.cves, kev), now));
      return { ...a, ...storyKey(a), points, score };
    })
    .filter((a) => a.score > 0)
    .sort((a, b) => b.score - a.score || b.pub_date - a.pub_date);

  const groups = [];
  for (const article of candidates) {
    const group = groups.find(([lead]) => sameStory(lead, article));
    if (group) group.push(article);
    else groups.push([article]);
  }

  return groups
    .map((group) => {
      const [lead, ...others] = group;
      const cves = [...new Set(group.flatMap((a) => a.cves))].sort();
      const listed = knownExploited(cves, kev);
      const reasons = kevReasons(listed, now);
      SIGNALS.forEach(({ why }, i) => {
        const points = Math.max(...group.map((a) => a.points[i]));
        if (points) reasons.push({ why, points });
      });
      const sources = new Set(group.map((a) => a.feed_id)).size;
      if (sources > 1) reasons.push({ why: `Covered by ${sources} of your sources`, points: Math.min(3, sources - 1) * 8 });
      const newest = Math.min(now, Math.max(...group.map((a) => a.pub_date || 0)));
      const daysOld = Math.floor((now - newest) / (24 * HOUR_MS));
      if (daysOld > 0) reasons.push({ why: `${daysOld} day${daysOld > 1 ? "s" : ""} old`, points: -5 * daysOld });
      return {
        title: lead.title,
        link: lead.link,
        feed_name: lead.feed_name,
        published_at: new Date(lead.pub_date).toISOString(),
        description: lead.description.slice(0, 300),
        score: total(reasons),
        reasons,
        cves,
        known_exploited: listed,
        coverage: others.map((a) => ({ feed_name: a.feed_name, title: a.title, link: a.link }))
      };
    })
    .sort((a, b) => b.score - a.score);
}

function londonClock(now) {
  const parts = {};
  const format = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23"
  });
  for (const { type, value } of format.formatToParts(now)) parts[type] = value;
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
    weekday: parts.weekday !== "Sat" && parts.weekday !== "Sun"
  };
}

function wasPicked(story, pickKeys) {
  const versions = [story, ...story.coverage].map(storyKey);
  return pickKeys.some((pick) => versions.some((version) => sameStory(pick, version)));
}

export function buildDigest({ articles, feeds, kev, picks, now }) {
  const { date, hour, weekday } = londonClock(now);
  const earlier = picks.filter((p) => p.date !== date);
  const earlierKeys = earlier.map(storyKey);
  const stories = rankStories(articles, kev ? kev.entries : {}, now).filter((s) => !wasPicked(s, earlierKeys));

  let pick = picks.find((p) => p.date === date);
  const pickedNow = !pick && weekday && hour >= PICK_HOUR && stories.length > 0;
  if (pickedNow) pick = { date, ...stories[0] };
  const isFinal = Boolean(pick);
  if (!pick) pick = stories[0] || null;

  return {
    picks: pickedNow ? [pick, ...picks].slice(0, PICKS_REMEMBERED) : picks,
    digest: {
      generated_at: new Date(now).toISOString(),
      date,
      pick,
      pick_is_final: isFinal,
      runners_up: stories.filter((s) => !wasPicked(s, [storyKey(pick)])).slice(0, RUNNERS_UP),
      recent_picks: earlier.slice(0, 10).map((p) => ({ date: p.date, title: p.title, link: p.link, cves: p.cves })),
      failing_feeds: feeds
        .filter((f) => f.last_error || !f.item_count)
        .map((f) => ({ name: f.name, problem: f.last_error || "returned no stories" })),
      kev_synced_at: kev ? new Date(kev.syncedMs).toISOString() : null
    }
  };
}

export function compactKev(catalogue) {
  const entries = {};
  for (const v of catalogue.vulnerabilities) {
    entries[v.cveID] = v.knownRansomwareCampaignUse === "Known" ? [v.dateAdded, 1] : [v.dateAdded];
  }
  return entries;
}
