export const marketingVersionPattern = /^\d+(?:\.\d+){0,2}$/;

export interface NativeVersion {
  version: string;
  buildNumber: string;
}

export interface VersionUpdate {
  version?: string;
  buildNumber?: string;
}
