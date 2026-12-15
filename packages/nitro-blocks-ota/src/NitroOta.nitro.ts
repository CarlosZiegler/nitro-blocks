import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/NitroOta";

export interface OtaUpdate {
  updateId: string;
  sequence: number;
  rollbackTo?: string;
  channel?: string;
  createdAt?: string;
  size?: number;
  /** A bounded JSON object from the verified manifest. */
  metadataJson?: string;
}

export interface OtaStatus {
  enabled: boolean;
  channel?: string;
  pendingUpdate?: OtaUpdate;
  runtimeFingerprint?: string;
  launchUpdateId?: string;
  stagedUpdateId?: string;
  healthyUpdateId?: string;
  pendingAttempt?: number;
  sequence: number;
  /** The random, stable install ID that the server hashes into a rollout cohort. */
  installId?: string;
}

export interface OtaEvent {
  type: string;
  updateId?: string;
  detail?: string;
  /** Downloaded fraction from 0 to 1, for downloadProgress events. */
  progress?: number;
}

export interface OtaConditions {
  lowPower?: boolean;
  metered?: boolean;
}

@iOS({ language: "swift", implementation: { className: "HybridNitroOta" } })
@Android({ language: "kotlin", implementation: { className: "HybridNitroOta" } })
export declare class NitroOta extends HybridObject {
  public constructor();

  /** Verifies the latest signed manifest. Resolves to undefined when no update applies. */
  check(): Promise<OtaUpdate | undefined>;
  /** Stages the latest successful check for the next process start. */
  downloadAndStage(): Promise<OtaUpdate | undefined>;
  getStatus(): OtaStatus;
  /** Unknown platform conditions are omitted. */
  getConditions(): OtaConditions;
  /** Acknowledges bootstrap for the update running in this process. */
  markReady(updateId: string): boolean;
  /**
   * Starts the pending update or rollback now by reloading the JavaScript runtime in this process.
   * The new bundle is selected and confirmed exactly as on a cold start. Returns false when nothing
   * is pending, a download is writing, or the host cannot reload. On true, this runtime is replaced
   * shortly after the call returns.
   */
  applyNow(): boolean;
  addListener(listener: (event: OtaEvent) => void): number;
  removeListener(subscription: number): void;
}
