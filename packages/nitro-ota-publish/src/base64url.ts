const alphabet = /^[A-Za-z0-9_-]+$/;

export function bytesToBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

export function base64UrlToBytes(value: string): Uint8Array {
  if (!alphabet.test(value)) throw new Error("Expected unpadded base64url.");
  return new Uint8Array(Buffer.from(value, "base64url"));
}
