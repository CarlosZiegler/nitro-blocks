import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

const NowContext = createContext<number | null>(null);

/**
 * Provides "now" for relative times. It starts at the server's clock (from the loader) so the
 * server render and hydration print the same words, then follows the browser clock each minute.
 */
export function NowProvider({ serverNow, children }: { serverNow: number; children: ReactNode }) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return <NowContext.Provider value={now}>{children}</NowContext.Provider>;
}

/** The current time for relative labels, or `null` outside a provider (absolute times only). */
export function useNow(): number | null {
  return useContext(NowContext);
}
