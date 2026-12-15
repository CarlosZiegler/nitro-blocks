import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { MenuProps } from "./menu";
import type { NativeMenu } from "./NativeMenu.nitro";
import { menuActions, pressMenuItem, type MenuActions } from "./primitive";

export function useMenu(props: MenuProps) {
  const current = useRef(props);
  const showing = useRef(false);
  const pressing = useRef(false);
  const trigger = useRef<NativeMenu | null>(null);
  const contextTrigger = useRef<NativeMenu | null>(null);
  const [open, setShowing] = useState(false);
  useLayoutEffect(() => {
    current.current = props;
  });
  const bindTrigger = useCallback((view: NativeMenu | null) => {
    trigger.current = view;
  }, []);
  const bindContext = useCallback((view: NativeMenu | null) => {
    contextTrigger.current = view;
  }, []);
  const setOpen = useCallback((open: boolean) => {
    if (showing.current === open) return;
    showing.current = open;
    setShowing(open);
  }, []);
  const api = useMemo<MenuActions>(
    () => ({
      open() {
        if (current.current.disabled) return "disabled";
        const anchor = trigger.current ?? contextTrigger.current;
        if (!anchor) return "unavailable";
        if (showing.current) return "accepted";
        if (!anchor.showMenu()) return "unavailable";
        setOpen(true);
        return "accepted";
      },
      close() {
        if (!trigger.current && !contextTrigger.current) return "unavailable";
        trigger.current?.hideMenu();
        contextTrigger.current?.hideMenu();
        setOpen(false);
        return "accepted";
      },
      press(id, source = "api") {
        if (pressing.current || (!trigger.current && !contextTrigger.current)) return "unavailable";
        pressing.current = true;
        try {
          const item = menuActions(current.current.groups).find((option) => option.id === id);
          const result = pressMenuItem(
            { open: showing.current, disabled: !!current.current.disabled },
            item,
            source,
          );
          if (result === "accepted") api.close(source);
          return result;
        } finally {
          pressing.current = false;
        }
      },
    }),
    [setOpen],
  );
  useLayoutEffect(() => props.api?.attach(api), [props.api, api]);

  return { api, bindTrigger, bindContext, setOpen, open };
}
