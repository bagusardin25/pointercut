// The takes of Harbor, a sample app. Real clicks and typing; the routes are computed when the button is pressed.
import { openBrowser, hires, checkCapture, keepPainting, hideCursor, Recorder, Hand, sleep } from '../../../scripts/lib/recorder.mjs';
import { pathToFileURL } from 'node:url';
const [segment] = process.argv.slice(2);
const { page, view, release } = await openBrowser({ url: pathToFileURL('../site/index.html').href, ...hires(), pointer: 'film' });
const rec = new Recorder(page, `.cache/takes/${segment}`, view, { quality: 93 });
const hand = new Hand(page, { x: 1240, y: 660 }, { style: 'film' });
const takes = {
  async check() { await checkCapture(page, view); },
  /** The sea, the storm, nobody at the mouse. */
  async hook() {
    await hideCursor(page);
    await rec.start();
    await sleep(9500);
  },
  async demo() {
    await rec.start();
    await sleep(1500);
    await hand.click('#q', { fx: 0.34, fy: 0.6 });
    await sleep(650);
    await rec.closeUp({ x: 430, y: 522, w: 990, h: 557 }, { pad: 0 });
    rec.mark('typing');
    await hand.type('Reroute everything that is late', { delay: 8 });
    rec.mark('typed');
    await hand.click('#send', { settle: 260 });
    await rec.wide();
    rec.mark('asked');
    await rec.box('sea', { boundingBox: async () => ({ x: 420, y: 110, width: 1180, height: 760 }) });
    await sleep(3600);
    rec.mark('drawn');
    await hand.hover('#apply', { fx: 0.62, fy: 0.62 });
    await rec.box('hours', { boundingBox: async () => ({ x: 1796, y: 128, width: 78, height: 222 }) });
    await sleep(1000);
    await rec.closeUp({ x: 1050, y: 0, w: 870, h: 489 }, { pad: 0 });
    await sleep(1700);
    await hand.click('#apply', { fx: 0.62, fy: 0.62, settle: 60 });
    await rec.closeUp({ x: 0, y: 60, w: 880, h: 495 }, { pad: 0 });
    rec.mark('applied');
    await rec.box('late', await page.$('#late'));
    await hideCursor(page);
    await sleep(2900);
    await rec.wide();
    rec.mark('wide');
    await sleep(8000);
  },
};
let failed;
try {
  await page.waitForFunction(() => window.facts && document.getElementById('late').textContent !== '0', { timeout: 30000 });
  await sleep(1800);
  await hand.init();
  await keepPainting(page);
  await takes[segment]();
  console.log(JSON.stringify(await page.evaluate(() => window.facts())));
} catch (e) { failed = e; } finally { if (rec.cdp) await rec.stop(); await release(); }
if (failed) { console.error('take failed:', failed.message); process.exit(1); }
