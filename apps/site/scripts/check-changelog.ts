import { readChangelog } from "./changelog";

try {
  console.log(
    `Validated ${readChangelog().length} changelog entries and their literal nitro-ship commands.`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
