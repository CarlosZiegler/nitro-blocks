/** Stable 0–99 bucket. Big-endian first four bytes of SHA-256(installId), modulo 100. */
export async function cohortBucket(installId: string): Promise<number> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(installId));
  return new DataView(digest).getUint32(0, false) % 100;
}

export function inRollout(bucket: number, rollout: number): boolean {
  return bucket >= 0 && bucket < rollout;
}
