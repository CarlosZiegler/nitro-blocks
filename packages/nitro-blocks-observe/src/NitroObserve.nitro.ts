import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/NitroObserve";

export interface ObserveQueueStats {
  /** Events waiting for upload. */
  events: number;
  /** Size of the queue file in bytes. */
  bytes: number;
}

@iOS({ language: "swift", implementation: { className: "HybridNitroObserve" } })
@Android({ language: "kotlin", implementation: { className: "HybridNitroObserve" } })
export declare class NitroObserve extends HybridObject {
  public constructor();

  /** Grants or withdraws consent. Withdrawing stops collection and deletes the queue. */
  setConsent(granted: boolean): void;
  /** "granted", "denied" or "unset". */
  getConsent(): string;
  /** The random id of this process, or undefined when the module is not configured. */
  getSessionId(): string | undefined;
  /** True when the app ships a valid `nitro-observe.json`. */
  isEnabled(): boolean;
  /** Uploads queued events. Resolves to true when the queue is empty afterwards. */
  flush(): Promise<boolean>;
  getQueueStats(): ObserveQueueStats;
  /**
   * Records a JavaScript error as a `crash` event of kind `js_fatal` or `js_error`. The message is
   * scrubbed on the device; the stack is reduced to Hermes frames with file base names. A fatal
   * error is written to disk before this returns. Use `captureError` or `installErrorHandler`.
   */
  recordJsError(name: string, message: string, stack: string, fatal: boolean): void;
}
