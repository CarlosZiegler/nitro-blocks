import { readFileSync } from "node:fs";
import { ingestEnvelope, parseEvents } from "nitro-blocks-cloud-contract";

const [path, platform] = process.argv.slice(2);
if (!path) throw new Error("Usage: validate-envelope.ts <envelope.json> [platform]");
const envelope = ingestEnvelope.parse(JSON.parse(readFileSync(path, "utf8")));
if (platform && envelope.app.platform !== platform) throw new Error(`Expected platform ${platform}`);
const { accepted, rejected } = parseEvents(envelope.events, Date.parse(envelope.sentAt));
if (rejected.length > 0 || accepted.length !== envelope.events.length) {
  throw new Error(`The contract rejected events ${JSON.stringify(rejected)}`);
}
console.log(`contract: envelope and ${accepted.length} events accepted`);
