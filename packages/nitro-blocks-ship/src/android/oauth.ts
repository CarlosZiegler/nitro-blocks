import { createPrivateKey, sign } from "node:crypto";
import type { Context, SecretRef } from "../core/types.ts";
import { AndroidShipError, object, outsideRepo, readSecret } from "./shared.ts";

const tokenEndpoint = "https://oauth2.googleapis.com/token";
const scope = "https://www.googleapis.com/auth/androidpublisher";
const grant = "urn:ietf:params:oauth:grant-type:jwt-bearer";

interface ServiceAccount {
  email: string;
  privateKey: string;
  keyId?: string;
}

export async function playServiceAccount(ctx: Context, ref: SecretRef): Promise<ServiceAccount> {
  if ("file" in ref) await outsideRepo(ctx, ref.file, "the Play service-account JSON");
  const raw = await readSecret(ctx, ref, "Play service-account JSON");
  let value: Record<string, unknown> | undefined;
  try {
    value = object(JSON.parse(raw));
  } catch {
    // Syntax errors can include the original JSON, which contains the private key.
  }
  if (
    value?.type !== "service_account" ||
    typeof value.client_email !== "string" ||
    !value.client_email.includes("@") ||
    typeof value.private_key !== "string" ||
    !value.private_key.trim()
  ) {
    throw new AndroidShipError(
      "PLAY_SERVICE_ACCOUNT",
      "Use a Google service-account JSON key with type, client_email, and private_key.",
    );
  }
  return {
    email: value.client_email,
    privateKey: value.private_key,
    keyId: typeof value.private_key_id === "string" ? value.private_key_id : undefined,
  };
}

function encode(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

export async function playToken(ctx: Context, account?: ServiceAccount): Promise<string> {
  if (ctx.dryRun) {
    ctx.log.info(
      `POST ${tokenEndpoint} (application/x-www-form-urlencoded; grant_type=${grant}; assertion=[redacted])`,
    );
    return "[redacted]";
  }
  if (!account) {
    throw new AndroidShipError(
      "PLAY_SERVICE_ACCOUNT",
      "Configure android.play.serviceAccount before authenticating to Google.",
    );
  }
  const now = Math.floor(Date.now() / 1000);
  const claims = [
    encode({ alg: "RS256", typ: "JWT", kid: account.keyId }),
    encode({ iss: account.email, scope, aud: tokenEndpoint, iat: now, exp: now + 3600 }),
  ].join(".");
  let signature: string;
  try {
    const key = createPrivateKey(account.privateKey);
    if (key.asymmetricKeyType !== "rsa") throw new Error("Expected an RSA key");
    signature = sign("RSA-SHA256", Buffer.from(claims), key).toString("base64url");
  } catch {
    throw new AndroidShipError(
      "PLAY_PRIVATE_KEY",
      "Replace the Play service-account JSON with a valid RSA private key issued by Google Cloud.",
    );
  }
  const body = new URLSearchParams({ grant_type: grant, assertion: `${claims}.${signature}` });
  const result = await fetch(tokenEndpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  }).catch(() => undefined);
  const value = result?.ok ? object(await result.json().catch(() => undefined)) : undefined;
  if (typeof value?.access_token !== "string" || !value.access_token) {
    const status = result ? ` (HTTP ${result.status})` : "";
    throw new AndroidShipError(
      "PLAY_OAUTH",
      `Google OAuth token exchange failed${status}. Check the service-account key, system clock, and connection.`,
    );
  }
  return value.access_token;
}
