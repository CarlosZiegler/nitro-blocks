import { chatMetrics } from "./primitive";

type Schedule = (run: () => void, delay: number) => () => void;

const scheduleTimeout: Schedule = (run, delay) => {
  const timer = setTimeout(run, delay);
  return () => clearTimeout(timer);
};

/** A dot owns one scheduled phase and at most one running native animation. */
export function startTypingDot(
  index: number,
  animate: (raised: boolean, durationMs: number) => (() => void) | undefined,
  schedule = scheduleTimeout,
) {
  let cancelTimer: (() => void) | undefined;
  let stopAnimation: (() => void) | undefined;

  function after(delay: number, run: () => void) {
    cancelTimer = schedule(() => {
      cancelTimer = undefined;
      run();
    }, delay);
  }

  function rise() {
    stopAnimation = animate(true, 240);
    after(260, fall);
  }

  function fall() {
    const duration = 280;
    stopAnimation = animate(false, duration);
    after(duration, () => {
      stopAnimation = undefined;
      after(chatMetrics.typingCycle - 260 - duration, rise);
    });
  }

  after(index * 160, rise);
  return () => {
    cancelTimer?.();
    stopAnimation?.();
  };
}
