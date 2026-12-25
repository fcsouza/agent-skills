// Verified against: playwright 1.66.1 (2026-12-24)
/*
 * Visual check for game screens. Serves a folder, opens it at nine widths,
 * looks for layout defects and takes a screenshot of each screen. A clean run
 * is not a pass: look at every screenshot yourself.
 *
 *   import { checkScreens } from './visual-check.mjs';
 *
 *   const defects = await checkScreens({
 *     dir: 'dist',
 *     name: 'hud',
 *     screens: async (page, shot) => {
 *       await shot('home');
 *       await page.click('#inventory');
 *       await shot('inventory');
 *     },
 *   });
 *   process.exit(defects ? 1 : 0);
 *
 * Run with Bun, with `playwright` and its Chromium installed.
 *
 * The screenshot and the checks for cut boxes and overlaps cover only what is
 * inside the window. On a page that scrolls, scroll inside `screens` and call
 * `shot` again under another name. Mark the main
 * button with the `data-main-button` attribute, or pass `mainButton`; without
 * either, that check does nothing.
 *
 * The DOM checks cannot see inside a canvas. Expose the boxes of what the
 * canvas draws (on `window`, say) and check them in `extra`, a function that
 * runs in the page and returns a list of defect messages.
 */
import { chromium } from 'playwright';

export const SIZES = [
  [360, 640], [390, 844], [620, 800], [774, 740], [900, 800],
  [1024, 768], [1280, 800], [1440, 900], [1920, 1080],
];

// Runs inside the page, so it cannot use anything from outside its own body.
const inspect = ({ area, scrollable, maxLines, minFontPx, mainButton }) => {
  const found = [];
  const W = innerWidth;
  const H = innerHeight;
  const label = (e) =>
    (e.innerText || e.alt || e.id || e.className || e.tagName).toString().trim().replace(/\s+/g, ' ').slice(0, 28);

  const visible = (e) => {
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    for (let p = e; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.visibility === 'hidden' || +s.opacity < 0.05 || s.display === 'none') return false;
    }
    return true;
  };

  // The part of the window that the element's clipping parents leave visible.
  const frame = (e) => {
    let r = { left: 0, top: 0, right: W, bottom: H };
    for (let p = e.parentElement; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (!/(auto|scroll|hidden|clip)/.test(s.overflowX + s.overflowY)) continue;
      const q = p.getBoundingClientRect();
      r = {
        left: Math.max(r.left, q.left),
        top: Math.max(r.top, q.top),
        right: Math.min(r.right, q.right),
        bottom: Math.min(r.bottom, q.bottom),
      };
    }
    return r;
  };

  const textNode = (e) => [...e.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());

  // Pictures.
  for (const img of document.images) {
    if (!visible(img) || !img.naturalWidth) continue;
    const file = img.src.split('/').pop().slice(-40);
    // clientWidth includes padding, which is not part of the picture.
    const style = getComputedStyle(img);
    const width = img.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const height = img.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const stretched =
      style.objectFit === 'fill' && Math.abs(width / height - img.naturalWidth / img.naturalHeight) > 0.02;
    if (stretched) found.push(`stretched picture: ${file}`);
    const declaredSquare = img.hasAttribute('width') && img.getAttribute('width') === img.getAttribute('height');
    if (declaredSquare && Math.abs(width - height) > 2) {
      found.push(`picture declared square is ${Math.round(width)}x${Math.round(height)}: ${file}`);
    }
  }

  // Boxes, text and buttons.
  const elements = [...document.querySelectorAll(area)].filter((e) => visible(e) && !e.closest('svg'));
  for (const e of elements) {
    const r = e.getBoundingClientRect();
    const f = frame(e);
    const s = getComputedStyle(e);
    const draggable = scrollable && e.closest(scrollable);
    const cut = r.right > f.right + 1.5 || r.left < f.left - 1.5;
    if (!draggable && cut && r.bottom > f.top && r.top < f.bottom) found.push(`cut at the side: ${label(e)}`);

    if (textNode(e)) {
      if (!/inline/.test(s.display) && e.scrollWidth > e.clientWidth + 2) found.push(`text does not fit: ${label(e)}`);
      const range = document.createRange();
      range.selectNodeContents(e);
      const rects = [...range.getClientRects()].filter((q) => q.width > 1);
      const lines = new Set(rects.map((q) => Math.round(q.top / 6))).size;
      const widest = Math.max(...rects.map((q) => q.width));
      if (lines > maxLines && widest < 130) found.push(`text squeezed into ${lines} lines: ${label(e)}`);
      if (parseFloat(s.fontSize) < minFontPx) found.push(`font of ${s.fontSize}: ${label(e)}`);
    }

    if (e.matches('button') && (r.height < 43.5 || r.width < 43.5)) {
      found.push(`button under 44 px (${Math.round(r.width)}x${Math.round(r.height)}): ${label(e)}`);
    }
  }

  // Text over text, and a label touching its value.
  const texts = elements.filter(textNode).map((e) => {
    const range = document.createRange();
    range.selectNodeContents(textNode(e));
    return [e, range.getBoundingClientRect()];
  });
  const inFrame = (box, f) => box.top + box.height / 2 > f.top && box.top + box.height / 2 < f.bottom;
  // True when nothing but the two texts is in front at the middle of the box.
  const uncovered = (box, pair) => {
    const hit = document.elementFromPoint(
      Math.max(1, Math.min(W - 1, box.left + box.width / 2)),
      Math.max(1, Math.min(H - 1, box.top + box.height / 2)),
    );
    return hit && pair.some((e) => e.contains(hit) || hit.contains(e));
  };
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      const [a, p] = texts[i];
      const [b, q] = texts[j];
      if (a.contains(b) || b.contains(a)) continue;
      const dx = Math.min(p.right, q.right) - Math.max(p.left, q.left);
      const dy = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
      if (dy <= 5 || getComputedStyle(a).position === 'fixed') continue;
      if (!inFrame(p, frame(a)) || !inFrame(q, frame(b)) || !uncovered(p, [a, b]) || !uncovered(q, [a, b])) continue;
      const row = a.parentElement === b.parentElement && /flex|grid/.test(getComputedStyle(a.parentElement).display);
      if (dx > 2) found.push(`text over text: ${label(a)} and ${label(b)}`);
      else if (row && dx > -2) found.push(`texts touching: ${label(a)} and ${label(b)}`);
    }
  }

  // The main button.
  for (const button of document.querySelectorAll(mainButton)) {
    if (!visible(button)) continue;
    const r = button.getBoundingClientRect();
    if (r.width > 620) found.push(`main button is ${Math.round(r.width)} px wide`);
    let reachable = false;
    for (let p = button.parentElement; p && p !== document.body; p = p.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight + 2) reachable = true;
    }
    if ((r.bottom > H + 1 || r.top < 0) && !reachable) found.push(`main button off screen: ${label(button)}`);
  }

  return [...new Set(found)];
};

