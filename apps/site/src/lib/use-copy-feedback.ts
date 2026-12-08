import { useCallback, useEffect, useState } from "react";

/** Copies text and reports `copied` until `holdMs` after the latest successful copy. */
export function useCopyFeedback(holdMs = 2000) {
  const [copiedAt, setCopiedAt] = useState<number | undefined>();

  useEffect(() => {
    if (copiedAt === undefined) return;
    const reset = window.setTimeout(() => setCopiedAt(undefined), holdMs);
    return () => window.clearTimeout(reset);
  }, [copiedAt, holdMs]);

  const copy = useCallback((text: string) => {
    navigator.clipboard.writeText(text).then(
      () => setCopiedAt(performance.now()),
      () => setCopiedAt(undefined),
    );
  }, []);

  return { copied: copiedAt !== undefined, copy };
}
