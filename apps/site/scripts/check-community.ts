/**
 * Community links. The page lists plain links to public posts, so each entry may carry only its
 * URL, platform and date: no names, handles, avatars or quoted text.
 */
import { communityPlatforms, communityPosts } from "../content/community/posts";

const allowed = new Set(["url", "platform", "date"]);
const errors: string[] = [];
const seen = new Set<string>();

for (const post of communityPosts) {
  const extra = Object.keys(post).filter((key) => !allowed.has(key));
  if (extra.length) errors.push(`${post.url}: unexpected fields ${extra.join(", ")}`);
  if (!communityPlatforms.includes(post.platform)) errors.push(`${post.url}: unknown platform ${post.platform}`);
  if (post.platform === "X" && !/^https:\/\/x\.com\/i\/status\/\d+$/.test(post.url))
    errors.push(`${post.url}: X links use https://x.com/i/status/<id>, without a handle`);
  const day = new Date(post.date + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(post.date) || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== post.date)
    errors.push(`${post.url}: invalid date ${post.date}`);
  if (seen.has(post.url)) errors.push(`${post.url}: listed twice`);
  seen.add(post.url);
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`${communityPosts.length} community links carry only a URL, platform and date.`);
}
