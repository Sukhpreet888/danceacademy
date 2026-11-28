/* Drives key workflows through the real UI. node scripts/ui-flows.cjs [baseUrl] */
const { chromium } = require("playwright");
const BASE = process.argv[2] || "http://localhost:3000";
const SHOTS = process.env.SHOTS;
const shot = async (p, n) => SHOTS && p.screenshot({ path: `${SHOTS}/flow_${n}.png` });
async function login(browser, email, pw, vp = { width: 1400, height: 900 }) {
  const ctx = await browser.newContext({ viewport: vp });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await p.goto(`${BASE}/login`);
  await p.fill("input[type=email]", email); await p.fill("input[type=password]", pw);
  await p.click("button[type=submit]"); await p.waitForURL((u) => !u.pathname.startsWith("/login")); await p.waitForLoadState("networkidle"); await p.waitForSelector("h1");
  return p;
}
const ok = (c, m) => { if (!c) { console.log("  ✗", m); process.exitCode = 1; } else console.log("  ✓", m); };

(async () => {
  const browser = await chromium.launch();

  console.log("Public demo booking wizard");
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    await p.goto(`${BASE}/organisation/bright-academy`); await shot(p, "public_profile_mobile");
    await p.goto(`${BASE}/demo/bright-academy`);
    await p.getByRole("button", { name: /Python Programming/ }).click();
    await p.waitForSelector("text=Pick a class to attend");
    await p.locator("button:has-text('seat')").first().click();
    await p.fill("input[required] >> nth=0", "Meera Test");
    await p.fill("input[type=tel]", "+91 98" + String(Date.now()).slice(-8));
    await p.fill("input[type=email]", "meera.test@example.com");
    await shot(p, "demo_details_mobile");
    await p.click("button[type=submit]");
    await p.waitForSelector("text=You're booked in!");
    const ref = await p.locator("span.font-mono").textContent();
    ok(/DM-/.test(ref), `booking created ${ref}`);
    await shot(p, "demo_done_mobile");
    await ctx.close();
  }

  console.log("Org admin: cancel a class from the calendar, record a payment");
  {
    const p = await login(browser, "owner@brightacademy.in", "Password1");
    await p.goto(`${BASE}/o/bright-academy/calendar?view=week`, { waitUntil: "networkidle" }); await shot(p, "calendar_week");
    await p.goto(`${BASE}/o/bright-academy/calendar?view=month`, { waitUntil: "networkidle" }); await shot(p, "calendar_month");
    // Find a future scheduled French A1 Evening class via agenda
    await p.goto(`${BASE}/o/bright-academy/calendar?view=agenda`, { waitUntil: "networkidle" });
    const ev = p.locator("button:has-text('French A1 Evening')").filter({ hasNot: p.locator(".line-through") });
    const count = await ev.count();
    let cancelled = false;
    for (let i = 0; i < count && !cancelled; i++) {
      await ev.nth(i).click();
      const btn = p.getByRole("button", { name: "Cancel this class" });
      if (await btn.isVisible().catch(() => false)) {
        await shot(p, "calendar_event_panel");
        await btn.click();
        await p.fill("input[id=f-reason]", "Instructor unavailable");
        await p.fill("textarea[id=f-message]", "Please practise the dialogue on page 42.");
        await shot(p, "cancel_dialog");
        await p.getByRole("button", { name: "Cancel class & notify" }).click();
        await p.waitForSelector("text=Class cancelled — students notified");
        cancelled = true;
      } else await p.keyboard.press("Escape");
    }
    ok(cancelled, "class cancelled via calendar UI");

    await p.goto(`${BASE}/o/bright-academy/fees?tab=invoices&status=OVERDUE`, { waitUntil: "networkidle" });
    await p.locator("a[href*='/students/']").first().click();
    await p.waitForSelector("text=Total payable");
    const before = await p.locator("text=Outstanding >> xpath=following-sibling::div").first().textContent();
    await p.getByRole("button", { name: "Record payment" }).click();
    await p.fill("#f-amount", "1000");
    await p.selectOption("#f-method", "CASH");
    await shot(p, "payment_dialog");
    await p.locator("form button[type=submit]").click();
    await p.waitForSelector("text=Payment recorded");
    await p.waitForTimeout(800);
    await p.reload({ waitUntil: "networkidle" });
    const after = await p.locator("text=Outstanding >> xpath=following-sibling::div").first().textContent();
    ok(before !== after, `outstanding changed ${before} → ${after}`);
    await p.goto(p.url().split("?")[0] + "?tab=fees", { waitUntil: "networkidle" }); await shot(p, "student_fees");
    await p.goto(`${BASE}/o/bright-academy/batches`, { waitUntil: "networkidle" }); await shot(p, "batches");
    await p.locator("a[href*='/batches/']").first().click(); await p.waitForLoadState("networkidle"); await shot(p, "batch_detail");
    await p.goto(`${BASE}/o/bright-academy/reports?tab=collections`, { waitUntil: "networkidle" }); await shot(p, "reports");
    await p.goto(`${BASE}/o/bright-academy/demos`, { waitUntil: "networkidle" }); await shot(p, "demos");
    ok(await p.locator("text=Meera Test").count() > 0, "public booking visible to organisation");
    const r = await p.request.get(`${BASE}/api/o/bright-academy/export/outstanding?format=xlsx`);
    ok(r.status() === 200 && (r.headers()["content-type"] || "").includes("spreadsheet"), "Excel export");
    const c = await p.request.get(`${BASE}/api/o/bright-academy/export/payments?format=csv`);
    ok(c.status() === 200 && (await c.text()).includes("Receipt"), "CSV export");
    await p.goto(`${BASE}/o/bright-academy/fees?tab=payments`, { waitUntil: "networkidle" });
    const href = await p.locator("a[href*='/receipt/']").first().getAttribute("href");
    const pdf = await p.request.get(`${BASE}/api/o/bright-academy/receipt/${href.split("/").pop()}`);
    ok(pdf.status() === 200 && (await pdf.body()).subarray(0, 4).toString() === "%PDF", "PDF receipt");
    await p.goto(`${BASE}${href}`, { waitUntil: "networkidle" }); await shot(p, "receipt");
    await p.context().close();
  }

  console.log("Instructor & student views; dark mode");
  {
    const p = await login(browser, "claire@brightacademy.in", "Password1");
    await shot(p, "instructor_dashboard");
    const n = await p.request.get(`${BASE}/api/o/bright-academy/export/payments?format=csv`);
    ok(n.status() === 403, "instructor cannot export fees");
    await p.context().close();
    const s = await login(browser, "student@example.com", "Password1");
    await shot(s, "portal_home");
    await s.goto(`${BASE}/portal/classes?tab=changes`, { waitUntil: "networkidle" }); await shot(s, "portal_changes");
    ok(await s.locator("text=/Reason: /").count() > 0, "student sees cancelled classes with reason");
    await s.goto(`${BASE}/portal/fees`, { waitUntil: "networkidle" }); await shot(s, "portal_fees");
    const other = await s.request.get(`${BASE}/api/o/bright-academy/export/payments?format=csv`);
    ok(other.status() !== 200, "student cannot use org APIs");
    await s.context().close();
    const d = await login(browser, "owner@brightacademy.in", "Password1", { width: 1400, height: 900 });
    await d.getByRole("button", { name: "Toggle theme" }).click();
    await d.waitForTimeout(300); await shot(d, "dashboard_dark");
    await d.context().close();
    const m = await login(browser, "owner@brightacademy.in", "Password1", { width: 390, height: 844 });
    await shot(m, "dashboard_mobile");
    await m.context().close();
  }
  await browser.close();
})();
