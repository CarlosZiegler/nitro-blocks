export type ShipErrorCode =
  | "USAGE"
  | "CONFIG"
  | "PROJECT"
  | "COMMAND"
  | "SECRET"
  | "ARTIFACT"
  | "PROVIDER"
  | "OTA"
  | "PLAY_TRACK"
  | "PLAY_ROLLOUT";

export class ShipError extends Error {
  readonly code: ShipErrorCode;

  constructor(code: ShipErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ShipError";
    this.code = code;
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function hasErrorCode(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}
