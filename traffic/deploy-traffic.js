// A short burst of visitors for one deploy, run by the "Generate traffic" workflow (see traffic/README.md).
// Unlike simulate.js, which walks the whole learning path forever, each visit here is fixed: home, install,
// then the Web Vitals page in the chosen mode. That keeps the vitals page a third of the page views, so a
// good or poor mode shows up in the site's 75th percentile. Needs SITE_URL; the rest has defaults.
//
// Visitors use session codes starting SIM-, like simulate.js, so queries can leave them out.
'use strict';
const { chromium, devices } = require('playwright');

const SITE = (process.env.SITE_URL || '').replace(/\/+$/, '');
// vitals.html treats anything but "good" as poor, and only for LCP and CLS.
const MODE = process.env.MODE === 'good' ? 'good' : 'poor';
const VISITS = Math.min(100, Math.max(1, Number(process.env.VISITS) || 20));
const CONCURRENCY = Math.min(6, Math.max(1, Number(process.env.CONCURRENCY) || 3));
// "chrome" runs an installed Chrome instead of Playwright's Chromium, for trying this on a laptop.
const CHANNEL = process.env.BROWSER_CHANNEL || undefined;

// A laptop-sized window. The Web Vitals page puts about 700 px of banners above its hero image, and
// Chrome only counts the part of an element that is on screen. In Playwright's default 1280 x 720 window
// the hero is almost entirely below the fold, so it never counts toward LCP and a slow hero goes unseen.
const VIEWPORT = { width: 1440, height: 900 };

// INP comes from the interaction, not the URL: 20 ms of work is good, 800 ms of blocking work is poor.
const INTERACTION = { good: '#inp-fast', poor: '#inp-recalc' }[MODE];

const NAMES = ['Ada from Platform', 'Ben (SRE)', 'Chen Wei', 'Dana from Checkout', 'Elif', 'Farah from Mobile',
  'Gabriel', 'Hana from Frontend', 'Ivan', 'Jasmine (QA)', 'Kofi from Payments', 'Lena'];

const log = (...a) => console.log(new Date().toISOString(), ...a);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const sessionCode = () => 'SIM-' + Array.from({ length: 4 }, () => pick('ABCDEFGHJKLMNPQRSTUVWXYZ23456789')).join('');

async function visit(browser, n) {
  const name = pick(NAMES);
  const code = sessionCode();
  const context = await browser.newContext({ ...devices['Desktop Chrome'], viewport: VIEWPORT, locale: 'en-US' });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  try {
    await page.goto(SITE + '/', { waitUntil: 'load' });
    await page.fill('#userName', name);
    await page.fill('#sessionCode', code);
    await page.dispatchEvent('#sessionCode', 'change');
    await Promise.all([page.waitForURL(/install\.html/), page.click('#startForm button[type="submit"]')]);
    await pause(1500);

    await page.goto(`${SITE}/vitals.html?lcp=${MODE}&cls=${MODE}`, { waitUntil: 'load' });
    // The page shows this chip when the hero image has loaded (about 4.5 s in poor mode). Wait for it
    // before clicking: the browser stops measuring LCP at the first interaction, so clicking sooner
    // would record the early text paint and hide a slow hero.
    await page.waitForSelector('#lcpChip:not([hidden])', { timeout: 15000 }).catch(() => {});
    await pause(1000);
    await page.click(INTERACTION, { timeout: 3000, noWaitAfter: true }).catch(() => {});
    await pause(1500);
    log(`visit ${n}: ${name} (${code}) ok, ${MODE} vitals`);
  } catch (e) {
    log(`visit ${n}: ${name} (${code}) stopped: ${e.message.split('\n')[0]}`);
  } finally {
    // Closing the page runs its unload handlers, and the agent sends the vitals when the page goes away.
    await page.close({ runBeforeUnload: true }).catch(() => {});
    await pause(2000);
    await context.close().catch(() => {});
  }
}

async function main() {
  if (!/^https?:\/\//.test(SITE)) throw new Error('Set SITE_URL to the site, for example https://you.github.io/BrowserAgentPlayground');
  log(`Sending ${VISITS} ${MODE} visits to ${SITE}, ${CONCURRENCY} at a time.`);
  const browser = await chromium.launch({ channel: CHANNEL });
  let next = 1;
  const worker = async () => { while (next <= VISITS) await visit(browser, next++); };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  await browser.close();
  log('Done.');
}

main().catch((e) => { console.error(e.message); process.exit(1); });
