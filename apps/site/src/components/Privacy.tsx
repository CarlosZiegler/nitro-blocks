import type { ReactNode } from "react";
import { useLocale } from "../lib/locale";
import { privacyPolicies } from "../lib/privacy";
import { Header, Footer } from "./Navigation";

const INLINE = /\[([^\]]+)\]\(([^)]+)\)|`([^`]+)`/g;

/** Renders the catalog's inline Markdown subset: `[label](href)` links and `code` spans. */
function Inline({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    const [whole, label, href, code] = match;
    parts.push(text.slice(last, match.index));
    parts.push(
      code ? (
        <code key={match.index}>{code}</code>
      ) : (
        <a
          key={match.index}
          href={href}
          rel={href!.startsWith("http") ? "noopener noreferrer" : undefined}
        >
          {label}
        </a>
      ),
    );
    last = match.index + whole.length;
  }
  parts.push(text.slice(last));
  return <>{parts}</>;
}

export function Privacy() {
  const { lang } = useLocale();
  const policy = privacyPolicies[lang];
  return (
    <div className="marketing">
      <Header />
      <main id="main" className="landing privacy" tabIndex={-1}>
        <article className="wrap privacy-article">
          <header className="privacy-header">
            <h1>{policy.title}</h1>
            <p className="privacy-updated">{policy.updated}</p>
            <p className="privacy-summary">{policy.summary}</p>
          </header>
          {policy.sections.map((section) => (
            <section key={section.id} aria-labelledby={section.id}>
              <h2 id={section.id}>{section.title}</h2>
              {section.body.map((paragraph) => (
                <p key={paragraph}>
                  <Inline text={paragraph} />
                </p>
              ))}
              {section.items.length > 0 && (
                <ul>
                  {section.items.map((item) => (
                    <li key={item}>
                      <Inline text={item} />
                    </li>
                  ))}
                </ul>
              )}
              {section.after.map((paragraph) => (
                <p key={paragraph}>
                  <Inline text={paragraph} />
                </p>
              ))}
            </section>
          ))}
        </article>
      </main>
      <Footer />
    </div>
  );
}
