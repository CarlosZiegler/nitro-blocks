import { packageName } from "../../../../packages/registry/distribution.json";
export const sample = `import { useState } from "react";
import {
  Switch, switchPrimitive,
} from "${packageName}/switch";

export function Notifications() {
  const [api] = useState(switchPrimitive.createApi);

  return (
    <Switch.Root
      api={api}
      label="Notifications"
      defaultValue
    >
      <Switch.Label />
      <Switch.Control />
    </Switch.Root>
  );
}`;

export const install = `bun add ${packageName} nitro-ui-glass@0.6.1 nitro-links@0.6.1
bun run nitro-ui prepare`;

export const shipSamples = {
  ios: `pnpm exec nitro-ship init
pnpm exec nitro-ship credentials --platform ios
pnpm exec nitro-ship doctor --platform ios
pnpm exec nitro-ship release --platform ios --profile production

# prepare  runtime fingerprint f13974819956
# version  2.5.0 (479) synced from App Store Connect
# archive  Xcode Release build (43.7 MB .ipa)
# submit   uploaded via asc -> TestFlight ready`,
  android: `pnpm exec nitro-ship credentials --platform android
pnpm exec nitro-ship build --platform android --profile production
pnpm exec nitro-ship submit --platform android \\
  --track production --rollout 10

# keystore upload key resolved from macOS Keychain
# gradle   signed .aab + universal .apk (29.8 MB)
# play     staged 10% rollout on production track`,
  ota: `pnpm exec nitro-ship update \\
  --platform all --channel production --rollout 25

# compile  Hermes bytecode 96 (2.1 MB .hbc)
# verify   matches recorded runtime f13974819956
# sign     Ed25519 manifest from local Keychain seed
# publish  sequence #4 offered to 25% of installs`,
} as const;
