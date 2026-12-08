// Links to public posts about NitroUI. Each entry is only the post's address, its platform and its
// date: no names, handles, avatars or quoted text. Update this file when refreshing the community page.

export const communityPlatforms = ["X"] as const;
export type CommunityPlatform = (typeof communityPlatforms)[number];

/** English link text per platform; translated through the editorial catalog. */
export const communityLinkLabel: Record<CommunityPlatform, string> = { X: "Post on X" };

export type CommunityPost = {
  url: string;
  platform: CommunityPlatform;
  /** UTC calendar date (YYYY-MM-DD). */
  date: string;
};

export const communityPosts: readonly CommunityPost[] = [
  { url: "https://x.com/i/status/2128485772663644438", platform: "X", date: "2026-12-03" },
  { url: "https://x.com/i/status/2128481666347806773", platform: "X", date: "2026-12-03" },
  { url: "https://x.com/i/status/2128477949431361867", platform: "X", date: "2026-12-03" },
  { url: "https://x.com/i/status/2128468731882012792", platform: "X", date: "2026-12-03" },
  { url: "https://x.com/i/status/2128459242210476390", platform: "X", date: "2026-12-03" },
  { url: "https://x.com/i/status/2128406095094051315", platform: "X", date: "2026-12-03" },
  { url: "https://x.com/i/status/2128357023863746893", platform: "X", date: "2026-12-03" },
  { url: "https://x.com/i/status/2128309565007806846", platform: "X", date: "2026-12-03" },
  { url: "https://x.com/i/status/2128267367461638472", platform: "X", date: "2026-12-02" },
  { url: "https://x.com/i/status/2128267349430083845", platform: "X", date: "2026-12-02" },
  { url: "https://x.com/i/status/2128226946182156493", platform: "X", date: "2026-12-02" },
  { url: "https://x.com/i/status/2128218371670049019", platform: "X", date: "2026-12-02" },
  { url: "https://x.com/i/status/2128209095786406276", platform: "X", date: "2026-12-02" },
  { url: "https://x.com/i/status/2128150082554118609", platform: "X", date: "2026-12-02" },
  { url: "https://x.com/i/status/2128142149564715222", platform: "X", date: "2026-12-02" },
  { url: "https://x.com/i/status/2128142148709032373", platform: "X", date: "2026-12-02" },
  { url: "https://x.com/i/status/2128127714947375451", platform: "X", date: "2026-12-02" },
  { url: "https://x.com/i/status/2128083012449661356", platform: "X", date: "2026-12-02" },
  { url: "https://x.com/i/status/2128059610028544132", platform: "X", date: "2026-12-02" },
  { url: "https://x.com/i/status/2128020481882435818", platform: "X", date: "2026-12-02" },
  { url: "https://x.com/i/status/2127881666987442615", platform: "X", date: "2026-12-01" },
  { url: "https://x.com/i/status/2127824208151629995", platform: "X", date: "2026-12-01" },
  { url: "https://x.com/i/status/2127824204892369272", platform: "X", date: "2026-12-01" },
  { url: "https://x.com/i/status/2127824197334323252", platform: "X", date: "2026-12-01" },
];
