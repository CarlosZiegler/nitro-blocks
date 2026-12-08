import { useEffect, useState } from "react";
import { MonitorIcon, MoonIcon, SunIcon } from "./icons.tsx";

import { Button } from "./reui/button.tsx";

const copy = { label: "Theme" } as const;

type Theme = "system" | "light" | "dark";
const storageKey = "nitro-cloud-theme";

/**
 * Runs in <head> before the first paint, so a saved theme never flashes the other one. It only
 * reads localStorage and sets one attribute.
 */
export const themeScript = `try{var t=localStorage.getItem("${storageKey}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

const options: { value: Theme; label: string; Icon: typeof SunIcon }[] = [
  { value: "system", label: "Use the system theme", Icon: MonitorIcon },
  { value: "light", label: "Light theme", Icon: SunIcon },
  { value: "dark", label: "Dark theme", Icon: MoonIcon },
];

export function ThemeSwitch() {
  const [theme, setTheme] = useState<Theme>("system");
  useEffect(() => {
    const saved = document.documentElement.dataset.theme;
    if (saved === "light" || saved === "dark") setTheme(saved);
  }, []);
  const choose = (value: Theme) => {
    setTheme(value);
    try {
      if (value === "system") localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, value);
    } catch {
      // Private mode: the choice lasts for this page only.
    }
    if (value === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = value;
  };
  return (
    <div className="theme-switch" role="group" aria-label={copy.label}>
      {options.map(({ value, label, Icon }) => (
        <Button
          variant="ghost"
          size="icon-xs"
          key={value}
          type="button"
          aria-pressed={theme === value}
          aria-label={label}
          title={label}
          onClick={() => choose(value)}
        >
          <Icon />
        </Button>
      ))}
    </div>
  );
}
