// Records one continuous, unstaged take of the live app.
//   dv record take1                       (narration first: dv tts, so beats last as long as their lines)
//   dv frames take take1 --name main      (turns the take into footage for the edit)
// A separate Chrome opens with its own profile (.cache/chrome-profile): sign in there once if needed.
// Everything on screen is the real app reacting to real clicks and keys. See references/recording.md.
import { openBrowser, Recorder, Pacer, Hand, byText, bodyHas, smoothScroll, sleep } from '__SKILL_URL__';

const TAKE = process.argv[2] ?? 'take1';
const APP = 'https://example.com';

// 1920×1080 CSS px. Use scale: 2 for sharp zooms (frames become 3840×2160; renders take longer).
// headless: true records in the background with no window (no sign-in possible).
const { page, view, release } = await openBrowser({ url: APP, width: 1920, height: 1080, scale: 1 });

// ── Before the camera rolls: clean state, warm caches, nothing private on screen ──
// e.g. await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
await page.goto(APP, { waitUntil: 'networkidle2' });
await sleep(1500);

const rec = new Recorder(page, `.cache/takes/${TAKE}`, view);
const pace = new Pacer(rec);            // reads .cache/vo/vo.json for each beat's length
const hand = new Hand(page, { x: 960, y: 620 });
await hand.init();
await rec.start();
let failed;
try {
  await sleep(600);

  // One beat per narration line. rec.box() remembers where something is so the edit can zoom to it
  // (ft.box('hero') in scenes.js); rec.mark() names a moment (ft.mark('result')).
  await pace.beat('hook', async () => {
    await rec.box('hero', 'h1', 16);
    await pace.at(1.0);
    await hand.hover('h1');
  });

  await pace.beat('demo', async () => {
    await hand.click('a');                                    // a real click
    // await hand.type('Exactly what you tried before');   // real typing
    // A real wait for the app (AI answer, upload). The edit may play it in 4 s, labelled "4× speed":
    // await pace.wait('answer', 4, () => bodyHas(page, /Result/));
    rec.mark('result');
    await smoothScroll(page, 400);
  });

  await pace.beat('cta', async () => {
    await smoothScroll(page, 0);
  });
} catch (e) {
  failed = e;
} finally {
  await rec.stop();
  await release();
}
if (failed) { console.error('take failed:', failed.message); process.exit(1); }
