#!/usr/bin/env node
// Lists what AWS changed since the last review of this site, as a Markdown report on
// stdout. Each section of the site has its own file in freshness/: what to watch, the
// date of that review, and the directory its paths are relative to.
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
const SECTIONS = ["notes", "credentials", "s3", "connectivity", "bill"];
const ALL = SECTIONS.map((name) => ({
  name,
  root: join(here, "..", name === "notes" ? "." : `guides/${name}`),
  file: `scripts/freshness/${name}.json`,
  ...JSON.parse(readFileSync(join(here, "freshness", `${name}.json`), "utf8")),
}));

const DAY = 86_400_000;
const LOOKBACK_DAYS = 45;
const REVIEW_EVERY_DAYS = 30;
const PAGE_SIZE = 100;
const MAX_PAGES = 40;
const WHATS_NEW =
  "https://aws.amazon.com/api/dirs/items/search?item.directoryId=whats-new-v2&item.locale=en_US" +
  "&sort_by=item.additionalFields.postDateTime&sort_order=desc";

for (const section of ALL) {
  section.reviewed = new Date(section.reviewedThrough);
  if (Number.isNaN(section.reviewed.getTime())) {
    throw new Error(`${section.file}: reviewedThrough is not a date`);
  }
}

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

async function attempt(errors, name, fn) {
  try {
    return await fn();
  } catch (error) {
    errors.push(`${name}: ${error.message}`);
    return [];
  }
}

// Every What's New entry since the oldest review, read once and shared by all sections.
async function whatsNew() {
  const oldest = Math.min(...ALL.map((c) => c.reviewed.getTime())) - LOOKBACK_DAYS * DAY;
  const all = new Map();
  for (let page = 0; page < MAX_PAGES; page++) {
    const { items } = JSON.parse(
      await get(`${WHATS_NEW}&size=${PAGE_SIZE}&page=${page}`),
    );
    if (!items?.length) throw new Error(`page ${page} is empty`);
    for (const { item } of items) {
      const { headline, headlineUrl, postDateTime } = item.additionalFields;
      const posted = new Date(postDateTime);
      const created = new Date(item.dateCreated.replace(/\+0000$/, "Z"));
      const url = new URL(headlineUrl, "https://aws.amazon.com").href;
      all.set(item.id, { headline, url, posted, seen: Math.max(posted, created) });
    }
    if (new Date(items.at(-1).item.additionalFields.postDateTime) < oldest) {
      return [...all.values()];
    }
  }
  throw new Error(`did not reach ${day(new Date(oldest))} in ${MAX_PAGES} pages`);
}

const news = whatsNew();
news.catch(() => {}); // each section reports the failure itself

async function announcements({ announcements: watched, reviewed }) {
  const pattern = new RegExp(watched, "i");
  return (await news)
    .filter(({ headline, seen }) => seen > reviewed.getTime() && pattern.test(headline))
    .map(({ headline, url, posted }) => `- ${day(posted)}: ${link(headline, url)}`);
}

// Feed entries carry a date and no usable time, so the day of the review is included.
async function historyFeed({ name, url }, reviewed) {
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

async function comparePage({ name, url, find, file, fileFind, ignore = [] }, root) {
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

function oldData({ dir, days }, root) {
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

async function review(section) {
  const { name, root, file, reviewed, feeds = [], pages = [], verified, checklist } = section;
  const errors = [];
  const [recent, history, compared] = await Promise.all([
    attempt(errors, "What's New", () => announcements(section)),
    Promise.all(feeds.map((f) => attempt(errors, f.name, () => historyFeed(f, reviewed)))),
    Promise.all(pages.map((p) => attempt(errors, p.name, () => comparePage(p, root)))),
  ]);
  const parts = [
    ["AWS announcements", recent],
    ["AWS documentation history", history.flat()],
    ["Differences from AWS pages", compared.flat()],
    ["Old data", verified ? oldData(verified, root) : []],
  ];
  const count = parts.reduce((n, [, lines]) => n + lines.length, 0);
  const age = Math.floor((Date.now() - reviewed) / DAY);

  const report = [
    `# ${name}`,
    "",
    `Last review: ${day(reviewed)} (${age} days ago). Items found: ${count}.`,
  ];
  if (errors.length > 0) {
    report.push("", "## Could not check", "", ...errors.map((e) => `- ${e}`));
  }
  for (const [title, lines] of parts) {
    if (lines.length > 0) report.push("", `## ${title} (${lines.length})`, "", ...lines);
  }
  report.push("", "## Check by hand", "", ...checklist.map((c) => `- [ ] ${c}`));
  report.push("", `When done, move \`reviewedThrough\` in \`${file}\`.`);
  return {
    text: report.join("\n"),
    due: count > 0 || age >= REVIEW_EVERY_DAYS,
    failed: errors.length > 0,
  };
}

const results = await Promise.all(ALL.map(review));
console.log(
  `This list was made at \`${new Date().toISOString().slice(0, 19)}Z\`; that is the new ` +
    "`reviewedThrough` for each section you finish.\n",
);
console.log(results.map((x) => x.text).join("\n\n"));

const failed = results.some((x) => x.failed);
if (process.env.GITHUB_OUTPUT) {
  const due = results.some((x) => x.due);
  appendFileSync(process.env.GITHUB_OUTPUT, `due=${due}\nfailed=${failed}\n`);
} else if (failed) {
  process.exitCode = 1;
}
