// Records the takes of the live app: real clicks, real typing, real answers. Nothing is staged.
//   dv record check                        size, rate and graphics card, before anything else
//   dv record hook                         one short take per part of the film, so one mistake costs one take
//   dv frames take hook --name hook        turns a take into footage; then: dv sheet hook --marks
// Pictures are 2880×1620, drawn by the fast graphics card in a background Chrome. See references/recording.md.
import {
  openBrowser, hires, checkCapture, keepPainting, hideCursor, startTurn, glideTo, byLabel, smallest, bodyHas, smoothScroll, Recorder, Hand, sleep,
} from '__SKILL_URL__';

const APP = 'https://example.com';
const QUESTION = 'The exact words, tried on the live app first';

const [segment, take = segment] = process.argv.slice(2);
// pointer: 'film' keeps the pointer out of the pictures and writes down where it goes; the film draws it, sharp at any zoom.
const { page, view, release } = await openBrowser({ url: APP, ...hires(), pointer: 'film' });   // hires({ headless: false }) to sign in once
page.setDefaultTimeout(30_000);
const rec = new Recorder(page, `.cache/takes/${take}`, view, { quality: 93 });
const hand = new Hand(page, { x: 1180, y: 640 }, { style: 'film' });

/** A clean start, off camera: no earlier session, warm caches, nothing private on screen. */
async function home() {
  await page.goto(APP, { waitUntil: 'networkidle2' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.goto(APP, { waitUntil: 'networkidle2' });
  await sleep(1200);
}

const takes = {
  /** Two views of the product with nobody at the mouse. film.mjs lays the two numbers over them. */
  async hook() {
    await home();
    await hideCursor(page);
    await keepPainting(page);
    // Motion that is already under way when the camera rolls looks alive from the first picture. For a 3D map:
    //   const turn = await startTurn(page, { x: 860, y: 700, vx: 30 }); await sleep(500);
    //   … rec.start() … await turn.stop();
    await rec.start();
    await sleep(600);
    rec.mark('first');
    await sleep(5000);
    rec.mark('second');                    // e.g. fly to the second place here
    await sleep(6500);
  },

  /** The question, the real wait, the answer. */
  async demo() {
    await home();
    await keepPainting(page);
    await rec.start();
    await sleep(800);
    const ask = await byLabel(page, 'input, textarea', /ask|search|type/i);
    await rec.box('ask', ask);
    await hand.click(ask);
    rec.mark('typing');
    await hand.type(QUESTION, { delay: 34 });
    rec.mark('typed');
    await sleep(400);
    await page.keyboard.press('Enter');
    await rec.wait('answer', () => bodyHas(page, /Result/));
    await hand.moveTo(1500, 960);          // never rest the pointer on a map or chart: its tooltip stays in the shot
    const result = await smallest(page, /Result/);
    await glideTo(result, 200, 900);
    rec.mark('result');
    await rec.box('result', result);       // measured after the scroll, where it stays
    await rec.box('number', result);       // box the one figure the voice will name, not the whole card
    // A zoom deeper than 850 page pixels needs a sharper picture. Once the film's camera rests on the place:
    //   await sleep(1800); await rec.closeUp(result); await sleep(4000); await rec.wide();
    await sleep(9500);
  },
};

let failed;
try {
  await hand.init();
  if (segment === 'check') {
    await home();
    // Give it the heaviest motion of the film (turn the map, scroll the long page): an idle page always looks fast.
    await checkCapture(page, view, { during: () => smoothScroll(page, 600, 1500) });
  } else if (!takes[segment]) {
    console.log(`takes: check, ${Object.keys(takes).join(', ')}`);
  } else {
    await takes[segment]();
  }
} catch (e) {
  failed = e;
  await page.screenshot({ path: `.cache/${take}-error.png` }).catch(() => {});
} finally {
  if (rec.cdp) await rec.stop();
  await release();
}
if (failed) { console.error(`take failed: ${failed.message} (see .cache/${take}-error.png)`); process.exit(1); }
