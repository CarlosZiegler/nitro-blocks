import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AlertIcon, CheckIcon, CrossIcon } from "./icons.tsx";

import { Button } from "./reui/button.tsx";

const copy = { notifications: "Notifications", dismiss: "Dismiss notification" } as const;

export type ToastTone = "ok" | "bad" | "neutral";

interface Toast {
  id: number;
  tone: ToastTone;
  message: string;
  leaving?: boolean;
}

const ToastContext = createContext<((message: string, tone?: ToastTone) => void) | null>(null);

/**
 * Short confirmations and errors after an action. Polite announcements for results, assertive for
 * failures; each toast stays 5 seconds (errors 8) and can be dismissed.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((current) =>
      current.map((toast) => (toast.id === id ? { ...toast, leaving: true } : toast)),
    );
    setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 170);
  }, []);

  const show = useCallback(
    (message: string, tone: ToastTone = "ok") => {
      const id = next.current++;
      setToasts((current) => [...current.slice(-3), { id, tone, message }]);
      setTimeout(() => dismiss(id), tone === "bad" ? 8000 : 5000);
    },
    [dismiss],
  );

  const value = useMemo(() => show, [show]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toasts" role="region" aria-label={copy.notifications}>
        <div aria-live="polite" className="visually-hidden">
          {toasts
            .filter((toast) => toast.tone !== "bad")
            .map((toast) => (
              <p key={toast.id}>{toast.message}</p>
            ))}
        </div>
        <div aria-live="assertive" className="visually-hidden">
          {toasts
            .filter((toast) => toast.tone === "bad")
            .map((toast) => (
              <p key={toast.id}>{toast.message}</p>
            ))}
        </div>
        {toasts.map((toast) => (
          <div className="toast" data-tone={toast.tone} data-leaving={toast.leaving} key={toast.id}>
            {toast.tone === "bad" ? <AlertIcon /> : <CheckIcon />}
            <p>{toast.message}</p>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="copy"
              aria-label={copy.dismiss}
              onClick={() => dismiss(toast.id)}
            >
              <CrossIcon />
            </Button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const show = useContext(ToastContext);
  if (!show) throw new Error("useToast needs a ToastProvider.");
  return show;
}
