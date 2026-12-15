import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Text, View, type SharedViewProps } from "nitro-ui-renderer";
import { AgentScope, REDACTED, useAgentControl } from "../../agent";
import { useStableCallback, type Controller } from "../../core";
import { impact, notify } from "../../native/actions/haptics";
import { announce } from "../../native/semantics";
import { PasscodeDotsHost } from "../../native/fintech/hosts";
import { fintechLanguage } from "../../native/fintech/locale";
import { usePartStyles, type PartStyles } from "../../parts";
import { motionDuration, textStyle, useTheme } from "../../theme";
import { Keypad, type KeypadKey } from "../keypad";
import { passcodeLabels, type PasscodeLabels } from "./labels";
import {
  createPasscodeEntry,
  passcodeLength,
  remainingLockSeconds,
  type passcodeLockPrimitive,
  type PasscodeActions,
  type PasscodePhase,
  type PasscodeState,
} from "./primitive";

export type PasscodeLockPart = (typeof passcodeLockPrimitive.parts)[number];
export type PasscodeLockStyles = PartStyles<PasscodeLockPart, "default", "md", PasscodeState>;
/** A trusted application verifier receives a borrowed buffer. The buffer is zeroed on completion or cancellation. */
export type VerifyPasscode = (
  digits: Readonly<Uint8Array>,
  signal: AbortSignal,
) => boolean | Promise<boolean>;
type PasscodeMode =
  | {
      mode?: "enter";
      verify: VerifyPasscode;
      save?: never;
      authenticateBiometrics?(signal: AbortSignal): boolean | Promise<boolean>;
    }
  | { mode: "create"; save: VerifyPasscode; verify?: never; authenticateBiometrics?: never };

export interface PasscodeAttemptFailure {
  attempts: number;
  /** Deadline in milliseconds on the current runtime's `performance.now()` clock, or 0. */
  lockedUntil: number;
}

export interface PasscodeBiometricResult {
  source: "user";
  reason: "biometric";
  result: "success" | "failed" | "unavailable";
}

export type PasscodeLockProps = Pick<SharedViewProps, "layout"> &
  PasscodeMode & {
    /** Localized control name. */
    label: string;
    locale?: string;
    labels?: Partial<PasscodeLabels>;
    length?: number;
    maxAttempts?: number;
    lockoutSeconds?: number;
    /** Controlled failed attempt count for the current lockout cycle. */
    failedAttempts?: number;
    /** Controlled deadline on the current runtime's `performance.now()` clock, or 0. */
    lockedUntil?: number;
    /** Reports a rejected passcode or confirmation mismatch without revealing digits. */
    onAttemptFailed?(details: PasscodeAttemptFailure): void;
    /** Reports the result of a completed biometric request. */
    onBiometricResult?(details: PasscodeBiometricResult): void;
    /** Restart entry progress while keeping the current retry state. */
    challengeId?: string;
    disabled?: boolean;
    onComplete?(details: { source: "user"; reason: "passcode" | "biometric" | "created" }): void;
    api?: Controller<PasscodeActions>;
    agentId?: string;
    styles?: PasscodeLockStyles;
  };

const defaults: PasscodeLockStyles = {
  root: ({ tokens }) => ({ layout: { gap: tokens.spacing.sm } }),
  title: ({ tokens }) => ({
    text: { ...textStyle(tokens, "title3", tokens.colors.foreground), textAlign: "center" },
  }),
  status: ({ tokens, state }) => ({
    layout: { minHeight: 24 },
    text: {
      ...textStyle(tokens, "footnote", state.invalid ? tokens.colors.danger : tokens.colors.muted),
      textAlign: "center",
    },
  }),
};

type ChallengeProps = PasscodeLockProps & {
  digits: number;
  deadline: number;
  readAttempts(): PasscodeAttemptFailure;
  writeAttempts(next: PasscodeAttemptFailure): void;
};

