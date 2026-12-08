import type { Platform, PlatformProvider } from "./types.ts";
import { androidProvider } from "../android/index.ts";
import { iosProvider } from "../ios/index.ts";

export type Providers = Record<Platform, PlatformProvider>;

export const providers: Providers = { ios: iosProvider, android: androidProvider };