/**
 * Returns the number of defects found. Options:
 * - dir: folder to serve. Its index.html is the page to open.
 * - name: prefix of the screenshot files.
 * - screens(page, shot): drives the game and calls `await shot(screenName)`.
 * - extra: function run in the page that returns more defect messages.
 * - ready: selector to wait for before the first shot.
 * - area: selector of the elements to check.
 * - scrollable: selector of boxes the player drags sideways, so a cut is fine.
 * - mainButton: selector of the button that must be on screen.
 * - maxLines: narrow text on more lines than this is squeezed.
 * - minFontPx: report smaller text. 0 turns the check off.
 * - sizes: list of [width, height]. out: screenshot folder. port: 0 picks one.
 */
export const checkScreens = async ({
  dir,
  name = 'screen',
  screens = async (_page, shot) => shot('start'),
  extra,
  ready = 'body',
  area = 'body *',
  scrollable = '',
  mainButton = '[data-main-button]',
  maxLines = 4,
  minFontPx = 0,
  sizes = SIZES,
  out = 'shots',
  port = 0,
}) => {
  const server = Bun.serve({
    port,
    hostname: 'localhost',
    async fetch(request) {
      let path;
      try {
        path = decodeURIComponent(new URL(request.url).pathname);
      } catch {
        return new Response('', { status: 404 });
      }
      if (path.includes('..')) return new Response('', { status: 404 });
      if (path.endsWith('/')) path += 'index.html';
      const file = Bun.file(`${dir}${path}`);
      if (await file.exists()) return new Response(file, { headers: { 'cache-control': 'no-store' } });
      // Browsers ask for a favicon by themselves. It is not a defect.
      return new Response('', { status: path === '/favicon.ico' ? 204 : 404 });
    },
  });
  let browser;
  let defects = 0;
  let shots = 0;
  const queue = [...sizes];

  const worker = async () => {
    for (let size = queue.shift(); size; size = queue.shift()) {
      const [width, height] = size;
      const phone = width < 620 ? { deviceScaleFactor: 2, isMobile: true, hasTouch: true } : {};
      let context;
      try {
        context = await browser.newContext({ viewport: { width, height }, ...phone });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', (error) => errors.push(`page error: ${error.message}`));
        page.on('response', (r) => r.status() >= 400 && errors.push(`request failed: ${r.url().slice(-40)}`));
        await page.goto(`http://localhost:${server.port}/`);
        await page.waitForSelector(ready, { state: 'attached', timeout: 20_000 });
        await page.evaluate(() => document.fonts.ready.then(() => null));
        await screens(page, async (screen, wait = 900) => {
          await page.waitForTimeout(wait);
          const options = { area, scrollable, maxLines, minFontPx, mainButton };
          const found = [
            ...(await page.evaluate(inspect, options)),
            ...(extra ? await page.evaluate(extra) : []),
            ...errors.splice(0),
          ];
          shots += 1;
          await page.screenshot({ path: `${out}/${name}-${width}x${height}-${screen}.png` });
          if (!found.length) return;
          defects += found.length;
          const more = found.length > 7 ? ` and ${found.length - 7} more` : '';
          console.log(`${width}x${height} ${screen}: ${found.slice(0, 7).join(' | ')}${more}`);
        });
      } catch (error) {
        defects += 1;
        console.log(`${width}x${height} STOPPED: ${error.message.slice(0, 160)}`);
      }
      await context?.close();
    }
  };

  try {
    browser = await chromium.launch({ channel: 'chromium' });
    await Promise.all([worker(), worker(), worker()]);
  } finally {
    await browser?.close();
    server.stop(true);
  }
  console.log(`${name}: ${defects || 'no'} defects in ${shots} screenshots (${sizes.length} sizes)`);
  return defects;
};
