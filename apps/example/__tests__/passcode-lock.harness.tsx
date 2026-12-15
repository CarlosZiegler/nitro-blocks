import { useState } from "react";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { registerView } from "nitro-ui-renderer";
import { AgentProvider } from "nitro-blocks/agent";
import { PasscodeLock, type PasscodeAttemptFailure } from "nitro-blocks/passcode-lock";
import { createTestDriver, createTestRegistry } from "nitro-blocks/testing";
import { NativeFintechKey } from "../../../packages/nitro-blocks/src/native/fintech/NativeFintechKey.nitro";
import { NativePasscodeDots } from "../../../packages/nitro-blocks/src/native/fintech/NativePasscodeDots.nitro";

it("masks passcode entry, enforces lockout, and wipes the verifier buffer", async () => {
  const keys: NativeFintechKey[] = [];
  let dots: NativePasscodeDots | undefined;
  let borrowed: Readonly<Uint8Array> | undefined;
  const registry = createTestRegistry();
  registry.setForeground("wallet");
  const agent = createTestDriver(registry);
  registerView("KitFintechKey", () => {
    const key = new NativeFintechKey();
    keys.push(key);
    return key;
  });
  registerView("KitPasscodeDots", () => {
    dots = new NativePasscodeDots();
    return dots;
  });
  const screen = await render(
    <AgentProvider route="wallet" registry={registry}>
      <PasscodeLock.Root
        label="Wallet lock"
        length={4}
        maxAttempts={1}
        lockoutSeconds={2}
        verify={(digits) => {
          borrowed = digits;
          return false;
        }}
        agentId="wallet-lock"
      />
    </AgentProvider>,
  );
  try {
    const key = keys.find((key) => key.label === "7");
    expect(key?.glyph).toBe("7");
    key?.onKey?.(false, false);
    await waitFor(() => expect(dots?.content?.label).toBe("1 of 4 digits entered"));
    for (let index = 0; index < 3; index++) key?.onKey?.(false, false);
    await waitFor(() => {
      expect(key?.disabled).toBe(true);
      expect(dots?.content?.filled).toBe(0);
    });
    expect(Array.from(borrowed ?? [])).toEqual([0, 0, 0, 0]);
    const snapshot = agent.snapshot();
    expect(snapshot).toHaveLength(1);
    expect(snapshot[0]?.value).toBe("[redacted]");
    expect(snapshot[0]?.actions).toEqual([]);
    await waitFor(() => expect(key?.disabled).toBe(false), { timeout: 3500 });
  } finally {
    await screen.unmount();
    registerView("KitFintechKey", () => new NativeFintechKey());
    registerView("KitPasscodeDots", () => new NativePasscodeDots());
  }
});

it("keeps a controlled lockout after remount and reports biometric outcomes", async () => {
  const keys: NativeFintechKey[] = [];
  const biometricResults: string[] = [];
  const failures: PasscodeAttemptFailure[] = [];
  registerView("KitFintechKey", () => {
    const next = new NativeFintechKey();
    keys.push(next);
    return next;
  });
  function Lock() {
    const [state, setState] = useState<PasscodeAttemptFailure>({ attempts: 0, lockedUntil: 0 });
    return (
      <PasscodeLock.Root
        key={state.attempts}
        label="Wallet lock"
        length={4}
        maxAttempts={1}
        lockoutSeconds={2}
        verify={() => false}
        authenticateBiometrics={() => false}
        onBiometricResult={({ result }) => biometricResults.push(result)}
        failedAttempts={state.attempts}
        lockedUntil={state.lockedUntil}
        onAttemptFailed={(details) => {
          failures.push(details);
          setState(details);
        }}
      />
    );
  }
  const screen = await render(<Lock />);
  try {
    const key = keys.find((key) => key.label === "7");
    const biometric = keys.find((key) => key.label === "Use biometrics");
    expect(biometric?.label).toBe("Use biometrics");
    biometric?.onKey?.(false, false);
    await waitFor(() => expect(biometricResults).toEqual(["failed"]));
    for (let index = 0; index < 4; index++) key?.onKey?.(false, false);
    await waitFor(() =>
      expect(keys.filter((key) => key.label === "7").at(-1)?.disabled).toBe(true),
    );
    expect(failures[0]?.attempts).toBe(1);
    expect((failures[0]?.lockedUntil ?? 0) > performance.now()).toBe(true);
    expect(keys.filter((key) => key.label === "7")).toHaveLength(2);
  } finally {
    await screen.unmount();
    registerView("KitFintechKey", () => new NativeFintechKey());
  }
});
