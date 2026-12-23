#!/usr/bin/env node
// Lists what AWS changed since the last review of this site, as a Markdown report on
// stdout. What to watch, and the date of that review, are in freshness.json.
//
// - What's New: matched on when AWS created the entry as well as its date. AWS often
//   adds entries days after the date printed on them.
// - Document history feeds: AWS documentation changes that never get an announcement.
// - Pages: names on an AWS page that a file here does not list, and the reverse.
//
// A source that cannot be read, or that yields nothing where it always should, is
// reported and sets failed=true, so a broken check does not look like a quiet month.
import { appendFileSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const config = JSON.parse(readFileSync(join(here, "freshness.json"), "utf8"));

const DAY = 86_400_000;
const LOOKBACK_DAYS = 45;
const REVIEW_EVERY_DAYS = 30;
const PAGE_SIZE = 100;
const MAX_PAGES = 40;
const WHATS_NEW =
  "https://aws.amazon.com/api/dirs/items/search?item.directoryId=whats-new-v2&item.locale=en_US" +
  "&sort_by=item.additionalFields.postDateTime&sort_order=desc";

const reviewed = new Date(config.reviewedThrough);
if (Number.isNaN(reviewed.getTime())) throw new Error("reviewedThrough is not a date");

const errors = [];
const day = (date) => date.toISOString().slice(0, 10);
const plain = (text) =>
  text
    .replace(/<!\[CDATA\[|\]\]>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
const link = (title, url) =>
  `[${plain(title).replace(/[[\]<>@`\\]/g, (c) => `&#${c.charCodeAt(0)};`)}](${url})`;

async function get(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

async function attempt(name, fn) {
  try {
    return await fn();
  } catch (error) {
    errors.push(`${name}: ${error.message}`);
    return [];
  }
}

async function announcements() {
  const pattern = new RegExp(config.announcements, "i");
  const oldest = reviewed.getTime() - LOOKBACK_DAYS * DAY;
  const found = new Map();
  for (let page = 0; page < MAX_PAGES; page++) {
    const { items } = JSON.parse(
      await get(`${WHATS_NEW}&size=${PAGE_SIZE}&page=${page}`),
    );
    if (!items?.length) throw new Error(`page ${page} is empty`);
    for (const { item } of items) {
      const { headline, headlineUrl, postDateTime } = item.additionalFields;
      const posted = new Date(postDateTime);
      const created = new Date(item.dateCreated.replace(/\+0000$/, "Z"));
      if (Math.max(posted, created) > reviewed.getTime() && pattern.test(headline)) {
        const url = new URL(headlineUrl, "https://aws.amazon.com").href;
        found.set(item.id, `- ${day(posted)}: ${link(headline, url)}`);
      }
    }
    if (new Date(items.at(-1).item.additionalFields.postDateTime) < oldest) {
      return [...found.values()];
    }
  }
  throw new Error(`did not reach ${day(new Date(oldest))} in ${MAX_PAGES} pages`);
}

// Feed entries carry a date and no usable time, so the day of the review is included.
async function historyFeed({ name, url }) {
  const items = [...(await get(url)).matchAll(/<item>([\s\S]*?)<\/item>/g)];
  if (items.length === 0) throw new Error("no entries in the feed");
  return items.flatMap(([, item]) => {
    const tag = (t) => new RegExp(`<${t}>([\\s\\S]*?)</${t}>`).exec(item)?.[1] ?? "";
    const date = new Date(tag("pubDate"));
    if (Number.isNaN(date.getTime())) throw new Error("an entry has no date");
    if (day(date) < day(reviewed)) return [];
    return [`- ${day(date)}, ${name}: ${link(tag("title"), plain(tag("link")))}`];
  });
}

async function comparePage({ name, url, find, file, fileFind, ignore = [] }) {
  const names = (text, pattern) =>
    new Set([...text.matchAll(new RegExp(pattern, "g"))].map((m) => m[1]));
  const aws = names(await get(url), find);
  const site = names(readFileSync(join(root, file), "utf8"), fileFind);
  if (aws.size === 0) throw new Error("nothing on the AWS page matches");
  if (site.size === 0) throw new Error(`nothing in ${file} matches`);
  const missing = [...aws].filter((n) => !site.has(n) && !ignore.includes(n));
  const extra = [...site].filter((n) => !aws.has(n) && !ignore.includes(n));
  return [
    ...missing.map(
      (n) => `- ${name}: \`${n}\` is on [the AWS page](${url}), not in \`${file}\``,
    ),
    ...extra.map(
      (n) => `- ${name}: \`${n}\` is in \`${file}\`, not on [the AWS page](${url})`,
    ),
  ];
}

function oldData({ dir, days }) {
  return readdirSync(join(root, dir))
    .filter((f) => f.endsWith(".json"))
    .flatMap((f) => {
      const text = readFileSync(join(root, dir, f), "utf8");
      const dates = [...text.matchAll(/"verifiedDate"\s*:\s*"(\d{4}-\d{2}-\d{2})"/g)];
      const oldest = dates.map((m) => m[1]).sort()[0];
      if (!oldest || Date.now() - new Date(oldest) <= days * DAY) return [];
      return [`- \`${dir}/${f}\`: oldest \`verifiedDate\` is ${oldest}`];
    });
}

const [news, history, pages] = await Promise.all([
  attempt("What's New", announcements),
  Promise.all((config.feeds ?? []).map((f) => attempt(f.name, () => historyFeed(f)))),
  Promise.all((config.pages ?? []).map((p) => attempt(p.name, () => comparePage(p)))),
]);
const sections = [
  ["AWS announcements", news],
  ["AWS documentation history", history.flat()],
  ["Differences from AWS pages", pages.flat()],
  ["Old data", config.verified ? oldData(config.verified) : []],
];
const count = sections.reduce((n, [, lines]) => n + lines.length, 0);
const age = Math.floor((Date.now() - reviewed) / DAY);

const report = [
  `Last review: ${day(reviewed)} (${age} days ago). Items found: ${count}.`,
];
if (errors.length > 0) {
  report.push("", "## Could not check", "", ...errors.map((e) => `- ${e}`));
}
for (const [title, lines] of sections) {
  if (lines.length > 0) report.push("", `## ${title} (${lines.length})`, "", ...lines);
}
report.push("", "## Check by hand", "", ...config.checklist.map((c) => `- [ ] ${c}`));
report.push(
  "",
  "When done, set `reviewedThrough` in `scripts/freshness.json` to the time this list was made: " +
    `\`${new Date().toISOString().slice(0, 19)}Z\`.`,
);
console.log(report.join("\n"));

if (process.env.GITHUB_OUTPUT) {
  const due = count > 0 || age >= REVIEW_EVERY_DAYS;
  appendFileSync(process.env.GITHUB_OUTPUT, `due=${due}\nfailed=${errors.length > 0}\n`);
} else if (errors.length > 0) {
  process.exitCode = 1;
}
