import { useLocale } from "../lib/locale";
import { languageTag, type Language } from "../lib/languages";
import { communityLinkLabel, communityPosts } from "../../content/community/posts";

function formatDate(date: string, lang: Language) {
  return new Intl.DateTimeFormat(languageTag(lang), {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(date + "T00:00:00Z"));
}

/** Plain links to public posts: platform and date only. */
export function CommunityVoices() {
  const { lang, t } = useLocale();
  return (
    <ul className="community-links">
      {communityPosts.map((post) => (
        <li key={post.url}>
          <a href={post.url} rel="noopener noreferrer" target="_blank">
            {t(communityLinkLabel[post.platform])}
          </a>
          <time dateTime={post.date}>{formatDate(post.date, lang)}</time>
        </li>
      ))}
    </ul>
  );
}