function Challenge(props: ChallengeProps) {
  const theme = useTheme();
  const { tokens } = theme;
  const locale = props.locale ?? "en";
  const labels = { ...passcodeLabels[fintechLanguage(locale)], ...props.labels };
  const initial = props.mode === "create" ? "create" : "enter";
  const [entry] = useState(() => createPasscodeEntry(props.digits));
  const [entryPhase, setPhase] = useState<PasscodePhase>(initial);
  const [filled, setFilled] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<
    "failed" | "mismatch" | "unavailable" | "biometricFailed"
  >();
  const [errorRevision, setErrorRevision] = useState(0);
  const [, refreshClock] = useState(0);
  const seconds = remainingLockSeconds(props.deadline, performance.now());
  const phase = seconds > 0 ? "locked" : entryPhase;
  const phaseRef = useRef<PasscodePhase>(initial);
  const operation = useRef<{ abort: AbortController; secret?: Uint8Array } | null>(null);
  const transition = (next: PasscodePhase) => {
    phaseRef.current = next;
    setPhase(next);
  };

  const clear = useStableCallback(() => {
    entry.clear();
    setFilled(0);
    setFailure(undefined);
    return "accepted" as const;
  });
  const deactivate = useStableCallback(() => {
    operation.current?.secret?.fill(0);
    operation.current?.abort.abort();
    operation.current = null;
    entry.reset();
    setBusy(false);
    clear();
    if (phaseRef.current === "confirm") transition(initial);
  });
  useLayoutEffect(
    () => () => {
      operation.current?.secret?.fill(0);
      operation.current?.abort.abort();
      operation.current = null;
      entry.reset();
    },
    [entry],
  );
  useLayoutEffect(() => {
    if (props.disabled || phase === "locked") deactivate();
  }, [deactivate, phase, props.disabled]);
  const actions = useMemo<PasscodeActions>(
    () => ({
      clear: () => (operation.current ? "disabled" : clear()),
    }),
    [clear],
  );
  useLayoutEffect(() => props.api?.attach(actions), [props.api, actions]);
  useAgentControl(props.agentId, {
    component: "PasscodeLock",
    role: "textbox",
    name: props.label,
    value: REDACTED,
    state: { busy, disabled: props.disabled || phase === "locked" },
    secret: true,
    actions: {},
  });

  useEffect(() => {
    if (phase !== "locked") return;
    const timer = setInterval(() => refreshClock((tick) => tick + 1), 250);
    return () => clearInterval(timer);
  }, [phase]);

  const reject = (reason: "failed" | "mismatch" | "unavailable", touch: boolean) => {
    entry.reset();
    setFilled(0);
    setFailure(reason);
    setErrorRevision((revision) => revision + 1);
    if (touch) notify("error");
    transition(initial);
    if (reason === "unavailable") {
      announce(labels.unavailable);
      return;
    }
    const previous = props.readAttempts();
    const now = performance.now();
    const attempts =
      (previous.lockedUntil > 0 && previous.lockedUntil <= now ? 0 : previous.attempts) + 1;
    const limit =
      props.maxAttempts !== undefined && Number.isFinite(props.maxAttempts)
        ? Math.max(1, Math.floor(props.maxAttempts))
        : 5;
    const duration =
      props.lockoutSeconds !== undefined && Number.isFinite(props.lockoutSeconds)
        ? Math.max(1, Math.min(86400, props.lockoutSeconds))
        : 30;
    const lockedUntil = attempts >= limit ? now + duration * 1000 : 0;
    const next = { attempts, lockedUntil };
    props.writeAttempts(next);
    props.onAttemptFailed?.(next);
    announce(lockedUntil > 0 ? labels.lockout(Math.ceil(duration)) : labels[reason]);
  };

  const run = useStableCallback(
    async (reason: "passcode" | "created" | "biometric", touch: boolean) => {
      const abort = new AbortController();
      const secret = reason === "biometric" ? undefined : entry.take();
      entry.reset();
      const active = { abort, secret };
      operation.current = active;
      setBusy(true);
      let result: boolean | undefined;
      try {
        if (reason === "biometric") result = await props.authenticateBiometrics?.(abort.signal);
        else if (secret)
          result = await (props.mode === "create" ? props.save : props.verify)(
            secret,
            abort.signal,
          );
      } catch {
        result = undefined;
      } finally {
        secret?.fill(0);
      }
      if (operation.current !== active) return;
      operation.current = null;
      setBusy(false);
      setFilled(0);
      if (reason === "biometric") {
        const outcome = result === true ? "success" : result === false ? "failed" : "unavailable";
        props.onBiometricResult?.({ source: "user", reason, result: outcome });
        if (outcome !== "success") {
          const message = outcome === "failed" ? "biometricFailed" : "unavailable";
          setFailure(message);
          announce(labels[message]);
        }
      }
      if (result === true) {
        props.writeAttempts({ attempts: 0, lockedUntil: 0 });
        transition("complete");
        props.onComplete?.({ source: "user", reason });
      } else if (reason !== "biometric") {
        reject(result === undefined ? "unavailable" : "failed", touch);
      }
    },
  );

  const acceptKey = useStableCallback((key: KeypadKey, touch: boolean) => {
    if (
      props.disabled ||
      operation.current ||
      props.readAttempts().lockedUntil > performance.now() ||
      phaseRef.current === "complete"
    )
      return;
    if (failure) setFailure(undefined);
    if (key === "biometric" && props.authenticateBiometrics) {
      clear();
      void run("biometric", touch);
    } else if (key === "backspace" && entry.delete()) {
      if (touch) impact("light");
      setFilled(entry.filled);
    } else if (typeof key === "number" && entry.digit(key)) {
      if (touch) impact("light");
      setFilled(entry.filled);
      if (entry.filled !== props.digits) return;
      if (phaseRef.current === "create") {
        entry.stage();
        setFilled(0);
        transition("confirm");
        announce(labels.confirm);
      } else if (phaseRef.current === "confirm" && !entry.matches()) {
        reject("mismatch", touch);
      } else {
        void run(phaseRef.current === "confirm" ? "created" : "passcode", touch);
      }
    }
  });

  const invalid = failure !== undefined;
  const state = useMemo(() => ({ phase, filled, busy, invalid }), [phase, filled, busy, invalid]);
  const { style } = usePartStyles(tokens, "default", "md", state, defaults, props.styles);
  const root = style("root");
  const status = style("status");
  const dots = style("dots");
  const text =
    phase === "locked"
      ? labels.lockout(seconds)
      : busy
        ? labels.busy
        : failure
          ? labels[failure]
          : "";
  const title =
    phase === "locked"
      ? labels[initial]
      : phase === "complete" && props.mode === "create"
        ? labels.created
        : labels[phase];
  return (
    <View layout={{ ...root.layout, ...props.layout }} style={root.style}>
      <Text {...style("title").text}>{title}</Text>
      <PasscodeDotsHost
        privacy
        coverColor={tokens.colors.background}
        onDeactivate={deactivate}
        reducedMotion={theme.reducedMotion}
        duration={motionDuration(theme, "valueChange")}
        layout={dots.layout}
        style={dots.style}
        content={{
          length: props.digits,
          filled,
          errorRevision,
          label: labels.progress(filled, props.digits),
          activeColor: dots.text?.color ?? tokens.colors.accent,
          inactiveColor: tokens.colors.defaultForeground,
          errorColor: tokens.colors.danger,
          invalid,
        }}
      />
      <Text layout={status.layout} {...status.text}>
        {text}
      </Text>
      <AgentScope id="passcode-keys" discoverable={false}>
        <Keypad.Root
          label={labels.keypad}
          locale={locale}
          biometric={!!props.authenticateBiometrics}
          disabled={props.disabled || busy || phase === "locked" || phase === "complete"}
          haptics={false}
          layout={style("keypad").layout}
          onKeyPress={(key, details) => {
            if (details.source === "user") acceptKey(key, details.fromTouch);
          }}
        />
      </AgentScope>
    </View>
  );
}

