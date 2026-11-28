/* Background worker: `npm run worker`. Delivers queued notifications every 15s, runs reminder
 * scans every minute and daily maintenance (session horizon, overdue, late fees) every hour. */
import { runTick } from "../src/server/jobs/tick";
import { processNotificationQueue } from "../src/server/notify/dispatcher";

let lastTick = 0, lastMaintenance = 0, stopping = false;
async function loop() {
  while (!stopping) {
    try {
      const now = Date.now();
      if (now - lastTick > 60_000) {
        const maintenance = now - lastMaintenance > 3_600_000;
        const r = await runTick({ maintenance });
        if (maintenance) lastMaintenance = now;
        lastTick = now;
        console.log(`[worker] tick`, JSON.stringify(r));
      } else {
        const q = await processNotificationQueue(100);
        if (q.claimed) console.log(`[worker] queue`, JSON.stringify(q));
      }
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
