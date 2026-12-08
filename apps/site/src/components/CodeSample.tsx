import landingCode from "../../.generated/landing-code.json";
import { useLocale } from "../lib/locale";
import { useCopyFeedback } from "../lib/use-copy-feedback";
export function CodeSample({
  code,
  label,
  lang = "tsx",
  lines,
  html,
}: {
  code: string;
  label?: string;
  lang?: string;
  lines?: string;
  html?: string;
}) {
  const { t } = useLocale();
  const { copied, copy } = useCopyFeedback();
  const highlighted = html ?? (landingCode as Record<string, string>)[code];
  return (
    <div className="code-frame">
      <pre className="syntax-code" data-language={lang} data-demo-lines={lines} aria-label={label}>
        <code dangerouslySetInnerHTML={highlighted ? { __html: highlighted } : undefined}>
          {highlighted ? undefined : code}
        </code>
      </pre>
      <button className="copy-button" onClick={() => copy(code)} aria-live="polite">
        {t(copied ? "Copied" : "Copy")}
      </button>
    </div>
  );
}