function Root(props: PasscodeLockProps) {
  const digits = passcodeLength(props.length);
  const [local, setLocal] = useState<PasscodeAttemptFailure>({ attempts: 0, lockedUntil: 0 });
  const count = props.failedAttempts ?? local.attempts;
  const deadline = props.lockedUntil ?? local.lockedUntil;
  const attempts = Number.isSafeInteger(count) ? Math.max(0, count) : 0;
  const lockedUntil = Number.isFinite(deadline) ? Math.max(0, deadline) : 0;
  const current = useRef({ attempts, lockedUntil });
  useLayoutEffect(() => {
    current.current = { attempts, lockedUntil };
  }, [attempts, lockedUntil, local]);
  const readAttempts = useStableCallback(() => current.current);
  const writeAttempts = useStableCallback((next: PasscodeAttemptFailure) => {
    current.current = next;
    setLocal((previous) => ({
      attempts: props.failedAttempts === undefined ? next.attempts : previous.attempts,
      lockedUntil: props.lockedUntil === undefined ? next.lockedUntil : previous.lockedUntil,
    }));
  });
  return (
    <Challenge
      key={JSON.stringify([props.mode, digits, props.challengeId])}
      {...props}
      digits={digits}
      deadline={lockedUntil}
      readAttempts={readAttempts}
      writeAttempts={writeAttempts}
    />
  );
}

export const PasscodeLock = { Root };
