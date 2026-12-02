/* Background worker: `npm run worker`. Delivers queued notifications every 15 seconds. */
import { runTick } from "../src/server/jobs/tick";

let stopping = false;
async function loop() {
  while (!stopping) {
    try {
      const r = await runTick();
      if ((r as { queue?: { claimed?: number } }).queue?.claimed) console.log(`[worker] tick`, JSON.stringify(r));
    } catch (e) {
      console.error("[worker] error", e);
    }
    await new Promise((r) => setTimeout(r, 15_000));
  }
}
process.on("SIGINT", () => { stopping = true; process.exit(0); });
process.on("SIGTERM", () => { stopping = true; process.exit(0); });
console.log("[worker] started");
loop();
