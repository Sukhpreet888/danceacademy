/* UI smoke test: signs in as each role and loads every page, failing on errors.
 * Usage: node scripts/ui-smoke.cjs [baseUrl]   (Playwright must be resolvable) */
const { chromium } = require("playwright");
const BASE = process.argv[2] || "http://localhost:3000";
const SHOTS = process.env.SHOTS;
const roles = {
  "Super Admin": ["admin@batchwise.app", "Admin@123", ["/admin", "/admin/organisations", "/admin/plans", "/admin/demos", "/admin/payments", "/admin/calendar", "/admin/templates", "/admin/announcements", "/admin/audit", "/admin/settings"]],
  "Org Admin": ["owner@brightacademy.in", "Password1", ["/o/bright-academy", "/o/bright-academy/services", "/o/bright-academy/batches", "/o/bright-academy/students", "/o/bright-academy/staff", "/o/bright-academy/demos", "/o/bright-academy/calendar", "/o/bright-academy/calendar?view=month", "/o/bright-academy/calendar?view=day", "/o/bright-academy/calendar?view=agenda", "/o/bright-academy/attendance", "/o/bright-academy/fees", "/o/bright-academy/fees?tab=payments", "/o/bright-academy/fees?tab=plans", "/o/bright-academy/notifications", "/o/bright-academy/reports", "/o/bright-academy/reports?tab=ageing", "/o/bright-academy/reports?tab=demos", "/o/bright-academy/settings", "/o/bright-academy/settings?tab=reminders", "/o/bright-academy/settings?tab=templates", "/o/bright-academy/settings?tab=roles", "/o/bright-academy/settings?tab=integrations", "/o/bright-academy/settings?tab=audit", "/account"]],
  Instructor: ["claire@brightacademy.in", "Password1", ["/o/bright-academy", "/o/bright-academy/batches", "/o/bright-academy/students", "/o/bright-academy/calendar", "/o/bright-academy/attendance", "/o/bright-academy/demos", "/o/bright-academy/notifications"]],
  Accountant: ["priya@brightacademy.in", "Password1", ["/o/bright-academy", "/o/bright-academy/fees", "/o/bright-academy/reports?tab=collections"]],
  Receptionist: ["kavya@brightacademy.in", "Password1", ["/o/bright-academy", "/o/bright-academy/demos", "/o/bright-academy/students"]],
  Student: ["student@example.com", "Password1", ["/portal", "/portal/classes", "/portal/classes?tab=changes", "/portal/fees", "/portal/payments", "/portal/demos", "/portal/notifications", "/portal/profile"]],
};
const forbidden = { Instructor: ["/o/bright-academy/fees", "/o/bright-academy/settings", "/o/bright-academy/reports"], Student: ["/o/bright-academy"] };

(async () => {
  const browser = await chromium.launch();
  let failures = 0;
  for (const [role, [email, pw, paths]] of Object.entries(roles)) {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${BASE}/login`);
    await page.fill("input[type=email]", email);
    await page.fill("input[type=password]", pw);
    await page.click("button[type=submit]");
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 });
    console.log(`\n${role} → landed on ${new URL(page.url()).pathname}`);
    for (const p of paths) {
      // detail pages discovered dynamically
      const res = await page.goto(BASE + p, { waitUntil: "networkidle", timeout: 120000 });
      const bad = await page.locator("text=/Something went wrong|Application error|Unhandled Runtime Error|This page could not be found|Page not found/").count();
      const ok = res.status() < 400 && !bad;
      if (!ok) failures++;
      console.log(`  ${ok ? "✓" : "✗"} ${res.status()} ${p}`);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${role.replace(/\W/g, "")}${p.replace(/[^a-z0-9]+/gi, "_")}.png` });
    }
    // follow first detail links
    for (const [list, sel] of [["/o/bright-academy/batches", 'a[href*="/batches/"]'], ["/o/bright-academy/students", 'a[href*="/students/"]'], ["/o/bright-academy/staff", 'a[href*="/staff/"]'], ["/admin/organisations", 'a[href*="/admin/organisations/"]'], ["/o/bright-academy/attendance", 'a[href*="/attendance/"]'], ["/o/bright-academy/fees?tab=payments", 'a[href*="/receipt/"]']]) {
      if (!paths.some((x) => x.startsWith(list.split("?")[0]))) continue;
      await page.goto(BASE + list, { waitUntil: "networkidle" });
      const href = await page.locator(sel).first().getAttribute("href").catch(() => null);
      if (!href) continue;
      for (const suffix of href.includes("/students/") ? ["", "?tab=fees", "?tab=attendance", "?tab=messages"] : href.includes("/batches/") ? ["", "?tab=schedule", "?tab=history", "?tab=staff"] : [""]) {
        const res = await page.goto(BASE + href + suffix, { waitUntil: "networkidle" });
        const bad = await page.locator("text=/Something went wrong|Application error|This page could not be found|Page not found/").count();
        if (res.status() >= 400 || bad) failures++;
        console.log(`  ${res.status() < 400 && !bad ? "✓" : "✗"} ${res.status()} ${href}${suffix}`);
      }
    }
    for (const p of forbidden[role] ?? []) {
      const res = await page.goto(BASE + p, { waitUntil: "networkidle" });
      const blocked = res.status() === 404 || !new URL(page.url()).pathname.startsWith(p) || (await page.locator("text=/Page not found/").count()) > 0;
      if (!blocked) failures++;
      console.log(`  ${blocked ? "✓" : "✗"} blocked ${p}`);
    }
    if (errors.length) { failures += errors.length; console.log("  page errors:", errors.slice(0, 5)); }
    await ctx.close();
  }
  await browser.close();
  console.log(failures ? `\n${failures} failure(s)` : "\nAll pages OK");
  process.exit(failures ? 1 : 0);
})();
