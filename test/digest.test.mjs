import test from "node:test";
import assert from "node:assert/strict";
import { buildDigest, rankStories } from "../src/digest.js";

const MONDAY_NOON = Date.parse("2027-01-11T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

let nextId = 0;
function story(title, { description = "", cves = [], feed = "feed_a", at = MONDAY_NOON - 1000 } = {}) {
  nextId += 1;
  return { title, description, cves, feed_id: feed, feed_name: feed, link: `https://example.com/${nextId}`, pub_date: at };
}
const build = (articles, { now = MONDAY_NOON, picks = [], kev = null } = {}) => buildDigest({ articles, feeds: [], kev, picks, now });
const titles = (stories) => stories.map((s) => s.title);

test("exploited and listed by CISA beats everything else; round-ups and everyday words do not score", () => {
  const ranked = rankStories([
    story("Weekly Recap: zero-day attacks, ransomware, critical flaws exploited in the wild"),
    story("Open-source tool helps 40 percent of Salesforce teams"),
    story("Acme Router critical RCE flaw patched", { cves: ["CVE-2027-0002"] }),
    story("Hackers exploit Borealis Gateway flaw", { cves: ["CVE-2027-0001"] })
  ], { "CVE-2027-0001": ["2027-01-10"] }, MONDAY_NOON);
  assert.deepEqual(titles(ranked), ["Hackers exploit Borealis Gateway flaw", "Acme Router critical RCE flaw patched"]);
  assert.equal(ranked[0].score, ranked[0].reasons.reduce((sum, r) => sum + r.points, 0));
});

test("a possible or ruled-out attack is not reported as exploitation", () => {
  const why = (description) => rankStories([story("Critical flaw in Acme Router", { description })], {}, MONDAY_NOON)[0].reasons.map((r) => r.why);
  const exploited = "Reported as exploited in attacks";
  assert.ok(why("The bug is being exploited in attacks.").includes(exploited));
  assert.ok(!why("The bug could be exploited by a remote attacker.").includes(exploited));
  assert.ok(!why("There is no evidence that it has been exploited in attacks.").includes(exploited));
  assert.ok(!why("It has not yet been exploited in attacks.").includes(exploited));
});

test("one event in two feeds is one story; two different CVEs in one product are not", () => {
  const same = rankStories([
    story("Northwind Logistics confirms data breach", { feed: "feed_a" }),
    story("Hackers stole customer records from Northwind Logistics", { feed: "feed_b" })
  ], {}, MONDAY_NOON);
  assert.equal(same.length, 1);
  assert.equal(same[0].coverage.length, 1);

  const different = rankStories([
    story("Acme Router Console remote code execution", { cves: ["CVE-2027-0001"] }),
    story("Acme Router Console remote code execution", { cves: ["CVE-2027-0002"] })
  ], {}, MONDAY_NOON);
  assert.equal(different.length, 2);
});

test("the weekday pick stays fixed all day and is not offered again", () => {
  const first = story("Acme Router zero-day exploited in attacks", { cves: ["CVE-2027-0001"] });
  const monday = build([first]);
  assert.equal(monday.digest.pick_is_final, true);

  const bigger = story("CISA orders emergency fix for critical Borealis RCE flaw exploited in attacks", { cves: ["CVE-2027-0009"] });
  const later = build([first, bigger], { now: MONDAY_NOON + 60 * 60 * 1000, picks: monday.picks });
  assert.equal(later.digest.pick.title, first.title);
  assert.equal(later.digest.runners_up[0].title, bigger.title);
  assert.equal(later.picks, monday.picks);

  const followUp = story("Attackers exploit Acme Router bug in new wave", { cves: ["CVE-2027-0001"] });
  const tuesday = build([first, followUp, bigger], { now: MONDAY_NOON + DAY, picks: monday.picks });
  assert.equal(tuesday.digest.pick.title, bigger.title);
  assert.deepEqual(tuesday.digest.runners_up, []);
  assert.deepEqual(titles(tuesday.digest.recent_picks), [first.title]);
});

test("picks are fixed on weekdays from 06:00 London time, summer time included", () => {
  const isFinalAt = (iso) => {
    const now = Date.parse(iso);
    return build([story("Acme Router zero-day", { at: now - 1000 })], { now }).digest.pick_is_final;
  };
  assert.equal(isFinalAt("2027-01-11T05:59:00Z"), false);
  assert.equal(isFinalAt("2027-01-11T06:00:00Z"), true);
  assert.equal(isFinalAt("2027-07-05T05:00:00Z"), true); // 06:00 BST
  assert.equal(isFinalAt("2027-01-10T12:00:00Z"), false); // Sunday
});

test("a day with nothing to report gives an empty pick, not an error", () => {
  const { digest, picks } = build([story("New office opens in Leeds")]);
  assert.equal(digest.pick, null);
  assert.deepEqual(picks, []);
});
