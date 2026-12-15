import { ShipError } from "./errors.ts";
import type { Runner } from "./types.ts";

interface KeychainRef {
  service: string;
  account: string;
}

const envelope = "nitro-ship:v1:";

export async function readKeychain(
  runner: Runner,
  { service, account }: KeychainRef,
): Promise<string> {
  const result = await runner.run(
    "security",
    ["find-generic-password", "-s", service, "-a", account, "-w"],
    { quiet: true },
  );
  if (result.code !== 0) {
    throw new ShipError(
      "SECRET",
      `Cannot read Keychain item ${service} / ${account}. Check the item and unlock the login Keychain.`,
    );
  }
  const value = result.stdout.replace(/\n$/, "");
  return value.startsWith(envelope)
    ? Buffer.from(value.slice(envelope.length), "base64").toString("utf8")
    : value;
}

function quote(value: string): string {
  if (/[\r\n\0]/.test(value)) {
    throw new ShipError("SECRET", "Keychain service and account must be single-line names.");
  }
  return `"${value.replace(/["\\]/g, "\\$&")}"`;
}

export async function writeKeychain(
  runner: Runner,
  ref: KeychainRef,
  value: string,
): Promise<void> {
  // security -w prints non-printable item data as unmarked hex.
  const stored =
    /^[ -~]+$/.test(value) && !value.startsWith(envelope)
      ? value
      : envelope + Buffer.from(value, "utf8").toString("base64");
  const input = `add-generic-password -U -s ${quote(ref.service)} -a ${quote(ref.account)} -w ${quote(stored)}\n`;
  if (Buffer.byteLength(input) > 4095) {
    throw new ShipError(
      "SECRET",
      "Keychain input exceeds security's 4096-byte command buffer. Use a file or 1Password reference.",
    );
  }

  const result = await runner.run("security", ["-i", "-q"], {
    input,
    quiet: true,
    redact: [value, stored],
  });
  // Interactive security may exit successfully after an unsuccessful command.
  if (result.code !== 0 || (await readKeychain(runner, ref)) !== value) {
    throw new ShipError(
      "SECRET",
      `Cannot verify Keychain item ${ref.service} / ${ref.account}. Check the default Keychain and its access permissions.`,
    );
  }
}
