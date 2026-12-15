import { styleText } from "node:util";
import type { Redactor } from "./redaction.ts";
import type { Logger } from "./types.ts";

const styles = {
  step: "cyan",
  info: "white",
  warn: "yellow",
  success: "green",
  error: "red",
} as const;

export interface Output {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  color: boolean;
}

export const terminalOutput: Output = {
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
  color: Boolean(process.stderr.isTTY && !("NO_COLOR" in process.env)),
};

export function createLogger(output: Output, redactor: Redactor, json = false): Logger {
  function write(level: keyof Logger, text: string): void {
    const message = redactor.redact(text);
    if (json) {
      output.stderr(`${JSON.stringify({ level, message })}\n`);
    } else {
      const label = output.color
        ? styleText(styles[level], level, { validateStream: false })
        : level;
      output.stderr(`${label}  ${message}\n`);
    }
  }

  return {
    step: (message) => write("step", message),
    info: (message) => write("info", message),
    warn: (message) => write("warn", message),
    success: (message) => write("success", message),
    error: (message) => write("error", message),
  };
}
