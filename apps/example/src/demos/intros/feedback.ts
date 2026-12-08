/** When to use each feedback component, shown in the intro of its demo page. */
export const feedback: Record<string, string> = {
  alert: "Use it for a status that belongs to the page, such as a failed upload or almost full storage.",
  progress: "Use it while work runs, with a bar when you know how far along it is and a spinner when not.",
  timeline: "Use it to show where a process stands, such as the steps of a delivery.",
  gauge: "Use it for one value against a range at a glance, such as storage used or battery left.",
  skeleton: "Use it while content loads, so the layout stays put when the real content arrives.",
  badge: "Use it to flag something new on an icon or avatar, such as unread messages.",
  "empty-state": "Use it when a screen has nothing to show yet, and point to the first step, such as adding an album.",
};
