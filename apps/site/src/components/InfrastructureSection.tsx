import { kitRepositoryUrl } from "../lib/site";
import { useLocale } from "../lib/locale";
import { CloudScreenshot } from "./CloudScreenshot";

const guides = [
  { id: "ota", screen: "adoption", slug: "self-host-ota", skill: "nitro-ota-self-host" },
  { id: "cloud", screen: "overview", slug: "self-host-nitro-cloud", skill: "nitro-cloud-self-host" },
  { id: "ship", screen: "builds", slug: "publish-your-app", skill: "nitro-ship" },
] as const;

export function InfrastructureSection() {
  const { landing: { infrastructure }, url } = useLocale();

  return (
    <section className="infrastructure-section band" aria-labelledby="infrastructure-title">
      <div className="wrap">
        <h2 id="infrastructure-title">{infrastructure.title}</h2>
        <div className="infrastructure-guides">
          {guides.map(({ id, screen, slug, skill }) => {
            const guide = infrastructure[id];
            const href = url(`/docs/${slug}/`);
            return (
              <article key={id} className="infrastructure-guide">
                <h3><a href={href}>{guide.title}</a></h3>
                <p>{guide.description}</p>
                <CloudScreenshot screen={screen} />
                <details>
                  <summary>{infrastructure.agent}</summary>
                  <pre><code>{`git clone ${kitRepositoryUrl}.git\nnpx skills add ./nitro-blocks --skill ${skill}`}</code></pre>
                  <blockquote>{guide.prompt}</blockquote>
                  <a className="text-link" href={href}>{infrastructure.guide}</a>
                </details>
                {id === "cloud" && (
                  <details>
                    <summary>{infrastructure.moreScreens}</summary>
                    <CloudScreenshot screen="health" />
                    <CloudScreenshot screen="crashes" />
                  </details>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
