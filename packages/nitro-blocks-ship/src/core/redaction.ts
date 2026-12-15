const mask = "[REDACTED]";

export class Redactor {
  private values: string[] = [];
  private secrets = new Set<string>();

  add(...values: string[]): void {
    for (const value of values) if (value) this.secrets.add(value);
    this.values = [...new Set([...this.values, ...values.flatMap(secretForms)])].sort(
      (left, right) => right.length - left.length,
    );
  }

  /** True when the value is exactly a registered secret. */
  isSecret(value: string): boolean {
    return this.secrets.has(value);
  }

  redact(value: string): string {
    return this.consume(value, true).output;
  }

  stream(write: (text: string) => void): (text: string, final?: boolean) => void {
    let pending = "";
    return (text, final = false) => {
      const result = this.consume(pending + text, final);
      pending = result.pending;
      if (result.output) write(result.output);
    };
  }

  private consume(value: string, final: boolean): { output: string; pending: string } {
    if (this.values.length === 0) return { output: value, pending: "" };

    let end = value.length;
    if (!final) {
      // Hold any trailing prefix that could finish matching in the next chunk.
      for (const secret of this.values) {
        const limit = Math.min(value.length, secret.length - 1);
        for (let length = limit; length > value.length - end; length--) {
          if (secret.startsWith(value.slice(-length))) {
            end = value.length - length;
            break;
          }
        }
      }
    }

    let output = "";
    let offset = 0;
    while (offset < end) {
      const secret = this.values.find((entry) => value.startsWith(entry, offset));
      if (secret) {
        output += mask;
        offset += secret.length;
      } else {
        output += value[offset++];
      }
    }
    return { output, pending: value.slice(offset) };
  }
}

function secretForms(value: string): string[] {
  if (!value) return [];
  const escaped = JSON.stringify(value).slice(1, -1);
  // Tools may print PEMs or structured secrets one line at a time.
  const lines = value.split(/\r?\n/).filter((line) => line.trim().length >= 8);
  return [value, escaped, ...lines];
}
