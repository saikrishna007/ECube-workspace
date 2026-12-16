// Records every database answer the app needs for the clickable demo, by
// opening each screen of a local build against a local sample database, once
// as a manager and once as a team member. Started by scripts/demo/record.sh.
// Local only: it reads nothing from Supabase and writes nothing to it.
const { chromium } = require('playwright');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = process.argv[2];
const APP = process.env.APP_URL;
const PGRST = process.env.POSTGREST_URL;
const SECRET = process.env.JWT_SECRET;
const RECORD_HOST = 'https://record.supabase.co';
const DEMO_HOST = 'https://demo.supabase.co';
const MAX_PAGES = 700;

// The same made-up people as src/demo/config.ts.
const PEOPLE = {
  management: { id: '00000000-0000-0000-0000-00000000000a', email: 'meera.sample@gmail.com' },
  team: { id: '00000000-0000-0000-0000-00000000000b', email: 'rohan.sample@gmail.com' },
};
// Searches the demo can answer (sample company names and words).
const SEARCHES = ['solar', 'water', 'health', 'energy', 'sample'];

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt(sub) {
  const h = b64({ alg: 'HS256', typ: 'JWT' });
  const p = b64({ sub, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 6 * 3600 });
  return `${h}.${p}.${crypto.createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url')}`;
}

async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(300);
}

async function crawl(browser, role) {
  const who = PEOPLE[role];
  const token = jwt(who.id);
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'en-IN', timezoneId: 'Asia/Kolkata', serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(4000);
  const entries = new Map();

  await page.route(`${RECORD_HOST}/**`, async (route) => {
    const req = route.request();
    const url = req.url();
    if (!url.includes('/rest/v1/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    const method = req.method();
    if (method !== 'GET' && method !== 'HEAD' && !url.includes('/rest/v1/rpc/')) {
      return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ message: 'Recording: nothing is saved' }) });
    }
    const res = await route.fetch({ url: url.replace(`${RECORD_HOST}/rest/v1`, PGRST), headers: { ...req.headers(), authorization: `Bearer ${token}` } });
    const body = await res.text();
    const e = {
      method,
      url: url.replace(RECORD_HOST, DEMO_HOST),
      one: (req.headers().accept || '').includes('vnd.pgrst.object'),
      body: req.postData() || null,
      status: res.status(),
      contentRange: res.headers()['content-range'] || null,
      response: body,
    };
    if (e.status < 500) entries.set(`${e.method} ${e.url} ${e.one} ${e.body}`, e);
    return route.fulfill({ status: res.status(), headers: res.headers(), body });
  });

  const now = Math.floor(Date.now() / 1000);
  const session = JSON.stringify({
    access_token: token, refresh_token: 'r', token_type: 'bearer', expires_in: 6 * 3600, expires_at: now + 6 * 3600,
    user: { id: who.id, email: who.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
  });
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), ['sb-record-auth-token', session]);

  const queue = ['/', ...SEARCHES.map((q) => `/search?q=${q}`)];
  const seen = new Set();
  const norm = (href) => {
    const u = new URL(href, APP);
    return u.pathname + u.search;
  };
  const add = (p) => {
    if (!seen.has(p) && !queue.includes(p) && !p.startsWith('/sign-in') && !p.startsWith('/api')) queue.push(p);
  };

  while (queue.length && seen.size < MAX_PAGES) {
    const p = queue.shift();
    if (seen.has(p)) continue;
    seen.add(p);
    try {
      await page.goto(APP + p);
      await settle(page);
      const hrefs = await page.$$eval('a[href]', (as) => as.map((a) => a.getAttribute('href') || ''));
      for (const h of hrefs) if (h.startsWith('/') && !h.startsWith('//')) add(norm(h));
      // View switches (board or list, lanes by owner or type) and tabs.
      const switches = page.locator('main [role=radio]:not(form [role=radio]), main [role=tab]');
      const n = Math.min(await switches.count(), 14);
      for (let i = 0; i < n; i++) {
        const el = switches.nth(i);
        if (!(await el.isVisible().catch(() => false))) continue;
        await el.click().catch(() => {});
        await settle(page);
        add(norm(page.url()));
      }
      // Choices outside forms, such as the financial year on the dashboard.
      const selects = page.locator('main select:not(form select)');
      const s = Math.min(await selects.count(), 4);
      for (let i = 0; i < s; i++) {
        const sel = selects.nth(i);
        const values = await sel.locator('option').evaluateAll((os) => os.map((o) => o.value)).catch(() => []);
        for (const v of values.slice(0, 6)) {
          await sel.selectOption(v).catch(() => {});
          await settle(page);
        }
      }
    } catch (err) {
      console.log(`${role}: could not open ${p}: ${String(err).split('\n')[0]}`);
    }
  }
  await ctx.close();
  console.log(`${role}: ${seen.size} pages, ${entries.size} answers`);
  return [...entries.values()];
}

(async () => {
  const recordedAt = new Date().toISOString();
  const browser = await chromium.launch();
  const [management, team] = await Promise.all([crawl(browser, 'management'), crawl(browser, 'team')]);
  await browser.close();
  const out = path.join(ROOT, 'src/demo/data/demo-data.json');
  fs.writeFileSync(out, JSON.stringify({ recordedAt, roles: { management, team } }));
  fs.writeFileSync(
    path.join(ROOT, 'src/demo/recorded.ts'),
    `// Written by scripts/demo/record-demo.cjs: when the demo's answers were recorded.\nexport const RECORDED_AT = '${recordedAt}';\n`,
  );
  console.log(`Wrote ${out} (${Math.round(fs.statSync(out).size / 1024)} KB)`);
})();
