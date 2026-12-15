import { useState } from "react";
import { useRouter } from "@tanstack/react-router";
import type { CloudToken } from "nitro-blocks-cloud-contract";
import { createAccountToken, revokeAccountToken } from "../server/fns.ts";
import { Button } from "./reui/button.tsx";
import { Checkbox } from "./reui/checkbox.tsx";
import { Input } from "./reui/input.tsx";
import { CopyButton } from "./ui.tsx";

export function AccountTokens({ tokens }: { tokens: CloudToken[] }) {
  const router = useRouter();
  const [secret, setSecret] = useState<string>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function save(change: () => Promise<void>) {
    setPending(true);
    setError(undefined);
    try {
      await change();
      await router.invalidate();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The change failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <details>
      <summary>Account automation tokens</summary>
      <p className="muted">
        An account admin token can create and manage projects across this installation.
      </p>
      {secret ? (
        <div className="secret" role="status">
          <strong>Copy this token now. It is shown once.</strong>
          <code>{secret}</code>
          <CopyButton value={secret} label="Copy account token" />
        </div>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}
      <form
        className="inline"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          setSecret(undefined);
          void save(async () => {
            const created = await createAccountToken({
              data: {
                name: String(data.get("name") ?? ""),
                scopes: data.getAll("scope").map(String),
              },
            });
            setSecret(created.token);
            form.reset();
          });
        }}
      >
        <label className="field">
          Token name
          <Input name="name" required maxLength={80} />
        </label>
        <label className="check">
          <Checkbox name="scope" value="admin" required /> Admin
        </label>
        <label className="check">
          <Checkbox name="scope" value="read" /> Delegate read
        </label>
        <label className="check">
          <Checkbox name="scope" value="builds:write" /> Delegate build reporting
        </label>
        <label className="check">
          <Checkbox name="scope" value="updates:write" /> Delegate update reporting
        </label>
        <Button type="submit" disabled={pending}>
          Create account token
        </Button>
      </form>
      {tokens.some((token) => !token.revoked_at) ? (
        <ul>
          {tokens
            .filter((token) => !token.revoked_at)
            .map((token) => (
              <li key={token.id}>
                {token.name} ({token.scopes.join(", ")}){" "}
                <Button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    if (window.confirm(`Revoke “${token.name}”?`)) {
                      setSecret(undefined);
                      void save(() => revokeAccountToken({ data: { tokenId: token.id } }));
                    }
                  }}
                >
                  Revoke
                </Button>
              </li>
            ))}
        </ul>
      ) : null}
    </details>
  );
}
