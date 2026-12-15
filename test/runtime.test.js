import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { campaignLevels } from '../src/campaign-levels.js';
import { campaignChecklist } from '../src/campaign-checklist.js';
import { decorations, frostyShape, groundY, launchForward, launchOrigin, maxPull, presents, projectileRadius, sideTrees, testVelocity, treeLayers, treeZ } from '../src/layout.js';

async function withBrowserPage(run, plugins = [], { fixedAmmo = true } = {}) {
  const ammoFixture = {
    name: 'test-ammo-random',
    transform(source, id) {
      if (!id.endsWith('/src/runtime.js')) return;
      // Keep existing scoring fixtures on standard ammo unless a test supplies its own rolls.
      return source.replace('ammoRandom = Math.random', 'ammoRandom = window.ornamentAmmoRandom ?? (() => 0.5)');
    },
  };
  const presetFixture = {
    name: 'test-launch-preset',
    transform(source, id) {
      // Let deterministic browser replays use the current file's runtime directly.
      if (id.endsWith('/src/main.js')) {
        return source + '\nwindow.launchPreset = () => runtime?.launchPreset();';
      }
    },
  };
  const server = await createServer({
    plugins: fixedAmmo ? [ammoFixture, presetFixture, ...plugins] : [presetFixture, ...plugins],
    server: { host: '127.0.0.1', port: 0 },
  });
  try {
    await server.listen();
    const browser = await chromium.launch({
      args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
    });

    try {
      const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, hasTouch: true });
      await run(page, server.resolvedUrls.local[0]);
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
}

async function createTestFile(page) {
  await page.getByRole('button', { name: 'Slot 1, New game' }).click();
  await page.getByLabel('Player name').fill('Tester');
  await page.getByRole('button', { name: 'Start game' }).click();
  await page.getByRole('button', { name: 'Free Play', exact: true }).click();
}

async function openPlayfield(page, url, options) {
  await page.context().clearCookies();
  await page.goto(url, options);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await createTestFile(page);
}

test('the animated title opens a fresh playfield with the keyboard', async () => {
  await withBrowserPage(async (page, url) => {
    await page.goto(url);
    const title = page.getByRole('heading', { name: 'Ornament Catapult' });
    const play = page.getByRole('button', { name: 'Play', exact: true });
    const playfield = page.getByRole('region', { name: 'Playfield' });
    const snowAnimation = () => page.locator('.title-snow').evaluate((element) =>
      getComputedStyle(element, '::before').animationName);

    assert.equal(await title.isVisible(), true);
    assert.equal(await playfield.count(), 0);
    assert.equal(await page.locator('canvas').count(), 0);
    assert.equal(await snowAnimation(), 'title-snow-drift');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await snowAnimation(), 'none');

    await page.keyboard.press('Tab');
    assert.equal(await play.evaluate((button) => button === document.activeElement), true);
    await page.keyboard.press('Enter');
    assert.equal(await title.count(), 0);
    const emptySlot = page.getByRole('button', { name: 'Slot 1, New game' });
    assert.equal(await emptySlot.evaluate((button) => button === document.activeElement), true);
    await page.keyboard.press('Enter');
    await page.keyboard.type('Tester');
    await page.keyboard.press('Enter');
    assert.equal(await page.getByRole('heading', { name: 'The North Pole Atlas' }).isVisible(), true);
    await page.getByRole('button', { name: 'Free Play' }).press('Enter');
    assert.equal(await playfield.evaluate((region) => region === document.activeElement), true);
    assert.equal(await playfield.locator('canvas').count(), 1);
    assert.equal(await page.locator('#chaos-score-value').textContent(), '000000');

    await page.reload();
    assert.equal(await title.isVisible(), true);
    assert.equal(await playfield.count(), 0);
  });
});

test('the file selector remains usable without WebGL and opening a file reports the requirement', async () => {
  await withBrowserPage(async (page, url) => {
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type === 'webgl2' ? null : getContext.call(this, type, ...args);
      };
    });
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(url);
    await page.getByRole('button', { name: 'Play', exact: true }).tap();
    await createTestFile(page);
    const alert = page.getByRole('alert');
    assert.match(await alert.textContent(), /WebGL 2 is required/);
    assert.equal(await alert.evaluate((element) => element === document.activeElement), true);
    await page.getByRole('button', { name: 'Back to files' }).tap();
    assert.equal(await page.getByRole('button', { name: 'Slot 1, Tester', exact: true }).isVisible(), true);
  });
});

test('save selection shows the highest saved score and one best medal per level', async () => {
  await withBrowserPage(async (page, url) => {
    const files = [
      { id: 'campaign', name: 'Campaign player', score: 0, best: 0, campaign: {
        1: { medal: 'silver', score: 84000, ticks: 960 },
        2: { medal: 'gold', score: 42000, ticks: 420 },
        3: { medal: 'silver', score: 62000, ticks: 1200 },
        4: { medal: 'bronze', score: 27000, ticks: 1800 },
      } },
      { id: 'mixed', name: 'Free Play leader', score: 12000, best: 96000, campaign: {
        1: { medal: 'gold', score: 69000, ticks: 420 },
      } },
      { id: 'legacy', name: 'Legacy player', score: 0, best: 52000 },
    ];
    await page.context().addCookies(files.map((file, index) => ({
      url,
      name: `ornament_save_v2_%2F_${index + 1}`,
      value: encodeURIComponent(JSON.stringify(file)),
    })));
    await page.setViewportSize({ width: 280, height: 200 });
    await page.goto(url);
    await page.getByRole('button', { name: 'Play', exact: true }).click();

    const expected = [
      ['Best 84,000', '1 gold medal, 2 silver medals, 1 bronze medal', ['1', '2', '1']],
      ['Best 96,000', '1 gold medal, 0 silver medals, 0 bronze medals', ['1', '0', '0']],
      ['Best 52,000', '0 gold medals, 0 silver medals, 0 bronze medals', ['0', '0', '0']],
    ];
    for (const [index, [score, description, counts]] of expected.entries()) {
      const slot = page.getByRole('button', { name: `Slot ${index + 1}, ${files[index].name}`, exact: true,
        description: `${score} ${description}` });
      assert.equal(await slot.locator('.slot-score').textContent(), score);
      assert.deepEqual(await slot.locator('.slot-medals > span').allTextContents(), counts);
      assert.deepEqual(await slot.locator('.slot-medals > span').evaluateAll((tallies) =>
        tallies.map((tally) => tally.dataset.medal)), ['gold', 'silver', 'bronze']);
      const slotBounds = await slot.boundingBox();
      for (const icon of await slot.locator('.medal-icon').all()) {
        const bounds = await icon.boundingBox();
        assert.ok(bounds.width > 0 && bounds.height > 0);
        assert.ok(bounds.x + bounds.width <= slotBounds.x + slotBounds.width);
      }
    }
  });
});

test('three save files keep independent cookie checkpoints and can be erased and reused', async () => {
  await withBrowserPage(async (page, url) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const menu = button('Game menu');
    const files = page.getByRole('list', { name: 'Save files' });
    const nameInput = page.getByLabel('Player name');
    const score = page.locator('#chaos-score-value');
    const openFiles = async () => {
      await menu.tap();
      await button('Exit to main menu').tap();
      assert.equal(await page.locator('#game-menu-toggle').getAttribute('aria-expanded'), 'false');
      assert.equal(await page.locator('canvas').count(), 0);
    };
    const createFile = async (slot, name) => {
      await button('Slot ' + slot + ', New game').tap();
      await nameInput.fill(name);
      await button('Start game').tap();
      await button('Free Play').tap();
    };

    await page.goto(url);
    await button('Play').tap();
    assert.equal(await files.getByRole('listitem').count(), 3);
    await page.keyboard.press('ArrowDown');
    assert.equal(await button('Slot 2, New game').evaluate((el) => el === document.activeElement), true);
    await page.keyboard.press('Enter');
    await nameInput.fill('   ');
    await button('Start game').tap();
    assert.equal(await nameInput.evaluate((el) => el.validity.valid), false);
    await page.keyboard.press('Escape');
    assert.equal(await button('Slot 2, New game').evaluate((el) => el === document.activeElement), true);

    await createFile(1, '  Élise & 雪  ');
    assert.ok(await page.evaluate(() => window.launchPreset()));
    await page.waitForFunction(() => Number(document.querySelector('#chaos-score-value').textContent) >= 45_000);
    const earned = await score.textContent();
    await openFiles();
    assert.ok(await button('Slot 1, Élise & 雪').evaluate((el) => el === document.activeElement));
    await createFile(2, 'Robin');
    assert.equal(await score.textContent(), '000000');
    await openFiles();
    await createFile(3, 'Noel');
    assert.equal(await score.textContent(), '000000');
    const cookies = await page.context().cookies();
    assert.equal(cookies.filter(({ name }) => /^ornament_save_v2_%2F_[123]$/.test(name)).length, 3);

    await page.reload();
    await button('Play').tap();
    await button('Slot 1, Élise & 雪').tap();
    await button('Free Play').tap();
    assert.equal(await score.textContent(), earned);
    await menu.tap();
    await button('Reset').tap();
    assert.equal(await score.textContent(), '000000');
    await openFiles();
    assert.match(await button('Slot 1, Élise & 雪').textContent(), /Best 45,000/);
    await button('Erase slot 1, Élise & 雪').tap();
    await button('Cancel').tap();
    assert.equal(await button('Slot 1, Élise & 雪').isVisible(), true);
    await button('Erase slot 1, Élise & 雪').tap();
    await button('Erase file').tap();
    assert.equal(await button('Slot 1, New game').isVisible(), true);
    assert.equal(await button('Slot 2, Robin').isVisible(), true);
    assert.equal(await button('Slot 3, Noel').isVisible(), true);

    await page.reload();
    await button('Play').tap();
    await createFile(1, 'New player');
    assert.equal(await score.textContent(), '000000');
  });
});

test('root and nested installations create and erase independent cookie saves', async () => {
  await withBrowserPage(async (page, url) => {
    const nested = new URL('ornaments/', url).href;
    const nestedIndex = new URL('index.html', nested).href;
    for (const path of [nested, nestedIndex]) {
      await page.route(path, async (route) => route.fulfill({ response: await route.fetch({ url }) }));
    }
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type === 'webgl2' ? null : getContext.call(this, type, ...args);
      };
    });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const select = async (path) => {
      await page.goto(path);
      await button('Play').click();
    };
    const create = async (name) => {
      await button('Slot 1, New game').click();
      await page.getByLabel('Player name').fill(name);
      await button('Start game').click();
      await button('Free Play').click();
      await button('Back to files').click();
    };
    const erase = async (name) => {
      await button(`Erase slot 1, ${name}`).click();
      await button('Erase file').click();
      assert.equal(await button('Slot 1, New game').isVisible(), true);
    };
    await select(url);
    await create('Root player');
    // Use a high-entropy fixture to exercise multipart save cleanup in the browser.
    await page.evaluate(async () => {
      const { createSaveFiles } = await import('/src/save-files.js');
      const storage = createSaveFiles(document);
      const data = Array.from(crypto.getRandomValues(new Uint8Array(4800)));
      storage.saveCheckpoint(0, storage.read(0).id, 0, { data });
    });
    const hasRootParts = async () => (await page.context().cookies())
      .some(({ name }) => name.startsWith('ornament_save_v2_%2F_1.'));
    assert.equal(await hasRootParts(), true);
    await select(nested);
    await create('Nested player');
    await select(nestedIndex);
    await erase('Nested player');
    await select(url);
    assert.equal(await button('Slot 1, Root player').isVisible(), true);
    await select(nested);
    await create('Nested again');
    await select(url);
    await erase('Root player');
    assert.equal(await hasRootParts(), false);
    await select(nestedIndex);
    assert.equal(await button('Slot 1, Nested again').isVisible(), true);
    await select(url);
    assert.equal(await button('Slot 1, New game').isVisible(), true);
  });
});

test('music falls back to the synthesized loop and preserves the music controls', async () => {
  await withBrowserPage(async (page, url) => {
    await page.route('**/audio/music/*.mp3', (route) => route.fulfill({ status: 404 }));
    await page.addInitScript(() => {
      const AudioContext = window.AudioContext;
      window.music = { starts: [], stops: 0 };
      let hidden = false;
      Object.defineProperty(document, 'hidden', { get: () => hidden });
      window.setTabHidden = (value) => {
        hidden = value;
        document.dispatchEvent(new Event('visibilitychange'));
      };
      window.AudioContext = class extends AudioContext {
        createGain() {
          const gain = super.createGain();
          const connect = gain.connect.bind(gain);
          gain.connect = (node) => {
            if (node === this.destination) window.musicGain = gain.gain;
            return connect(node);
          };
          return gain;
        }
        createBufferSource() {
          const source = super.createBufferSource();
          const start = source.start.bind(source);
          const stop = source.stop.bind(source);
          source.start = (...args) => {
            if (source.loop) {
              window.music.starts.push(args[1]);
              window.music.duration = source.buffer.duration;
              window.music.hasSamples = source.buffer.getChannelData(0).some((sample) => sample !== 0);
            }
            start(...args);
          };
          source.stop = (...args) => {
            if (source.loop) window.music.stops += 1;
            stop(...args);
          };
          return source;
        }
      };
    });
    const snapshot = () => page.evaluate(() => window.music);
    const play = page.getByRole('button', { name: 'Play', exact: true });
    const sound = page.getByRole('button', { name: 'Sound', exact: true });
    const music = page.getByRole('button', { name: 'Music', exact: true });
    const menu = page.getByRole('button', { name: 'Game menu' });
    const title = page.getByRole('heading', { name: 'Ornament Catapult' });

    await page.goto(url);
    await title.evaluate((heading) => heading.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, pointerType: 'mouse',
    })));
    assert.deepEqual(await snapshot(), { starts: [], stops: 0 });
    assert.equal(await music.getAttribute('aria-pressed'), 'true');
    await music.tap();
    assert.equal(await music.getAttribute('aria-pressed'), 'false');
    await play.click();
    await createTestFile(page);
    await menu.click();
    assert.equal(await music.getAttribute('aria-pressed'), 'false');
    assert.equal(await sound.getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await snapshot(), { starts: [], stops: 0 });

    await page.reload();
    await title.tap();
    await page.waitForFunction(() => window.music.starts.length === 1);
    assert.equal(await play.isVisible(), true);
    const playing = await snapshot();
    assert.equal(playing.hasSamples, true);
    assert.ok(playing.duration > 17 && playing.duration < 18);
    assert.ok(Math.abs(await page.evaluate(() => window.musicGain.value) - 0.4) < 0.001);
    await play.click();
    assert.ok(Math.abs(await page.evaluate(() => window.musicGain.value) - 0.4) < 0.001);
    await page.getByRole('button', { name: 'Slot 1, Tester', exact: true }).click();
    assert.ok(Math.abs(await page.evaluate(() => window.musicGain.value) - 0.4) < 0.001);
    await page.getByRole('button', { name: 'Free Play', exact: true }).click();
    await page.waitForFunction(() => Math.abs(window.musicGain.value - 0.25) < 0.001);
    await menu.click();
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    assert.deepEqual(await snapshot(), playing);

    await menu.click();
    await sound.click();
    assert.equal(await sound.getAttribute('aria-pressed'), 'false');
    assert.equal(await music.getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await snapshot(), playing);

    const blurred = await page.evaluate(() => {
      window.dispatchEvent(new Event('blur'));
      return { starts: window.music.starts.length, stops: window.music.stops };
    });
    assert.deepEqual(blurred, { starts: 1, stops: 1 });
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    const resumed = await snapshot();
    assert.equal(resumed.starts.length, 2);
    assert.ok(resumed.starts[1] > 0 && resumed.starts[1] < playing.duration);
    assert.equal(resumed.stops, 1);
    const hidden = await page.evaluate(() => {
      window.setTabHidden(true);
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
      return { starts: window.music.starts.length, stops: window.music.stops };
    });
    assert.deepEqual(hidden, { starts: 2, stops: 2 });
    await page.evaluate(() => window.setTabHidden(false));
    const visible = await snapshot();
    assert.equal(visible.starts.length, 3);
    assert.ok(visible.starts[2] > 0 && visible.starts[2] < playing.duration);
    assert.equal(visible.stops, 2);
    assert.ok(Math.abs(await page.evaluate(() => window.musicGain.value) - 0.25) < 0.001);

    await music.click();
    assert.equal(await music.getAttribute('aria-pressed'), 'false');
    await page.evaluate(() => {
      window.setTabHidden(true);
      window.setTabHidden(false);
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
    });
    assert.deepEqual(await snapshot(), { ...visible, stops: 3 });
    await music.click();
    assert.equal(await music.getAttribute('aria-pressed'), 'true');
    assert.equal(await sound.getAttribute('aria-pressed'), 'false');
    assert.deepEqual(await snapshot(), { ...visible, starts: [...visible.starts, 0], stops: 3 });
    await page.getByRole('button', { name: 'Exit to main menu', exact: true }).click();
    await page.waitForFunction(() => Math.abs(window.musicGain.value - 0.4) < 0.001);
    await page.getByRole('button', { name: 'Slot 1, Tester', exact: true }).click();
    await page.getByRole('button', { name: 'Play level', exact: true }).click();
    await page.waitForFunction(() => Math.abs(window.musicGain.value - 0.25) < 0.001);
    await menu.click();
    await page.getByRole('button', { name: 'Abandon Level', exact: true }).click();
    await page.getByRole('button', { name: 'Back to Map', exact: true }).click();
    await page.waitForFunction(() => Math.abs(window.musicGain.value - 0.4) < 0.001);
  });
});

test('recorded music loops, crossfades and avoids consecutive level picks', async () => {
  const fixedMusicRoll = {
    name: 'test-music-roll',
    transform(source, id) {
      if (id.endsWith('/src/main.js')) return source.replace('Math.random() * candidates.length', '0');
    },
  };
  await withBrowserPage(async (page, url) => {
    const requests = [];
    page.on('request', (request) => {
      if (request.url().endsWith('.mp3')) requests.push(new URL(request.url()).pathname);
    });
    await page.addInitScript(() => {
      window.recordings = { starts: [], fades: [] };
      const AudioContext = window.AudioContext;
      window.AudioContext = class extends AudioContext {
        createBufferSource() {
          const source = super.createBufferSource();
          const start = source.start.bind(source);
          const stop = source.stop.bind(source);
          source.start = (...args) => {
            if (source.loop) window.recordings.starts.push(source.buffer.duration);
            start(...args);
          };
          source.stop = (when) => {
            if (source.loop && when > this.currentTime) window.recordings.fades.push(when - this.currentTime);
            stop(when);
          };
          return source;
        }
      };
    });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const waitForStarts = (count) => page.waitForFunction((n) => window.recordings.starts.length >= n, count);
    const abandon = async () => {
      await button('Game menu').tap();
      await button('Abandon Level').tap();
    };

    await page.goto(url);
    await page.getByRole('heading', { name: 'Ornament Catapult' }).tap();
    await waitForStarts(1);
    assert.equal(requests.length, 1);
    assert.match(requests[0], /\/mickeyscat-jazz-christmas-theme-background-music-no-copyright-644339\.mp3$/);
    await button('Play').tap();
    await button('Slot 1, New game').tap();
    await page.getByLabel('Player name').fill('Tester');
    await button('Start game').tap();
    await button('Play level').tap();
    await waitForStarts(2);
    assert.notEqual(requests[1], requests[0]);
    await abandon();
    await button('Retry Level').tap();
    assert.equal(requests.length, 2);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.ornament-grab-target').tap();
    await page.waitForFunction(() => document.querySelector('#attempt-clock-label').textContent === 'Medal time left');
    await abandon();
    await button('Back to Map').tap();
    await waitForStarts(3);
    assert.equal(requests.length, 2, 'returning to the Atlas reuses the title buffer');
    await button('Play level').tap();
    await waitForStarts(4);
    assert.equal(requests.length, 3);
    assert.notEqual(requests[2], requests[1]);
    assert.notEqual(requests[2], requests[0]);

    const { starts, fades } = await page.evaluate(() => window.recordings);
    assert.equal(starts[2], starts[0]);
    assert.ok(starts.every((duration) => duration > 18), 'started recorded buffers');
    assert.equal(fades.length, 3);
    assert.ok(fades.every((duration) => duration > 0.25 && duration <= 0.3 + 1e-6));
  }, [fixedMusicRoll]);
});

async function installChargeClock(page) {
  await page.addInitScript(() => {
    // Control hold time without changing RAF or the physics clock.
    window.chargeTime = 0;
    performance.now = () => window.chargeTime;
  });
}

async function advanceCharge(page, milliseconds) {
  await page.evaluate((duration) => { window.chargeTime += duration; }, milliseconds);
}

async function touchInput(page) {
  const session = await page.context().newCDPSession(page);
  return (type, touchPoints = []) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
}

test('first mouse and touch releases play the snap, hits play on contact, and reset stops the cues', async () => {
  await withBrowserPage(async (page, url) => {
    await installChargeClock(page);
    await page.addInitScript(() => {
      const AudioContext = window.AudioContext;
      window.audioCalls = [];
      const track = (node, cue) => {
        const start = node.start.bind(node);
        const stop = node.stop.bind(node);
        node.start = (time) => {
          if (!node.loop) window.audioCalls.push(cue);
          start(time);
        };
        node.stop = (...args) => {
          if (!node.loop && args.length === 0) window.audioCalls.push('cut');
          stop(...args);
        };
        return node;
      };
      window.AudioContext = class extends AudioContext {
        constructor() {
          super();
          window.audioCalls.push('context');
        }
        createBufferSource() { return track(super.createBufferSource(), 'snap'); }
        createOscillator() { return track(super.createOscillator(), 'tone'); }
      };
      let callback;
      let frame = 0;
      window.requestAnimationFrame = (next) => { callback = next; };
      window.advanceFrame = () => callback(frame++ * 1000 / 60);
    });

    for (const phone of [false, true]) {
      await page.setViewportSize(phone ? { width: 390, height: 844 } : { width: 1000, height: 800 });
      await page.goto(url);
      // Leave audio locked so the first mouse or touch shot exercises unlock and launch together.
      await page.context().clearCookies();
      await page.evaluate(() => {
        const file = { id: 'audio-test', name: 'Tester', score: 0, best: 0 };
        document.cookie = 'ornament_save_v2_%2F_1=' + encodeURIComponent(JSON.stringify(file)) + '; Path=/';
        document.querySelector('#play').click();
        document.querySelector('.file-slot').click();
        document.querySelector('#free-play').click();
      });
      const grab = await page.evaluate(async () => {
        const fx = document.querySelector('#effects');
        if (fx.getAttribute('aria-pressed') === 'true') fx.click();
        await import('/ornament-render-probe.js');
        window.advanceFrame();
        const { x, y } = window.ornamentFrame.readyPoint;
        return { x: Math.round(x), y: Math.round(y) };
      });
      const calls = () => page.evaluate(() => window.audioCalls);
      assert.deepEqual(await calls(), []);

      const touch = await touchInput(page);
      if (phone) {
        await touch('touchStart', [grab]);
      } else {
        await page.mouse.move(grab.x, grab.y);
        await page.mouse.down();
      }
      await advanceCharge(page, 1000);
      assert.deepEqual(await calls(), phone ? [] : ['context']);
      if (phone) await touch('touchEnd');
      else await page.mouse.up();
      await page.waitForFunction(() => window.audioCalls.includes('snap'), undefined, { polling: 10 });
      assert.deepEqual(await calls(), ['context', 'snap', 'tone']);

      const atContact = await page.evaluate(() => {
        for (let count = 0; count < 120 && window.ornamentHits.length === 0; count += 1) {
          window.advanceFrame();
        }
        const result = [window.ornamentHits.length, ...window.audioCalls];
        document.querySelector('#reset').click();
        window.advanceFrame();
        return result;
      });
      assert.deepEqual(atContact, [1, 'context', 'snap', 'tone', 'tone', 'tone']);
      const afterReset = await calls();
      assert.ok(afterReset.includes('cut'));
      assert.ok(afterReset.slice(5).every((call) => call === 'cut'));

      await page.locator('#game-menu-toggle').evaluate((button) => button.click());
      const sound = page.getByRole('button', { name: 'Sound', exact: true });
      await sound.evaluate((button) => button.click());
      assert.equal(await sound.getAttribute('aria-pressed'), 'false');
      const mutedStatus = await page.evaluate(() => {
        window.launchPreset();
        for (let count = 0; count < 120 && window.ornamentHits.length < 2; count += 1) {
          window.advanceFrame();
        }
        return document.querySelector('#round-status').textContent;
      });
      assert.equal(mutedStatus, 'Tree hit');
      assert.deepEqual(await calls(), afterReset);
    }
  }, [renderProbe]);
});

test('a real shot cuts through the recorded soundtrack', async (t) => {
  await withBrowserPage(async (page, url) => {
    await page.route('**/audio/music/*.mp3', (route) => route.continue({
      url: new URL('/audio/music/hitslab-christmas-christmas-music-634313.mp3', url).href,
    }));
    await page.addInitScript(() => {
      const AudioContext = window.AudioContext;
      const mix = { blocks: [], cues: [], trackDuration: 0 };
      window.gameMix = mix;
      const meterModule = URL.createObjectURL(new Blob([`
        class StemMeter extends AudioWorkletProcessor {
          musicEnergy = 0;
          effectsEnergy = 0;
          count = 0;
          process([channels]) {
            if (channels.length < 2) return true;
            const energy = (samples) => samples.reduce((sum, sample) => sum + sample ** 2, 0);
            this.musicEnergy += energy(channels[0]);
            this.effectsEnergy += energy(channels[1]);
            this.count += channels[0].length;
            if (this.count >= 1024) {
              this.port.postMessage({
                time: (currentFrame + channels[0].length) / sampleRate,
                music: Math.sqrt(this.musicEnergy / this.count),
                effects: Math.sqrt(this.effectsEnergy / this.count),
              });
              this.musicEnergy = this.effectsEnergy = this.count = 0;
            }
            return true;
          }
        }
        registerProcessor('stem-meter', StemMeter);
      `], { type: 'text/javascript' }));
      window.AudioContext = class extends AudioContext {
        constructor() {
          super();
          this.stems = this.createChannelMerger(2);
          // Sample the real output signals on separate channels without changing the audible mix.
          this.audioWorklet.addModule(meterModule).then(() => {
            const meter = new AudioWorkletNode(this, 'stem-meter');
            meter.port.onmessage = ({ data }) => mix.blocks.push(data);
            this.stems.connect(meter).connect(this.destination);
          });
        }
        createGain() {
          const gain = super.createGain();
          const connect = gain.connect.bind(gain);
          const ramp = gain.gain.linearRampToValueAtTime.bind(gain.gain);
          let cue = false;
          gain.gain.linearRampToValueAtTime = (...args) => {
            cue = true;
            return ramp(...args);
          };
          gain.connect = (node) => {
            if (node === this.destination) connect(this.stems, 0, cue ? 1 : 0);
            return connect(node);
          };
          return gain;
        }
        trackStart(source) {
          const start = source.start.bind(source);
          source.start = (when, offset) => {
            if (source.loop) {
              mix.trackDuration = source.buffer.duration;
              start(when, 85);
            } else {
              mix.cues.push(when);
              start(when, offset);
            }
          };
          return source;
        }
        createBufferSource() { return this.trackStart(super.createBufferSource()); }
        createOscillator() { return this.trackStart(super.createOscillator()); }
      };
    });

    await page.setViewportSize({ width: 640, height: 480 });
    await page.goto(url);
    await page.getByRole('button', { name: 'Music', exact: true }).click();
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await page.getByRole('button', { name: 'Slot 1, New game' }).click();
    await page.getByLabel('Player name').fill('Tester');
    await page.getByRole('button', { name: 'Start game' }).click();
    await page.getByRole('button', { name: 'Play level', exact: true }).click();
    await page.getByRole('button', { name: 'Game menu' }).click();
    await page.getByRole('button', { name: 'Music', exact: true }).click();
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.gameMix.blocks.at(-1)?.music > 0.019);
    assert.ok(await page.evaluate(() => window.gameMix.trackDuration > 18), 'recorded track decoded');
    await page.getByRole('region', { name: 'Playfield' }).press('Enter');
    await page.waitForFunction(() => {
      const { blocks, cues } = window.gameMix;
      return cues.length >= 4 && blocks.at(-1)?.time > cues[2] + 0.2;
    });
    const musicPeak = await page.evaluate(() =>
      window.gameMix.blocks.reduce((peak, block) => Math.max(peak, block.music), 0));
    assert.ok(musicPeak < 0.091, `hot recording was trimmed (peak RMS ${musicPeak.toFixed(3)})`);
    const blocksByCue = await page.evaluate(() => {
      const { blocks, cues } = window.gameMix;
      return [cues[0], cues[2]].map((time) =>
        blocks.filter((block) => block.time >= time && block.time < time + 0.1));
    });
    for (const [name, blocks] of [['launch', blocksByCue[0]], ['impact', blocksByCue[1]]]) {
      const strongest = blocks.reduce((peak, block) => block.effects > peak.effects ? block : peak);
      t.diagnostic(`${name}: effects RMS ${strongest.effects.toFixed(3)}, music RMS ${strongest.music.toFixed(3)}`);
      assert.ok(blocks.some(({ music }) => music > 0.005), `recorded music plays during the ${name}`);
      assert.ok(strongest.effects > Math.max(0.12, strongest.music * 1.2), `${name} is distinct over the music`);
    }
  });
});

test('the game still launches when Web Audio is unavailable', async () => {
  await withBrowserPage(async (page, url) => {
    await page.addInitScript(() => {
      window.AudioContext = undefined;
      window.webkitAudioContext = undefined;
    });
    await page.goto(url);
    await page.getByRole('button', { name: 'Play', exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Music', exact: true }).count(), 0);
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await createTestFile(page);
    await page.getByRole('button', { name: 'Game menu' }).click();
    assert.equal(await page.getByRole('button', { name: 'Sound', exact: true }).count(), 0);
    assert.equal(await page.getByRole('button', { name: 'Music', exact: true }).count(), 0);
    assert.ok(await page.evaluate(() => window.launchPreset()));
    await page.locator('#round-status').getByText('Tree hit', { exact: true }).waitFor();
  });
});

test('rapid secondary contacts share a cooldown without swallowing the main impact', async () => {
  await withBrowserPage(async (page, url) => {
    const testUrl = new URL('sound-test', url).href;
    await page.route(testUrl, (route) => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><button>Enable audio</button>',
    }));
    await page.goto(testUrl);
    await page.evaluate(async () => {
      const AudioContext = window.AudioContext;
      window.AudioContext = class extends AudioContext {
        constructor() {
          super();
          window.audioContext = this;
        }
        createOscillator() {
          window.tones += 1;
          return super.createOscillator();
        }
      };
      const { createSoundEffects } = await import('/src/sound-effects.js');
      window.sound = createSoundEffects();
      window.tones = 0;
      document.querySelector('button').addEventListener('click', window.sound.unlock);
    });
    await page.getByRole('button').click();
    await page.waitForFunction(() => window.audioContext?.state === 'running');
    const tones = await page.evaluate(() => {
      const bounce = { source: 'ornament', target: 'ground', speed: 5 };
      const tree = { source: 'projectile', target: 'tree', speed: 22 };
      for (let count = 0; count < 10; count += 1) window.sound.impact(bounce);
      window.sound.impact(tree);
      window.sound.impact(tree);
      window.sound.impact(bounce);
      window.sound.dispose();
      return window.tones;
    });
    assert.equal(tones, 3);
  });
});

test('mute and reset cancel the scheduled Santa knockdown voices', async () => {
  await withBrowserPage(async (page, url) => {
    const testUrl = new URL('sound-test', url).href;
    await page.route(testUrl, (route) => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><button>Enable audio</button>',
    }));
    await page.goto(testUrl);
    await page.evaluate(async () => {
      const AudioContext = window.AudioContext;
      window.AudioContext = class extends AudioContext {
        constructor() {
          super();
          window.audioContext = this;
        }
      };
      const { createSoundEffects } = await import('/src/sound-effects.js');
      window.sound = createSoundEffects();
      document.querySelector('button').addEventListener('click', window.sound.unlock);
    });
    await page.getByRole('button').click();
    await page.waitForFunction(() => window.audioContext?.state === 'running');

    const trials = await page.evaluate(() => {
      const audio = window.audioContext;
      const sound = window.sound;
      const sources = [];
      for (const method of ['createBufferSource', 'createOscillator']) {
        const create = audio[method].bind(audio);
        audio[method] = () => {
          const node = create();
          const record = { method, cancelled: false };
          const start = node.start.bind(node);
          const stop = node.stop.bind(node);
          node.start = (time) => {
            record.start = time;
            start(time);
          };
          node.stop = (...args) => {
            if (args.length === 0) record.cancelled = true;
            stop(...args);
          };
          sources.push(record);
          return node;
        };
      }

      const hit = { source: 'projectile', target: 'santa', speed: 22 };
      sound.impact(hit);
      sound.setEnabled(false);
      const muted = sources.splice(0);
      sound.impact(hit);
      const whileMuted = sources.splice(0);
      sound.setEnabled(true);
      sound.impact(hit);
      sound.reset();
      const reset = sources.splice(0);
      sound.dispose();
      return { muted, whileMuted, reset };
    });

    assert.deepEqual(trials.whileMuted, []);
    for (const voices of [trials.muted, trials.reset]) {
      assert.deepEqual(voices.map(({ method }) => method), [
        'createBufferSource', 'createOscillator', 'createOscillator',
      ]);
      assert.ok(voices[1].start - voices[0].start >= 0.28);
      assert.ok(voices[2].start > voices[1].start);
      assert.ok(voices.every(({ cancelled }) => cancelled));
    }
  });
});

test('disposing from an impact subscriber leaves zero pending animation frames', async () => {
  await withBrowserPage(async (page, url) => {
    const testUrl = new URL('runtime-test', url).href;
    await page.route(testUrl, (route) => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><div id="viewport" style="width: 400px; height: 300px"></div>',
    }));
    await page.goto(testUrl);

    const result = await page.evaluate(async () => {
      const { createRuntime } = await import('/src/runtime.js');
      const { testVelocity } = await import('/src/layout.js');

      const pending = new Map();
      let nextFrameId = 0;
      window.requestAnimationFrame = (callback) => {
        const id = ++nextFrameId;
        pending.set(id, callback);
        return id;
      };
      window.cancelAnimationFrame = (id) => pending.delete(id);

      const viewport = document.querySelector('#viewport');
      const runtime = createRuntime({ viewport, onRoundState() {} });
      if (!runtime) throw new Error('The lifecycle test requires WebGL 2');

      let impacts = 0;
      runtime.onImpact(() => {
        impacts += 1;
        runtime.dispose();
      });

      const launched = runtime.launch({ velocity: testVelocity });
      for (let frame = 0; frame < 120 && impacts === 0 && pending.size > 0; frame += 1) {
        const [id, callback] = pending.entries().next().value;
        pending.delete(id);
        callback(frame * 1000 / 60);
      }

      return {
        launched,
        impacts,
        pendingFrames: pending.size,
        canvasRemoved: viewport.querySelector('canvas') === null,
      };
    });

    assert.equal(result.launched, true);
    assert.equal(result.impacts, 1);
    assert.equal(result.pendingFrames, 0);
    assert.equal(result.canvasRemoved, true);
  });
});

test('short taps, Escape, a second finger, and browser cancellation leave the ornament loaded', async () => {
  await withBrowserPage(async (page, url) => {
    await installChargeClock(page);
    await openPlayfield(page, url);
    await page.evaluate(() => import('/ornament-render-probe.js'));
    await page.waitForFunction(() => window.ornamentFrame);
    const { readyPoint: grab, worldPosition: origin, models } = await page.evaluate(() => window.ornamentFrame);
    const draw = page.locator('.draw-readout');
    const reset = page.getByRole('button', { name: 'Reset' });
    const touch = await touchInput(page);
    const startMouse = async () => {
      await page.mouse.move(grab.x, grab.y);
      await page.mouse.down();
    };
    const waitForCharge = async () => {
      await advanceCharge(page, 500);
      await draw.getByText('Draw 50%').waitFor();
    };
    const assertCancelled = async () => {
      await draw.waitFor({ state: 'hidden' });
      await page.waitForFunction((ready) => {
        const { aimSight, aimHeading, worldPosition } = window.ornamentFrame;
        return !aimSight && !aimHeading && worldPosition.every((value, index) => value === ready[index]);
      }, origin);
      assert.equal(await page.evaluate(() => window.ornamentShots.length), 0);
      await page.locator('#round-status').getByText(/^Ready/).waitFor();
    };

    await page.mouse.click(grab.x, grab.y);
    await assertCancelled();

    for (const cancel of [
      () => page.keyboard.press('Escape'),
      () => page.evaluate(() => window.dispatchEvent(new Event('blur'))),
    ]) {
      await startMouse();
      await waitForCharge();
      await cancel();
      await page.mouse.up();
      await assertCancelled();
    }

    await touch('touchStart', [grab]);
    await waitForCharge();
    await touch('touchCancel');
    await assertCancelled();

    await touch('touchStart', [{ ...grab, id: 1 }]);
    await waitForCharge();
    await touch('touchStart', [{ ...grab, id: 1 }, { x: grab.x - 55, y: grab.y, id: 2 }]);
    await touch('touchEnd');
    await assertCancelled();
    assert.deepEqual(await page.evaluate(() => window.ornamentFrame.models), models);

    await touch('touchStart', [grab]);
    await waitForCharge();
    await page.getByRole('button', { name: 'Game menu' }).press('Enter');
    await reset.press('Enter');
    await touch('touchEnd');
    await assertCancelled();
    assert.notDeepEqual(await page.evaluate(() => window.ornamentFrame.models), models);
    assert.equal(await page.locator('#chaos-score-value').textContent(), '000000');
  }, [renderProbe]);
});

const renderProbe = {
  name: 'test-ornament-render-probe',
  resolveId(id) {
    if (id === '/ornament-render-probe.js' || id === '/ornament-projectile-probe.js') return id;
  },
  load(id) {
    if (id === '/ornament-projectile-probe.js') return `
      import { Body, Box, Cylinder, Plane, Sphere, World } from 'cannon-es';
      import { frostyShape, groundY, presents, treeZ } from '/src/layout.js';

      window.ornamentShots = [];
      const collisionTargets = new WeakMap();
      const snowmanHeads = new WeakMap();
      const wornHats = new WeakSet();
      const { halfWidth, halfHeight } = frostyShape.hat;
      const addBody = World.prototype.addBody;
      World.prototype.addBody = function (body) {
        const result = addBody.call(this, body);
        const shape = body.shapes[0];
        const { x, y, z } = body.position;
        if (body.type === Body.KINEMATIC) {
          if (shape instanceof Box && shape.halfExtents.x === halfWidth &&
              shape.halfExtents.y === halfHeight && shape.halfExtents.z === halfWidth) {
            wornHats.add(body);
          } else if (body.shapes.length === frostyShape.body.length && body.shapes.every((part, index) =>
            part instanceof Sphere && part.radius === frostyShape.body[index].radius &&
            body.shapeOffsets[index].y === frostyShape.body[index].y)) {
            snowmanHeads.set(body, body.shapes.at(-1));
          }
        }
        // Identify layout bodies while they are still at their starting positions.
        if (shape instanceof Box) {
          const index = presents.findIndex((gift) => x === gift.x && z === gift.z && y === groundY + gift.height / 2);
          if (index !== -1) collisionTargets.set(body, { target: 'present', index });
        } else if (shape instanceof Cylinder && body.mass === 0 && x === 0 && y === 0 && z === treeZ) {
          collisionTargets.set(body, { target: 'trunk' });
        }
        if (shape instanceof Sphere && body.velocity.lengthSquared() > 0) {
          const shot = {
            position: body.position.clone(),
            velocity: body.velocity.clone(),
            mass: body.mass,
            speed: body.velocity.length(),
            bodyCount: this.bodies.length,
            uniqueBodyCount: new Set(this.bodies).size,
            constraintCount: this.constraints.length,
            collisionListeners: this.bodies.map((entry) => entry._listeners?.collide?.length ?? 0),
            grounded: false,
            firstCollision: null,
            presentContacts: [],
            snowmanContacts: [],
            get verticalSpeed() { return body.velocity.y; },
            get active() { return body.world !== null; },
            redirect(position, velocity) {
              body.position.copy(position);
              body.velocity.copy(velocity);
              body.aabbNeedsUpdate = true;
            },
          };
          body.addEventListener('collide', ({ body: target, contact }) => {
            const head = snowmanHeads.get(target);
            if (wornHats.has(target)) shot.snowmanContacts.push('hat');
            else if (head) shot.snowmanContacts.push(contact.si === head || contact.sj === head ? 'head' : 'torso');
            if (target.shapes[0] instanceof Plane) {
              shot.grounded = true;
              shot.firstCollision ??= { target: 'snow' };
            } else {
              const hit = collisionTargets.get(target);
              if (hit?.target === 'present') shot.presentContacts.push({ index: hit.index, grounded: shot.grounded });
              shot.firstCollision ??= hit ?? { target: 'other' };
            }
          });
          window.ornamentShots.push(shot);
        }
        return result;
      };
    `;

    if (id !== '/ornament-render-probe.js') return;
    return `
      import '/ornament-projectile-probe.js';
      import { Color, PerspectiveCamera, Scene, Vector3 } from 'three';
      import { projectileRadius, slingshot, treeZ } from '/src/layout.js';
      export { BloomEffect, NormalPass } from 'postprocessing';
      export { Scene };

      window.ornamentHits = [];
      const reportedAttachments = new Set();
      const framedCamera = new PerspectiveCamera();
      const sparkColor = new Color();

      Scene.prototype.onBeforeRender = (renderer, scene, camera) => {
        const projectile = scene.getObjectByName('launcher-projectile');
        if (!projectile) return;
        const canvas = renderer.domElement.getBoundingClientRect();
        const toScreen = (position) => {
          position.project(camera);
          return {
            x: canvas.left + (position.x + 1) * canvas.width / 2,
            y: canvas.top + (1 - position.y) * canvas.height / 2,
          };
        };
        const worldPosition = projectile.getWorldPosition(new Vector3());
        const fired = scene.getObjectsByProperty('name', 'fired-projectile');
        const attachments = fired.filter((model) => model.parent !== scene);
        for (const model of attachments) {
          if (reportedAttachments.has(model.uuid)) continue;
          reportedAttachments.add(model.uuid);
          window.ornamentHits.push(model.getWorldPosition(new Vector3()).y);
        }
        const attached = attachments.at(-1);
        const readyPoint = toScreen(worldPosition.clone());
        const bands = scene.getObjectsByProperty('name', 'slingshot-band');
        const bandEndErrors = bands.map((strap, index) => {
          const end = strap.localToWorld(new Vector3(0, -0.5, 0));
          const offset = new Vector3(
            Math.sign(slingshot.anchors[index].x) * projectileRadius * 0.64,
            -projectileRadius * 0.38,
            projectileRadius * 0.48,
          ).applyAxisAngle(new Vector3(0, 1, 0), slingshot.yaw);
          const expected = projectile.getWorldPosition(new Vector3()).add(offset);
          return end.distanceTo(expected);
        });
        const fallingBauble = scene.getObjectByName('tree-decoration-17');
        const gift = scene.getObjectByName('present-0');
        const sight = scene.getObjectByName('aim-sight');
        const endpoint = scene.getObjectByName('aim-endpoint');
        const geometryBuffer = sight?.geometry.getAttribute('instanceStart').data.array;
        const aimSight = sight?.visible ? {
          segment: Array.from(geometryBuffer.slice(0, 6)),
          opacity: sight.material.opacity,
          width: sight.material.linewidth,
        } : null;
        const decorations = fallingBauble.parent.children.filter(({ name }) => name.startsWith('tree-decoration-'));
        const position = new Vector3();
        framedCamera.copy(camera).updateProjectionMatrix();
        const projectionShift = Math.hypot(...[8, 9].map((index) =>
          camera.projectionMatrix.elements[index] - framedCamera.projectionMatrix.elements[index]));
        const frost = scene.getObjectByName('frosty');
        const topHat = scene.getObjectByName('frosty-top-hat');
        const rescuer = scene.getObjectByName('frosty-rescuer');
        window.frostyFrame = {
          position: frost?.visible ? frost.position.toArray() : null,
          hat: topHat?.visible ? topHat.position.toArray() : null,
          rescuer: Boolean(rescuer?.visible),
          frozen: Boolean(frost?.visible && frost.children[0].children[0].material.color.getHex() === 0x7cd7ff),
        };
        const positionOf = (model) => model?.visible ? model.position.toArray() : null;
        const hatUp = (hat) => hat ? new Vector3(0, 1, 0).applyQuaternion(hat.quaternion).y : null;
        const helperHat = scene.getObjectByName('frosty-rescuer-top-hat');
        window.snowmanHats = {
          frostyUp: hatUp(topHat),
          brimBelowCrown: topHat ? (
            topHat.getObjectByName('hat-brim').getWorldPosition(new Vector3()).y <
              topHat.getObjectByName('hat-crown').getWorldPosition(new Vector3()).y
          ) : false,
          rescuerUp: hatUp(helperHat),
          rescuerHat: positionOf(helperHat),
          rescuer: positionOf(rescuer),
          replacementHat: positionOf(scene.getObjectByName('frosty-rescuer-2-top-hat')),
          replacement: positionOf(scene.getObjectByName('frosty-rescuer-2')),
        };
        window.ornamentFrame = {
          readyPoint,
          aimSight,
          aimEndpoint: endpoint?.visible ? {
            center: toScreen(endpoint.position.clone()),
            worldPosition: endpoint.position.toArray(),
            size: endpoint.material.size,
            onTop: !endpoint.material.depthTest && endpoint.material.transparent &&
              endpoint.renderOrder > sight.renderOrder,
            matchesArc: endpoint.position.equals(new Vector3().fromArray(geometryBuffer,
              sight.geometry.instanceCount * 6 - 3)),
          } : null,
          aimHeading: scene.getObjectByName('aim-heading')?.visible
            ? scene.getObjectByName('aim-heading').position.toArray()
            : null,
          bandEndErrors,
          z: projectile.position.z,
          localPosition: projectile.position.toArray(),
          worldPosition: projectile.getWorldPosition(new Vector3()).toArray(),
          parentId: projectile.parent.uuid,
          firedCount: fired.length,
          attachmentCount: attachments.length,
          looseFiredPositions: fired.filter((model) => model.parent === scene).map((model) => model.position.toArray()),
          attachedPoint: attached && toScreen(attached.getWorldPosition(new Vector3())),
          attached: attached && {
            parentId: attached.parent.uuid,
            parentName: attached.parent.name,
            parentTilt: attached.parent.rotation.x,
            localPosition: attached.position.toArray(),
            worldPosition: attached.getWorldPosition(new Vector3()).toArray(),
          },
          baubleY: fallingBauble.position.y,
          decorationPositions: decorations.map((ornament) => ornament.getWorldPosition(position).toArray()),
          hangerVisible: fallingBauble.getObjectByName('hanger').visible,
          giftTilt: 2 * Math.hypot(gift.quaternion.x, gift.quaternion.z),
          giftVisible: gift.visible,
          santaVisible: scene.getObjectByName('santa').visible,
          santaLean: scene.getObjectByName('santa-pose').rotation.x,
          santaHeadTurn: scene.getObjectByName('santa-head').rotation.y,
          santaGiftCount: [18, 19, 20].filter((index) => scene.getObjectByName('present-' + index).visible).length,
          santaOrnamentCount: fallingBauble.parent.children
            .filter(({ name, visible }) => visible && name.startsWith('santa-decoration-')).length,
          giftToys: scene.children.filter(({ name }) => name.startsWith('gift-toy-'))
            .map(({ position, userData }) => ({ position: position.toArray(), restHeight: userData.restHeight })),
          giftFragments: scene.getObjectByName('gift-wrapper-fragments').children.filter(({ visible }) => visible).length,
          projectionShift,
          celebrating: scene.getObjectByName('celebration-sparks').visible,
          celebrationSize: scene.getObjectByName('celebration-sparks').material.size,
          celebrationPoint: scene.getObjectByName('celebration-sparks').position.toArray(),
          giftPulse: scene.getObjectByName('gift-opening-pulse').visible,
          superBaubleBursts: scene.getObjectsByProperty('name', 'super-bauble-sparks')
            .filter(({ visible }) => visible).map(({ position }) => position.toArray()),
          sparkBursts: scene.getObjectsByProperty('name', 'impact-sparks').filter(({ visible }) => visible)
            .map(({ position, geometry, material }) => {
              const count = geometry.drawRange.count;
              const colors = geometry.getAttribute('color');
              const palette = new Set();
              for (let index = 0; index < count; index += 1) {
                palette.add(sparkColor.fromBufferAttribute(colors, index).getHex());
              }
              return {
                point: position.toArray(), count, palette: [...palette].sort((a, b) => a - b),
                size: material.size, depthTest: material.depthTest, intensity: material.color.r,
              };
            }),
          models: projectile.children.filter(({ isGroup, visible }) => isGroup && visible)
            .map(({ name, uuid }) => ({ name, uuid })),
        };
      };
    `;
  },
};

test('mouse and touch sweep power independently of aim, preview the shot, and hit low at full power', async (t) => {
  await withBrowserPage(async (page, url) => {
    await installChargeClock(page);
    for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
      const phone = viewport.width < 500;
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: phone ? 'reduce' : 'no-preference' });
      await openPlayfield(page, url);
      await page.evaluate(() => import('/ornament-render-probe.js'));
      await page.waitForFunction(() => window.ornamentFrame);
      const { readyPoint, worldPosition: origin } = await page.evaluate(() => window.ornamentFrame);
      const reset = page.getByRole('button', { name: 'Reset' });
      const status = page.locator('#round-status');
      const canvas = await page.locator('canvas').boundingBox();
      const touch = await touchInput(page);
      const grab = { x: Math.round(readyPoint.x), y: Math.round(readyPoint.y) };
      const start = async () => {
        if (phone) await touch('touchStart', [grab]);
        else {
          await page.mouse.move(grab.x, grab.y);
          await page.mouse.down();
        }
      };
      const move = (end) => phone ? touch('touchMove', [end]) : page.mouse.move(end.x, end.y);
      const release = () => phone ? touch('touchEnd') : page.mouse.up();
      const waitForDraw = (percent) => page.getByText(`Draw ${percent}%`, { exact: true }).waitFor();
      const latestShot = () => page.evaluate(() => window.ornamentShots.at(-1));
      const resetRound = async () => {
        await page.getByRole('button', { name: 'Game menu' }).click();
        await reset.click();
      };

      await start();
      await advanceCharge(page, 125);
      await waitForDraw(13);
      await release();
      assert.ok(Math.abs((await latestShot()).speed - 11.25) < 1e-6, 'a short hold fires a light shot');
      await resetRound();

      await start();
      await advanceCharge(page, 500);
      await waitForDraw(50);
      const half = await page.evaluate(() => window.ornamentFrame);
      assert.ok(half.aimHeading);
      assert.ok(Math.abs(half.worldPosition[1] - origin[1]) < 1e-9);
      await release();
      const halfShot = await latestShot();
      assert.ok(Math.abs(halfShot.speed - 45) < 1e-6);
      assert.equal(halfShot.velocity.y, 0);
      await resetRound();

      await start();
      await advanceCharge(page, 500);
      await waitForDraw(50);
      await advanceCharge(page, 500);
      await waitForDraw(100);
      const full = await page.evaluate(() => window.ornamentFrame);
      assert.deepEqual(full.aimHeading, half.aimHeading);
      assert.ok(full.bandEndErrors.every((error) => error < 1e-6));
      assert.ok(Math.abs(full.worldPosition[1] - origin[1]) < 1e-9);
      assert.ok(Math.abs(Math.hypot(...full.worldPosition.map((value, index) => value - origin[index])) - maxPull) < 1e-6);
      assert.equal(full.aimSight.opacity, phone ? 0.65 : 0.9);
      assert.equal(full.aimSight.width, 2.5);
      await release();
      const { position, velocity, speed } = await latestShot();
      assert.ok(Math.abs(speed - 90) < 1e-6);
      assert.equal(velocity.y, 0);
      assert.ok(Math.abs(velocity.x - halfShot.velocity.x * 2) < 1e-6);
      assert.ok(Math.abs(velocity.z - halfShot.velocity.z * 2) < 1e-6);
      const [x, y, z, nextX, nextY, nextZ] = full.aimSight.segment;
      assert.ok(Math.hypot(x - position.x, y - position.y, z - position.z) < 1e-5);
      assert.ok(Math.hypot(nextX - x - velocity.x * 0.05, nextY - y - velocity.y * 0.05,
        nextZ - z - velocity.z * 0.05) < 0.02);
      await status.getByText('Tree hit', { exact: true }).waitFor();
      await page.waitForFunction(() => window.ornamentHits.length === 1 && window.ornamentFrame.aimSight === null);
      const { attached, hitHeight } = await page.evaluate(() => ({
        attached: window.ornamentFrame.attached, hitHeight: window.ornamentHits[0],
      }));
      assert.match(attached?.parentName ?? '', /^tree-branch-[01]$/);
      // The attached ornament can already be moving with the tier on the first rendered frame.
      assert.ok(hitHeight < 3.5, `full-power level shot struck too high at ${hitHeight}`);
      t.diagnostic(`${phone ? 'Touch' : 'Mouse'} full-power level shot hit at y=${hitHeight.toFixed(2)}.`);

      await resetRound();
      await start();
      await advanceCharge(page, 1000);
      await waitForDraw(100);
      await advanceCharge(page, 500);
      await waitForDraw(50);
      await page.waitForFunction((half) => {
        const { worldPosition, aimSight } = window.ornamentFrame;
        return aimSight?.segment.every((coordinate, index) => coordinate === half.aimSight.segment[index]) &&
          worldPosition.every((coordinate, index) => coordinate === half.worldPosition[index]);
      }, half);
      await advanceCharge(page, 500);
      await waitForDraw(0);
      await page.waitForFunction(() => {
        const { aimHeading, aimSight, aimEndpoint } = window.ornamentFrame;
        return aimHeading && !aimSight && !aimEndpoint;
      });
      await release();
      await status.getByText(/^Ready/).waitFor();
      assert.equal(await page.evaluate(() => window.ornamentShots.length), 3, 'releasing at zero leaves the ornament loaded');

      await start();
      await advanceCharge(page, 2500);
      await waitForDraw(50);
      await advanceCharge(page, 500);
      await waitForDraw(100);
      await move({ x: Math.round(canvas.x) - 8, y: grab.y - 45 });
      await page.waitForFunction((level) => window.ornamentFrame.aimHeading?.[1] > level + 0.1, full.aimHeading[1]);
      await release();
      const steered = await latestShot();
      assert.equal(await page.evaluate(() => window.ornamentShots.length), 4, 'release outside fires exactly once');
      assert.ok(Math.abs(steered.speed - 90) < 1e-6);
      assert.ok(steered.velocity.y > 0 && steered.velocity.x < velocity.x);
      await status.getByText(/^Missed\./).waitFor();

      await resetRound();
      await start();
      await advanceCharge(page, 3750);
      await waitForDraw(25);
      const falling = await page.evaluate(() => window.ornamentFrame);
      assert.equal(await page.getByRole('meter', { name: 'Draw' }).evaluate((meter) => meter.value), 25);
      await release();
      const descendingShot = await latestShot();
      assert.ok(Math.abs(descendingShot.speed - 22.5) < 1e-6);
      const [startX, startY, startZ, endX, endY, endZ] = falling.aimSight.segment;
      const { position: startPosition, velocity: shotVelocity } = descendingShot;
      assert.ok(Math.hypot(startX - startPosition.x, startY - startPosition.y, startZ - startPosition.z) < 1e-5);
      assert.ok(Math.hypot(endX - startX - shotVelocity.x * 0.05, endY - startY - shotVelocity.y * 0.05,
        endZ - startZ - shotVelocity.z * 0.05) < 0.02);
    }
  }, [renderProbe]);
});

test('the preset scores its chain reaction and replays two complete rounds without duplicate bodies or listeners', async () => {
  const lateReindeerCrossing = {
    name: 'test-late-reindeer-crossing',
    enforce: 'pre',
    resolveId(id) {
      if (id === './reindeer-crossing.js') return '\0test-late-reindeer-crossing';
    },
    load(id) {
      if (id !== '\0test-late-reindeer-crossing') return;
      // Use the late end of the crossing's delay range so the replay ends before it starts.
      return `
        import { createReindeerCrossing as createCrossing } from '/src/reindeer-crossing.js';
        export function createReindeerCrossing(options) {
          return createCrossing({ ...options, random: () => 0.99 });
        }
      `;
    },
  };
  await withBrowserPage(async (page, url) => {
    await page.addInitScript(() => {
      // Keep random character visits outside this fixture's body-count checkpoints.
      const random = Math.random;
      Math.random = () => 0.5 + random() / 2;
      const addEventListener = EventTarget.prototype.addEventListener;
      window.controlBindings = [];
      EventTarget.prototype.addEventListener = function (type, listener, options) {
        if ((this === window && type === 'blur') ||
            (this instanceof Element && this.matches('#reset, #viewport canvas, .ornament-grab-target') &&
             (type === 'click' || type.startsWith('pointer') || type === 'lostpointercapture'))) {
          window.controlBindings.push(type);
        }
        return addEventListener.call(this, type, listener, options);
      };

      let callback;
      let frame = -1;
      window.requestAnimationFrame = (next) => { callback = next; };
      window.advanceFrame = (steps = 1) => callback((frame += steps) * 1000 / 60);
    });
    await openPlayfield(page, url);
    const result = await page.evaluate(async () => {
      await import('/ornament-render-probe.js');
      const status = document.querySelector('#round-status');
      const reset = document.querySelector('#reset');
      const scoreValue = document.querySelector('#chaos-score-value');
      const score = () => scoreValue.textContent;
      const fliers = () => [...document.querySelectorAll('.score-flights > span')];
      const points = (label) => Number(label.textContent.split('+').at(-1).replaceAll(',', ''));
      const distanceToScoreEdge = (label) => {
        const from = label.getBoundingClientRect();
        const to = scoreValue.getBoundingClientRect();
        return Math.hypot(from.x + from.width / 2 - to.x - to.width / 2, from.top - to.bottom);
      };
      const advance = (frames) => {
        // Batch up to four fixed steps within the runtime's catch-up limit.
        for (let frame = 0; frame < frames; frame += 4) {
          window.advanceFrame(Math.min(4, frames - frame));
        }
      };
      window.advanceFrame();
      const ready = window.ornamentFrame;
      const bindings = [...window.controlBindings];

      window.launchPreset();
      window.advanceFrame();
      const flightStatus = status.textContent;
      const flightScore = score();
      reset.click();
      advance(90);
      const afterAbortedFlight = {
        status: status.textContent,
        score: score(),
        position: window.ornamentFrame.worldPosition,
      };

      window.launchPreset();
      let flightFrames = 0;
      let maxDecorationDrift = 0;
      for (let frame = 0; frame < 120 && status.textContent !== 'Tree hit'; frame += 1) {
        window.advanceFrame();
        if (status.textContent !== 'In flight') continue;
        flightFrames += 1;
        window.ornamentFrame.decorationPositions.forEach(([x, y, z], index) => {
          const [readyX, readyY, readyZ] = ready.decorationPositions[index];
          maxDecorationDrift = Math.max(maxDecorationDrift, Math.hypot(x - readyX, y - readyY, z - readyZ));
        });
      }
      const hit = window.ornamentFrame;
      const hitStatus = status.textContent;
      const hitScore = score();
      const hitFliers = fliers();
      const launchAward = hitFliers[0];
      const launchDistance = distanceToScoreEdge(launchAward);
      for (let frame = 0; frame < 5; frame += 1) window.advanceFrame();
      const swaying = window.ornamentFrame;
      const scoreBeforeArrival = score();

      const chainAwards = [];
      const comboLabels = [];
      const arrivalMismatches = [];
      const scoreOverlapFrames = [];
      let firstArrivalScore;
      let lastFlightDistance;
      let afterCollision;
      let before = fliers();
      for (let frame = 0; frame < 190; frame += 1) {
        const beforeScore = Number(score());
        window.advanceFrame();
        const after = fliers();
        const hud = scoreValue.getBoundingClientRect();
        if (after.some((label) => {
          const bounds = label.getBoundingClientRect();
          return bounds.left < hud.right && bounds.right > hud.left &&
            bounds.top < hud.bottom && bounds.bottom > hud.top;
        })) scoreOverlapFrames.push(frame);
        if (after.includes(launchAward)) lastFlightDistance = distanceToScoreEdge(launchAward);
        const delta = Number(score()) - beforeScore;
        if (delta > 0) firstArrivalScore ??= score();
        const arrived = before.filter((label) => !after.includes(label)).reduce((sum, label) => sum + points(label), 0);
        if (delta !== arrived) arrivalMismatches.push({ frame, delta, arrived });
        chainAwards.push(...after.filter((label) => !before.includes(label)).map(points));
        comboLabels.push(...after.filter((label) => !before.includes(label) && label.matches('.combo-award'))
          .map((label) => label.textContent));
        before = after;
        if (frame === 59) afterCollision = window.ornamentFrame;
      }
      const chainScore = score();
      advance(90);
      const afterRepeatContacts = score();
      advance(260);
      const settledScore = score();
      advance(30);
      const restingScore = score();

      const scoreBeforeSecondLaunch = Number(score());
      const canRelaunch = window.launchPreset();
      for (let frame = 0; frame < 120 && status.textContent === 'In flight'; frame += 1) {
        window.advanceFrame();
      }
      const secondHit = window.ornamentFrame;
      const secondHitAward = fliers().map(points);
      const secondHitScoreDelta = Number(score()) - scoreBeforeSecondLaunch;
      advance(30);
      const afterSecondHit = window.ornamentFrame;

      reset.click();
      window.advanceFrame();
      const resetFrame = window.ornamentFrame;
      const resetStatus = status.textContent;
      const resetScore = score();

      window.launchPreset();
      for (let frame = 0; frame < 120 && status.textContent !== 'Tree hit'; frame += 1) {
        window.advanceFrame();
      }
      const replay = window.ornamentFrame;
      advance(420);
      const replayScore = score();
      reset.click();
      window.advanceFrame();

      return { ready, hit, hitStatus, swaying, resetFrame, resetStatus,
        afterCollision, flightFrames, maxDecorationDrift, canRelaunch, secondHit, secondHitScoreDelta, afterSecondHit, replay,
        flightStatus, flightScore, afterAbortedFlight, hitScore, hitAwards: hitFliers.map(points),
        launchDistance, lastFlightDistance, scoreBeforeArrival, firstArrivalScore, chainAwards, arrivalMismatches,
        chainScore, afterRepeatContacts, secondHitAward, comboLabels, scoreOverlapFrames,
        settledScore, restingScore, resetScore, replayScore, finalScore: score(),
        finalStatus: status.textContent, finalPosition: window.ornamentFrame.worldPosition,
        bindings, finalBindings: window.controlBindings, launches: window.ornamentShots };
    });

    assert.equal(result.ready.decorationPositions.length, 21);
    assert.ok(result.flightFrames >= 9);
    assert.ok(result.maxDecorationDrift <= 1e-6, `A decoration moved ${result.maxDecorationDrift} before impact`);
    assert.equal(result.hitStatus, 'Tree hit');
    assert.deepEqual(result.hit.worldPosition, result.ready.worldPosition);
    assert.ok(result.canRelaunch);
    assert.equal(result.secondHit.attachmentCount, 1);
    assert.equal(result.secondHit.firedCount, 2);
    assert.equal(result.secondHit.looseFiredPositions.length, 1);
    assert.ok(result.afterSecondHit.looseFiredPositions[0][1] < result.secondHit.looseFiredPositions[0][1]);
    assert.deepEqual(result.secondHitAward, [5000]);
    assert.equal(result.secondHitScoreDelta, 0);
    assert.equal(result.resetFrame.firedCount, 0);
    assert.notEqual(result.hit.attached.parentId, result.ready.parentId);
    assert.equal(result.hit.attached.parentName, 'tree-branch-2');
    assert.equal(result.swaying.attached.parentId, result.hit.attached.parentId);
    assert.deepEqual(result.swaying.attached.localPosition, result.hit.attached.localPosition);
    assert.ok(Math.abs(result.swaying.attached.parentTilt - result.hit.attached.parentTilt) > 0.001);
    assert.notDeepEqual(result.swaying.attached.worldPosition, result.hit.attached.worldPosition);
    assert.equal(result.afterCollision.hangerVisible, false);
    assert.ok(result.afterCollision.baubleY < 1);
    assert.match(result.resetStatus, /^Ready/);
    assert.equal(result.resetFrame.parentId, result.ready.parentId);
    assert.deepEqual(result.resetFrame.worldPosition, result.ready.worldPosition);
    assert.equal(result.resetFrame.hangerVisible, true);
    assert.deepEqual(result.resetFrame.decorationPositions, result.ready.decorationPositions);
    assert.equal(result.resetFrame.giftTilt, 0);
    assert.equal(result.replay.attached.parentId, result.hit.attached.parentId);
    assert.equal(result.replay.attached.parentTilt, result.hit.attached.parentTilt);
    assert.deepEqual(result.replay.attached.worldPosition, result.hit.attached.worldPosition);
    assert.equal(result.flightStatus, 'In flight');
    assert.equal(result.flightScore, '000000');
    assert.match(result.afterAbortedFlight.status, /^Ready/);
    assert.equal(result.afterAbortedFlight.score, '000000');
    assert.deepEqual(result.afterAbortedFlight.position, result.ready.worldPosition);
    assert.deepEqual(result.hitAwards, [10_000, 5000, 5000, 5000, 5000, 5000]);
    assert.deepEqual(result.chainAwards.sort((a, b) => a - b), [1000, 1000, 1000, 1000, 1000, 5000]);
    assert.deepEqual(result.comboLabels, ['Combo +5,000']);
    assert.ok(result.launchDistance > 100 && result.lastFlightDistance < 25);
    assert.deepEqual(result.arrivalMismatches, []);
    assert.deepEqual(result.scoreOverlapFrames, []);
    assert.deepEqual([result.hitScore, result.scoreBeforeArrival, result.firstArrivalScore, result.chainScore,
      result.settledScore], ['000000', '000000', '010000', '045000', '045000']);
    assert.equal(result.afterRepeatContacts, result.settledScore);
    assert.equal(result.restingScore, result.settledScore);
    assert.equal(result.resetScore, '000000');
    assert.equal(result.replayScore, result.settledScore);
    assert.equal(result.finalScore, '000000');
    assert.match(result.finalStatus, /^Ready/);
    assert.deepEqual(result.finalPosition, result.ready.worldPosition);

    assert.equal(result.bindings.length, 8);
    assert.equal(result.bindings.filter((type) => type === 'blur').length, 2);
    assert.deepEqual(result.finalBindings, result.bindings);
    assert.equal(result.launches.length, 4);
    const [aborted, first, consecutive, replay] = result.launches;
    const presetMagnitude = Math.hypot(testVelocity.x, testVelocity.y, testVelocity.z);
    for (const { speed, velocity } of result.launches) {
      assert.ok(Math.abs(speed - 60) < 1e-9);
      for (const axis of ['x', 'y', 'z']) {
        assert.ok(Math.abs(velocity[axis] / speed - testVelocity[axis] / presetMagnitude) < 1e-9);
      }
    }
    assert.equal(consecutive.bodyCount, first.bodyCount + 1);
    assert.ok(consecutive.constraintCount < first.constraintCount);
    for (const launch of [aborted, first, replay]) {
      const expectedBodies = 3 + treeLayers.length + decorations.length + presents.length + sideTrees.length;
      assert.equal(launch.bodyCount, expectedBodies);
      assert.equal(launch.uniqueBodyCount, expectedBodies);
      assert.equal(launch.constraintCount, treeLayers.length + decorations.length);
      assert.ok(launch.collisionListeners.every((count) => count === 0 || count === 1));
      assert.equal(launch.collisionListeners.filter((count) => count === 1).length,
        1 + decorations.length + presents.length);
    }
  }, [renderProbe, lateReindeerCrossing]);
});

test('the standard combo survives a two-second stall after impact at a 283 ms FX-on cadence', async () => {
  await withBrowserPage(async (page, url) => {
    await page.setViewportSize({ width: 800, height: 450 });
    await page.addInitScript(() => {
      let callback;
      let timestamp = 0;
      window.requestAnimationFrame = (next) => { callback = next; };
      window.advanceSlowFrame = (milliseconds = 283) => callback(timestamp += milliseconds);
    });
    await openPlayfield(page, url);

    const result = await page.evaluate(() => {
      const reset = document.querySelector('#reset');
      const score = document.querySelector('#chaos-score-value');
      const status = document.querySelector('#round-status');
      const notice = document.querySelector('#miss-penalty');
      const effects = document.querySelector('#effects');
      effects.click();
      effects.click(); // Pin FX on to isolate the scoring replay from auto tuning.
      const fxOn = effects.getAttribute('aria-pressed') === 'true';
      const rounds = [];
      const scoreTraces = [];
      const overlapFrames = [];
      const arrivalMismatches = [];
      let stalls = 0;
      const awards = () => [...document.querySelectorAll('.score-flights > span')];
      window.advanceSlowFrame();
      for (let replay = 0; replay < 2; replay += 1) {
        const initialScore = score.textContent;
        window.launchPreset();
        const combos = new Set();
        const scoreTrace = [];
        let stalled = false;
        for (let frame = 0; frame < 80; frame += 1) {
          const before = awards();
          const beforeScore = Number(score.textContent);
          const stall = replay === 1 && !stalled && status.textContent === 'Tree hit';
          if (stall) {
            stalls += 1;
            stalled = true;
          }
          window.advanceSlowFrame(stall ? 2000 : 283);
          const landed = before.filter((label) => !label.isConnected)
            .reduce((sum, label) => sum + Number(label.textContent.split('+').at(-1).replaceAll(',', '')), 0);
          if (Number(score.textContent) - beforeScore !== landed) arrivalMismatches.push({ replay, frame });
          const digits = score.getBoundingClientRect();
          if (notice.hidden && awards().some((label) => {
            const bounds = label.getBoundingClientRect();
            return bounds.left < digits.right && bounds.right > digits.left &&
              bounds.top < digits.bottom && bounds.bottom > digits.top;
          })) overlapFrames.push({ replay, frame });
          document.querySelectorAll('.combo-award').forEach((label) => combos.add(label));
          scoreTrace.push(score.textContent);
        }
        scoreTraces.push(scoreTrace);
        rounds.push({
          initialScore,
          settledScore: score.textContent,
          combos: [...combos].map((label) => label.textContent),
          pending: document.querySelectorAll('.score-flights > span').length,
        });
        reset.click();
      }
      return { fxOn, rounds, scoreTraces, stalls, overlapFrames, arrivalMismatches };
    });
    assert.equal(result.fxOn, true);
    assert.equal(result.stalls, 1);
    assert.deepEqual(result.rounds, Array.from({ length: 2 }, () => ({
      initialScore: '000000', settledScore: '045000', combos: ['Combo +5,000'], pending: 0,
    })));
    assert.deepEqual(result.scoreTraces[0], result.scoreTraces[1]);
    assert.deepEqual(result.overlapFrames, []);
    assert.deepEqual(result.arrivalMismatches, []);
  });
});

test('the FX control adds localized bloom and unsupported HDR uses the direct render path', async () => {
  await withBrowserPage(async (page, url) => {
    await page.addInitScript(() => {
      let callback;
      window.requestAnimationFrame = (next) => { callback = next; };
      window.advanceFrame = (time = 0) => callback(time);
      if (location.search === '?without-hdr') {
        const getExtension = WebGL2RenderingContext.prototype.getExtension;
        WebGL2RenderingContext.prototype.getExtension = function (name) {
          return name === 'EXT_color_buffer_float' ? null : getExtension.call(this, name);
        };
      }
    });
    await openPlayfield(page, url);
    const menu = page.getByRole('button', { name: 'Game menu' });
    await menu.click();
    const toggle = page.getByRole('button', { name: 'Enhanced effects' });
    assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
    const { changed, area } = await page.evaluate(async () => {
      const { BloomEffect } = await import('/ornament-render-probe.js');
      const source = document.querySelector('#viewport canvas');
      const canvas = document.createElement('canvas');
      canvas.width = source.width;
      canvas.height = source.height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      const sample = () => {
        window.advanceFrame();
        context.drawImage(source, 0, 0);
        return context.getImageData(0, 0, canvas.width, canvas.height).data;
      };
      const enabled = sample();
      // Isolate the halo from whole-frame tone mapping and antialiasing.
      const updateBloom = BloomEffect.prototype.update;
      BloomEffect.prototype.update = function (...args) {
        this.intensity = 0;
        updateBloom.apply(this, args);
      };
      const withoutGlow = sample();

      let changed = 0;
      for (let index = 0; index < enabled.length; index += 4) {
        if (Math.abs(enabled[index] - withoutGlow[index]) > 1 ||
            Math.abs(enabled[index + 1] - withoutGlow[index + 1]) > 1 ||
            Math.abs(enabled[index + 2] - withoutGlow[index + 2]) > 1) changed += 1;
      }
      return { changed, area: canvas.width * canvas.height };
    });
    assert.ok(changed > 0 && changed < area * 0.02, `glow affected ${changed} of ${area} pixels`);
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-pressed'), 'false');

    await openPlayfield(page, new URL('?without-hdr', url).href);
    const exit = page.getByRole('button', { name: 'Exit to main menu' });
    const reset = page.getByRole('button', { name: 'Reset' });
    assert.equal(await exit.isVisible(), false);
    await menu.press('Enter');
    await page.keyboard.press('Tab');
    assert.equal(await reset.evaluate((button) => button === document.activeElement), true);
    assert.equal(await toggle.isVisible(), false);
    const sound = page.getByRole('button', { name: 'Sound', exact: true });
    await page.keyboard.press('Tab');
    assert.equal(await sound.evaluate((button) => button === document.activeElement), true);
    await page.keyboard.press('Tab');
    const music = page.getByRole('button', { name: 'Music', exact: true });
    assert.equal(await music.evaluate((button) => button === document.activeElement), true);
    await page.keyboard.press('Tab');
    assert.equal(await exit.evaluate((button) => button === document.activeElement), true);
    assert.ok(await page.evaluate(() => window.launchPreset()));
    const result = await page.evaluate(() => {
      for (let frame = 0; frame < 220; frame += 4) {
        window.advanceFrame(frame * 1000 / 60);
      }
      return {
        status: document.querySelector('#round-status').textContent,
        score: document.querySelector('#chaos-score-value').textContent,
      };
    });
    assert.deepEqual(result, { status: 'Tree hit', score: '045000' });
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#game-menu-toggle').getAttribute('aria-expanded'), 'false');
    assert.equal(await exit.isVisible(), false);
    const slot = page.getByRole('button', { name: 'Slot 1, Tester', exact: true });
    assert.ok(await slot.evaluate((button) => button === document.activeElement));
  }, [renderProbe]);
});

test('simultaneous score labels have room to read on desktop and phone', async () => {
  await withBrowserPage(async (page, url) => {
    await page.addInitScript(() => {
      // This check uses CSS bounds, so keep the software WebGL workload small between navigations.
      Object.defineProperty(window, 'devicePixelRatio', { value: 0.25 });
      let callback;
      let frame = -1;
      window.requestAnimationFrame = (next) => { callback = next; };
      window.advanceFrame = () => callback(++frame * 1000 / 60);
    });

    for (const [width, height, reducedMotion] of [
      [1280, 800, 'no-preference'], [390, 844, 'no-preference'], [390, 844, 'reduce'],
    ]) {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion });
      await openPlayfield(page, url);
      const result = await page.evaluate(async () => {
        await document.fonts.load('13px "Press Start 2P"');
        const status = document.querySelector('#round-status');
        window.launchPreset();
        for (let frame = 0; frame < 120 && status.textContent === 'In flight'; frame += 1) {
          window.advanceFrame();
        }
        const layer = document.querySelector('.score-flights');
        const labels = [...layer.children];
        const initialTransforms = labels.map((label) => label.style.transform);
        const overlapFrames = [];
        let stationary = true;
        for (let frame = 0; frame <= 60; frame += 1) {
          const bounds = [...layer.children].map((label) => label.getBoundingClientRect());
          if (bounds.some((a, index) => bounds.slice(0, index).some((b) =>
            a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top))) {
            overlapFrames.push(frame);
          }
          stationary &&= labels.every((label, index) =>
            !label.isConnected || label.style.transform === initialTransforms[index]);
          window.advanceFrame();
        }
        return { firstBurst: labels.length, overlapFrames, stationary };
      });
      assert.equal(result.firstBurst, 6);
      assert.deepEqual(result.overlapFrames, [], `${width} × ${height}, ${reducedMotion}`);
      assert.equal(result.stationary, reducedMotion === 'reduce');
    }
  });
});

test('composer MSAA uses the active depth format and falls back when sample lists do not overlap', async () => {
  await withBrowserPage(async (phone, url) => {
    const desktop = await phone.context().browser().newPage({ viewport: { width: 1000, height: 800 } });
    try {
      await desktop.addInitScript(() => {
        let callback;
        window.requestAnimationFrame = (next) => { callback = next; };
        window.depthSamplesRequested = [];
        window.advanceFrame = () => callback(0);
        const context = WebGL2RenderingContext.prototype;
        const getSamples = context.getInternalformatParameter;
        context.getInternalformatParameter = function (target, format, pname) {
          if (target === this.RENDERBUFFER && pname === this.SAMPLES) {
            if (format === this.RGBA16F) {
              return new Int32Array(location.search === '?disjoint-msaa' ? [2] : [4, 2]);
            }
            if (format === this.DEPTH_COMPONENT24) return new Int32Array([2]);
            if (format === this.DEPTH_COMPONENT32F) return new Int32Array([4]);
          }
          return getSamples.call(this, target, format, pname);
        };
        const allocate = context.renderbufferStorageMultisample;
        context.renderbufferStorageMultisample = function (target, samples, format, width, height) {
          if ([this.RGBA16F, this.DEPTH_COMPONENT24, this.DEPTH_COMPONENT32F].includes(format)) {
            window.depthSamplesRequested.push([format, samples]);
          }
          return allocate.call(this, target, samples, format, width, height);
        };
      });
      const read = () => desktop.evaluate(() => {
        window.depthSamplesRequested.length = 0;
        window.advanceFrame();
        const gl = document.querySelector('canvas').getContext('webgl2');
        const requested = new Map(window.depthSamplesRequested);
        return {
          color: requested.get(gl.RGBA16F),
          depth24: requested.get(gl.DEPTH_COMPONENT24),
          depth32: requested.get(gl.DEPTH_COMPONENT32F),
          error: gl.getError(),
        };
      });
      await openPlayfield(desktop, url, { waitUntil: 'domcontentloaded' });
      assert.deepEqual(await read(), { color: 4, depth24: undefined, depth32: 4, error: 0 });
      await desktop.emulateMedia({ reducedMotion: 'reduce' });
      assert.deepEqual(await read(), { color: 2, depth24: 2, depth32: undefined, error: 0 });
      await desktop.emulateMedia({ reducedMotion: 'no-preference' });
      await openPlayfield(desktop, new URL('?disjoint-msaa', url).href, { waitUntil: 'domcontentloaded' });
      assert.deepEqual(await read(), { color: undefined, depth24: undefined, depth32: undefined, error: 0 });
    } finally {
      await desktop.close();
    }
  });
});

test('particle softening follows FX and desktop occlusion stays within its texture budget', async () => {
  await withBrowserPage(async (phone, url) => {
    const desktop = await phone.context().browser().newPage({ viewport: { width: 1000, height: 800 } });
    async function init(page, withoutHdr = false) {
      await openPlayfield(page, new URL(withoutHdr ? '?reduced-hdr' : '/', url).href, { waitUntil: 'domcontentloaded' });
      await page.evaluate(async () => {
        const { NormalPass, Scene } = await import('/ornament-render-probe.js');
        let normalSize = null;
        let snowStrength;
        const renderNormal = NormalPass.prototype.render;
        NormalPass.prototype.render = function (...args) {
          normalSize = [this.resolution.width, this.resolution.height];
          return renderNormal.apply(this, args);
        };
        const beforeRender = Scene.prototype.onBeforeRender;
        Scene.prototype.onBeforeRender = function (renderer, scene, camera) {
          const snow = scene.getObjectByName('snowfall');
          if (snow && !snowStrength) {
            const compile = snow.material.onBeforeCompile;
            snow.material.onBeforeCompile = (shader) => {
              compile(shader);
              snowStrength = shader.uniforms.particleSoftening;
            };
          }
          beforeRender(renderer, scene, camera);
        };
        window.readEffects = () => {
          normalSize = null;
          window.advanceFrame();
          const gl = document.querySelector('canvas').getContext('webgl2');
          return { normalSize, snow: snowStrength?.value, glError: gl.getError() };
        };
      });
    }
    for (const page of [desktop, phone]) {
      await page.addInitScript(() => {
        let callback;
        window.requestAnimationFrame = (next) => { callback = next; };
        let now = 0;
        window.advanceFrame = (elapsed = 0) => callback(now += elapsed);
        if (location.search === '?reduced-hdr') {
          const getExtension = WebGL2RenderingContext.prototype.getExtension;
          WebGL2RenderingContext.prototype.getExtension = function (name) {
            return name === 'EXT_color_buffer_float' ? null : getExtension.call(this, name);
          };
        }
      });
    }
    const read = (page) => page.evaluate(() => window.readEffects());
    try {
      await init(desktop);
      const ready = await read(desktop);
      assert.equal(ready.glError, 0);
      assert.equal(ready.snow, 0.62);
      assert.equal(Math.max(...ready.normalSize), 256);
      await desktop.evaluate(() => document.querySelector('#reset').click());
      assert.deepEqual(await read(desktop), ready);

      await desktop.emulateMedia({ reducedMotion: 'reduce' });
      assert.deepEqual(await read(desktop), { normalSize: null, snow: 0, glError: 0 });
      await desktop.emulateMedia({ reducedMotion: 'no-preference' });
      assert.deepEqual(await read(desktop), ready);
      await desktop.evaluate(() => {
        for (let frame = 0; frame < 28; frame += 1) window.advanceFrame(60);
      });
      assert.deepEqual(await read(desktop), { normalSize: null, snow: 0.62, glError: 0 });
      await desktop.evaluate(() => document.querySelector('#effects').click());
      assert.deepEqual(await read(desktop), { normalSize: null, snow: 0, glError: 0 });
      await desktop.evaluate(() => document.querySelector('#effects').click());
      assert.deepEqual(await read(desktop), { normalSize: null, snow: 0.62, glError: 0 });
      await desktop.evaluate(() => document.querySelector('#tune-performance').click());
      assert.deepEqual(await read(desktop), ready);

      await init(desktop, true);
      assert.deepEqual(await read(desktop), { normalSize: null, snow: 0, glError: 0 });
      for (const viewport of [{ width: 1000, height: 800 }, { width: 320, height: 640 }, { width: 320, height: 200 }]) {
        await phone.setViewportSize(viewport);
        await init(phone);
        assert.deepEqual(await read(phone), { normalSize: null, snow: 0.62, glError: 0 });
      }
    } finally {
      await desktop.close();
    }
  }, [renderProbe]);
});

test('performance tuning steps down, remembers the result and respects manual FX', async () => {
  await withBrowserPage(async (page, url) => {
    await page.setViewportSize({ width: 280, height: 200 });
    await page.addInitScript(() => {
      Object.defineProperty(window, 'devicePixelRatio', { value: 2 });
      let callback;
      let now = 0;
      window.requestAnimationFrame = (next) => { callback = next; };
      window.advancePerformance = (elapsed, count) => {
        for (let frame = 0; frame < count; frame += 1) callback(now += elapsed);
      };
    });
    const key = 'ornament-catapult:performance:v1:/';
    const menu = page.getByRole('button', { name: 'Game menu' });
    const tune = page.getByRole('button', { name: 'Tune performance' });
    const advance = (elapsed, count) => page.evaluate(([ms, count]) => window.advancePerformance(ms, count),
      [elapsed, count]);
    const getQuality = () => page.evaluate((key) => {
      const canvas = document.querySelector('#viewport canvas');
      return {
        ratio: Math.round(canvas.width / canvas.clientWidth * 100) / 100,
        effects: document.querySelector('#effects').getAttribute('aria-pressed') === 'true',
        saved: localStorage.getItem(key),
      };
    }, key);

    await openPlayfield(page, url);
    assert.deepEqual(await getQuality(), { ratio: 2, effects: true, saved: null });
    await advance(16, 42);
    await advance(2100, 1);
    await advance(16, 95);
    assert.deepEqual(await getQuality(), { ratio: 2, effects: true, saved: '0' });
    await advance(60, 29);
    assert.deepEqual(await getQuality(), { ratio: 1, effects: true, saved: '0' });
    await advance(60, 27);
    assert.deepEqual(await getQuality(), { ratio: 1, effects: false, saved: '0' });
    await advance(16, 100);
    assert.deepEqual(await getQuality(), { ratio: 1, effects: false, saved: '3' });

    await page.reload();
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await page.getByRole('button', { name: 'Slot 1, Tester', exact: true }).click();
    await page.getByRole('button', { name: 'Free Play', exact: true }).click();
    assert.deepEqual(await getQuality(), { ratio: 1, effects: false, saved: '3' });

    await menu.press('Enter');
    await page.getByRole('button', { name: 'Enhanced effects' }).press('Enter');
    await advance(60, 95);
    assert.deepEqual(await getQuality(), { ratio: 1, effects: true, saved: '3' });
    await tune.press('Enter');
    assert.equal(await menu.getAttribute('aria-expanded'), 'false');
    assert.equal(await menu.evaluate((button) => button === document.activeElement), true);
    assert.deepEqual(await getQuality(), { ratio: 2, effects: true, saved: '3' });
    await advance(60, 115);
    assert.deepEqual(await getQuality(), { ratio: 0.75, effects: false, saved: '4' });
  });
});

test('impact sparks follow the preset chain reaction and clear on reset', async (t) => {
  const christmasPalette = [0x24d26b, 0x3995ff, 0xcad7ea, 0xff365a, 0xffc83c];
  const views = [
    { width: 1000, height: 800, reducedMotion: 'no-preference' },
    { width: 320, height: 640, reducedMotion: 'reduce' },
  ];
  for (const { width, height, reducedMotion } of views) {
    await t.test(`${width} × ${height}, ${reducedMotion}`, async () => {
      await withBrowserPage(async (page, url) => {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({ reducedMotion });
        await page.addInitScript(() => {
          let callback;
          let frame = -1;
          window.requestAnimationFrame = (next) => { callback = next; };
          window.advanceFrame = (steps = 1) => callback((frame += steps) * 1000 / 60);
        });
        await openPlayfield(page, url);
        await page.evaluate(async () => {
          const effects = document.querySelector('#effects');
          effects.click();
          effects.click(); // Keep bloom on during the batched-frame spark cleanup.
          await import('/ornament-render-probe.js');
          window.advanceFrame();
        });

        const ready = await page.evaluate(() => window.ornamentFrame);
        assert.ok(await page.evaluate(() => window.launchPreset()));

        const { hit, afterSwell, preHitBursts, secondaryBursts, expired } = await page.evaluate(() => {
          let preHitBursts = 0;
          const status = document.querySelector('#round-status');
          for (let frame = 0; frame < 120 && status.textContent !== 'Tree hit'; frame += 1) {
            window.advanceFrame();
            if (status.textContent === 'In flight') preHitBursts += window.ornamentFrame.sparkBursts.length;
          }
          const hit = window.ornamentFrame;
          const secondaryBursts = [];
          let afterSwell;
          for (let frame = 0; frame < 120; frame += 1) {
            window.advanceFrame();
            if (frame === 11) afterSwell = window.ornamentFrame;
            secondaryBursts.push(...window.ornamentFrame.sparkBursts);
          }
          // Repeated bounces can emit sparks after the scoring contacts.
          for (let batch = 0; batch < 40; batch += 1) window.advanceFrame(4);
          return { hit, afterSwell, preHitBursts, secondaryBursts, expired: window.ornamentFrame };
        });

        assert.equal(ready.sparkBursts.length, 0);
        assert.equal(ready.celebrating, false);
        assert.equal(preHitBursts, 0);
        assert.equal(hit.sparkBursts.length, 1);
        assert.equal(hit.celebrating, reducedMotion === 'no-preference');
        if (reducedMotion === 'no-preference') {
          assert.equal(afterSwell.celebrating, true);
          assert.ok(afterSwell.celebrationSize > hit.celebrationSize * 1.25);
        }
        const primary = hit.sparkBursts[0];
        assert.ok(Math.hypot(...primary.point.map((value, axis) => value - hit.attached.worldPosition[axis])) < 0.35);
        const landing = secondaryBursts.find(({ count, point }) => count < primary.count && Math.abs(point[1]) < 0.01);
        assert.ok(landing);
        assert.equal(primary.depthTest, true);
        assert.equal(landing.depthTest, false);
        for (const burst of [primary, landing]) {
          assert.deepEqual(burst.palette, christmasPalette);
          assert.ok(burst.size > 1.16, 'preset bursts exceed the previous maximum point size');
          assert.ok(burst.count >= 20 && burst.count <= 64);
        }
        assert.equal(expired.sparkBursts.length, 0);
        assert.equal(expired.celebrating, false);
        assert.equal(expired.projectionShift, 0);

        if (reducedMotion === 'reduce') assert.equal(hit.projectionShift, 0);
        else assert.ok(hit.projectionShift > 0 && hit.projectionShift <= 0.02);

        const replay = () => page.evaluate(() => {
          document.querySelector('#reset').click();
          window.launchPreset();
          const status = document.querySelector('#round-status');
          for (let frame = 0; frame < 120 && status.textContent === 'In flight'; frame += 1) {
            window.advanceFrame();
          }
          return { ...window.ornamentFrame, status: status.textContent };
        });
        const reset = () => page.evaluate(() => {
          document.querySelector('#reset').click();
          window.advanceFrame();
          return window.ornamentFrame;
        });

        if (reducedMotion === 'no-preference') {
          const activeAccent = await replay();
          assert.equal(activeAccent.celebrating, true);
          assert.ok(activeAccent.projectionShift > 0);
          assert.equal(await page.locator('.score-flights > span').count(), 6);
          const cleared = await reset();
          assert.equal(cleared.celebrating, false);
          assert.equal(cleared.sparkBursts.length, 0);
          assert.equal(cleared.projectionShift, 0);
          assert.equal(await page.locator('.score-flights > span').count(), 0);
          assert.equal(await page.locator('#chaos-score-value').textContent(), '000000');

          assert.equal((await replay()).celebrating, true);
          const menu = page.getByRole('button', { name: 'Game menu' });
          await menu.press('Space');
          const toggle = page.getByRole('button', { name: 'Enhanced effects' });
          await page.keyboard.press('Tab');
          await page.keyboard.press('Tab');
          assert.equal(await toggle.evaluate((button) => button === document.activeElement), true);
          await page.keyboard.press('Space');
          assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
          const activeAfterToggle = await page.evaluate(() => {
            window.advanceFrame();
            return window.ornamentFrame.celebrating;
          });
          assert.equal(activeAfterToggle, false);
          const disabled = await replay();
          assert.equal(disabled.status, 'Tree hit');
          assert.equal(disabled.celebrating, false);
          assert.equal(disabled.sparkBursts.length, 1);
          assert.equal(await page.locator('#chaos-score-value').textContent(), '000000');
          assert.equal(await page.locator('.score-flights > span').count(), 6);

          await menu.click();
          assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
          await toggle.click();
          assert.equal((await replay()).celebrating, true);
          await page.emulateMedia({ reducedMotion: 'reduce' });
          const muted = await page.evaluate(() => {
            window.advanceFrame();
            return window.ornamentFrame;
          });
          assert.equal(muted.projectionShift, 0);
          assert.equal(muted.celebrating, false);
          assert.equal(muted.sparkBursts.length, 1);
        } else {
          assert.equal((await replay()).celebrating, false);
          const stationary = await page.evaluate(() => {
            const flier = document.querySelector('.score-flights > span');
            const start = flier.style.transform;
            window.advanceFrame(4);
            return start === flier.style.transform;
          });
          assert.ok(stationary);
          assert.equal((await reset()).sparkBursts.length, 0);
        }
      }, [renderProbe]);
    });
  }
});

test('combo glow and gift pulses leave an immediate second aim readable at desktop and compact sizes', async (t) => {
  await withBrowserPage(async (page, url) => {
    await installChargeClock(page);
    await page.addInitScript(() => {
      let callback;
      let frame = 0;
      window.requestAnimationFrame = (next) => { callback = next; };
      window.advanceFrame = () => callback(frame++ * 1000 / 60);
    });
    const touch = await touchInput(page);
    for (const [width, height] of [[1000, 800], [320, 640], [320, 200]]) {
      await t.test(`${width} × ${height}`, async () => {
        const phone = width === 320;
        await page.setViewportSize({ width, height });
        await openPlayfield(page, url);
        await page.evaluate(async () => {
          await import('/ornament-render-probe.js');
          window.advanceFrame();
          window.launchPreset();
          for (let step = 0; step < 30 && !window.ornamentFrame.celebrating; step += 1) window.advanceFrame();
        });
        const start = async () => {
          const { readyPoint: { x, y } } = await page.evaluate(() => window.ornamentFrame);
          if (phone) await touch('touchStart', [{ x, y }]);
          else {
            await page.mouse.move(x, y);
            await page.mouse.down();
          }
          return { x, y };
        };
        const end = () => phone ? touch('touchEnd') : page.mouse.up();
        const firstHit = await page.evaluate(() => window.ornamentFrame);
        assert.equal(firstHit.celebrating, true);
        assert.ok(await page.locator('.score-flights > span').count() > 0);
        await start();
        await advanceCharge(page, 500);
        const secondAim = await page.evaluate(() => {
          for (let step = 0; step < 6; step += 1) window.advanceFrame();
          return window.ornamentFrame;
        });
        assert.ok(secondAim.aimEndpoint?.onTop && secondAim.aimEndpoint.matchesArc);
        assert.equal(secondAim.aimSight.width, 2.5);
        assert.ok(secondAim.sparkBursts[0].intensity > firstHit.sparkBursts[0].intensity);

        await page.keyboard.press('Escape');
        await end();
        await page.evaluate(() => { document.querySelector('#reset').click(); window.advanceFrame(); });
        const { x, y } = await start();
        const canvas = await page.locator('canvas').boundingBox();
        const scale = Math.max(200, Math.min(canvas.width, canvas.height)) / 774;
        const towardGift = { x: x - 35 * scale, y: y + 17 * scale };
        if (phone) await touch('touchMove', [towardGift]);
        else await page.mouse.move(towardGift.x, towardGift.y);
        await advanceCharge(page, 290);
        await end();
        const gift = await page.evaluate(() => {
          for (let step = 0; step < 65 && !window.ornamentFrame.giftToys.length; step += 1) window.advanceFrame();
          return window.ornamentFrame;
        });
        assert.equal(gift.giftToys.length, 1);
        assert.equal(gift.giftPulse, true);
        await page.evaluate(() => { document.querySelector('#effects').click(); window.advanceFrame(); });
        assert.equal(await page.evaluate(() => window.ornamentFrame.giftPulse), false);
      });
    }
  }, [renderProbe]);
});

test('fresh rounds have a direct mouse shot to each of the 18 gifts and the trunk', async () => {
  // Hold time in milliseconds, then horizontal and vertical CSS-pixel offsets.
  // Inner boxes use shots that clear the front row or pass through its gaps.
  const giftShots = [
    [290, -35, 17], [350, -19, 27], [350, 35, 28], [290, 55, 8], [350, 61, 21],
    [290, -68, 13], [350, -2, 26], [350, 24, 22], [350, 80, 18], [350, -83, 13],
    [350, 72, 10], [290, -50, 27], [290, 53, 26], [290, 76, 21], [350, -2, 38],
    [350, -26, 38], [350, 89, 21], [230, -75, -28],
  ];
  const trunkShot = [300, 0, -4];
  assert.equal(giftShots.length, presents.length);

  await withBrowserPage(async (page, url) => {
    await installChargeClock(page);
    const fixture = new URL('gift-shot-test', url).href;
    await page.route(fixture, (route) => route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><link rel="stylesheet" href="/src/style.css">
        <div id="viewport" style="width: 958px; height: 774px"></div>`,
    }));
    await page.goto(fixture);
    await page.evaluate(async () => {
      await import('/ornament-projectile-probe.js');
      const { createRuntime } = await import('/src/runtime.js');
      // Render at a lower resolution while keeping the normal CSS-pixel input and camera aspect.
      Object.defineProperty(window, 'devicePixelRatio', { value: 0.25 });
      let nextFrame;
      let frame = 0;
      window.requestAnimationFrame = (callback) => { nextFrame = callback; };
      const runtime = createRuntime({ viewport: document.querySelector('#viewport'), onRoundState() {} });
      if (!runtime) throw new Error('The gift shot test requires WebGL 2');
      runtime.setEnhancedEffects(false);
      let firstImpact;
      runtime.onImpact((impact) => { firstImpact ??= impact; });
      window.resetGiftRound = () => {
        firstImpact = undefined;
        window.ornamentShots.length = 0;
        runtime.reset();
        nextFrame(frame++ * 1000 / 60);
      };
      window.giftShotContacts = () => {
        const [shot] = window.ornamentShots;
        for (let step = 0; step < 90 && !(shot?.firstCollision && firstImpact); step += 1) {
          nextFrame(frame++ * 1000 / 60);
        }
        return { collision: shot?.firstCollision, impact: firstImpact };
      };
    });

    for (const [index, [hold, dx, dy]] of [...giftShots, trunkShot].entries()) {
      await page.evaluate(() => window.resetGiftRound());
      const grab = await page.locator('.ornament-grab-target').boundingBox();
      const x = Math.round(grab.x + grab.width / 2);
      const y = Math.round(grab.y + grab.height / 2);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y + dy);
      await advanceCharge(page, hold);
      await page.mouse.up();

      const { collision, impact } = await page.evaluate(() => window.giftShotContacts());
      if (index < giftShots.length) {
        assert.deepEqual(collision, { target: 'present', index }, `First collider for gift ${index}`);
        assert.equal(impact?.target, 'present', `Burst event for gift ${index}`);
        assert.equal(impact.targetIndex, index, `Burst event for gift ${index}`);
      } else {
        assert.deepEqual(collision, { target: 'trunk' }, 'First collider for trunk shot');
        assert.equal(impact?.target, 'tree');
        assert.equal(impact.branchIndex, null);
      }
    }
  }, [renderProbe]);
});

test('a mouse-fired ornament bursts a gift and a later shot knocks its landed toy away', async () => {
  await withBrowserPage(async (page, url) => {
    await installChargeClock(page);
    await page.addInitScript(() => {
      Math.random = () => 0.45;
      let callback;
      let frame = 0;
      window.requestAnimationFrame = (next) => { callback = next; };
      window.advanceFrame = () => callback(frame++ * 1000 / 60);
    });
    await openPlayfield(page, url);
    const { x, y } = await page.evaluate(async () => {
      await import('/ornament-render-probe.js');
      document.querySelector('#effects').click();
      window.advanceFrame();
      return window.ornamentFrame.readyPoint;
    });
    // Quarter charge and aim left of the launch lane.
    await page.mouse.move(Math.round(x), Math.round(y));
    await page.mouse.down();
    await page.mouse.move(Math.round(x) - 30, Math.round(y));
    await advanceCharge(page, 250);
    await page.mouse.up();

    const result = await page.evaluate(() => {
      for (let frame = 0; frame < 150 && window.ornamentFrame.giftVisible; frame += 1) window.advanceFrame();
      function snapshot() {
        const { giftVisible, giftToys, giftFragments } = window.ornamentFrame;
        return { giftVisible, giftToys, giftFragments };
      }
      const burst = snapshot();
      const groundedAtBurst = window.ornamentShots[0].grounded;
      for (let frame = 0; frame < 30; frame += 1) window.advanceFrame();
      const airborne = snapshot();
      for (let frame = 0; frame < 40; frame += 1) window.advanceFrame();
      const landed = snapshot();
      for (let frame = 0; frame < 12; frame += 1) window.advanceFrame();
      const resting = snapshot();
      const [x, y, z] = landed.giftToys[0].position;
      window.launchPreset();
      // Approach from the far side of the toy, clear of the trunk.
      window.ornamentShots[1].redirect({ x: x + 0.6, y, z: z - 0.6 }, { x: -28, y: 0, z: 28 });
      for (let frame = 0; frame < 18; frame += 1) window.advanceFrame();
      const knocked = snapshot();
      document.querySelector('#reset').click();
      window.advanceFrame();
      return { burst, groundedAtBurst, airborne, landed, resting, knocked, reset: snapshot() };
    });

    assert.equal(result.burst.giftVisible, false);
    assert.equal(result.groundedAtBurst, false);
    assert.equal(result.burst.giftFragments, 7);
    assert.equal(result.burst.giftToys.length, 1);
    assert.ok(result.airborne.giftToys[0].position[1] > 1.6);
    assert.equal(result.landed.giftFragments, 0);
    assert.equal(result.landed.giftToys.length, 1);
    const { position: [landX, landY, landZ], restHeight } = result.landed.giftToys[0];
    assert.ok(Math.abs(landY - groundY - restHeight) < 1e-6);
    assert.ok(Math.hypot(landX, landZ - treeZ) <= 4.6 + 1e-6);
    assert.deepEqual(result.resting, result.landed);
    const [knockedX, knockedY, knockedZ] = result.knocked.giftToys[0].position;
    assert.ok(Math.hypot(knockedX - landX, knockedY - landY, knockedZ - landZ) > 0.2);
    assert.deepEqual(result.reset, { giftVisible: true, giftToys: [], giftFragments: 0 });
  }, [renderProbe]);
});

test('leaving a new file before any shot preserves the loaded ornament', async () => {
  await withBrowserPage(async (page, url) => {
    const loadedOrnament = async () => {
      await page.evaluate(() => import('/ornament-render-probe.js'));
      const name = await page.waitForFunction(() => window.ornamentFrame?.models[0]?.name);
      return name.jsonValue();
    };

    await page.goto(url);
    await page.evaluate(() => { Math.random = () => 0; });
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await createTestFile(page);
    assert.equal(await loadedOrnament(), 'Round bauble');
    await page.getByRole('button', { name: 'Game menu' }).click();
    await page.getByRole('button', { name: 'Exit to main menu' }).click();

    await page.reload();
    await page.evaluate(() => { Math.random = () => 0.99; });
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await page.getByRole('button', { name: 'Slot 1, Tester', exact: true }).click();
    await page.getByRole('button', { name: 'Free Play', exact: true }).click();
    assert.equal(await loadedOrnament(), 'Round bauble');
    assert.equal(await page.locator('#chaos-score-value').textContent(), '000000');
  }, [renderProbe]);
});

test('reopening a file restores the damaged clearing and spends the first-tree award only once', async () => {
  await withBrowserPage(async (page, url) => {
    await page.addInitScript(() => {
      let nextFrame;
      let frame = 0;
      window.requestAnimationFrame = (callback) => { nextFrame = callback; };
      window.advanceFrame = () => nextFrame(frame++ * 1000 / 60);
      Math.random = () => 0.5;
    });
    await openPlayfield(page, url);
    await page.getByRole('button', { name: 'Game menu' }).click();
    if (await page.getByRole('button', { name: 'Enhanced effects' }).isVisible()) {
      await page.getByRole('button', { name: 'Enhanced effects' }).click();
    }
    await page.getByRole('button', { name: 'Game menu' }).press('Escape');
    const before = await page.evaluate(async () => {
      await import('/ornament-render-probe.js');
      const { createSaveFiles } = await import('/src/save-files.js');
      const { groundY, presents } = await import('/src/layout.js');
      window.advanceFrame();
      window.launchPreset();
      const { x, z, height } = presents[0];
      window.ornamentShots[0].redirect({ x, y: groundY + height / 2, z: z + 0.9 }, { x: 0, y: -20, z: -60 });
      for (let step = 0; step < 24; step += 1) window.advanceFrame();
      window.launchPreset();
      for (let step = 0; step < 115; step += 1) window.advanceFrame();
      document.querySelector('#game-menu-toggle').click();
      document.querySelector('#exit-to-main-menu').click();
      const file = createSaveFiles(document).read(0);
      const { attachmentCount, hangerVisible, giftVisible } = window.ornamentFrame;
      return { file, attachmentCount, hangerVisible, giftVisible };
    });
    assert.equal(before.attachmentCount, 1);
    assert.equal(before.hangerVisible, false);
    assert.equal(before.giftVisible, false);
    assert.equal(before.file.checkpoint.physics.firstHit, true);
    assert.ok(before.file.score >= 35_000);
    const toyCount = before.file.checkpoint.toys.length + before.file.checkpoint.pendingToys.length;
    assert.ok(toyCount >= 1);
    assert.ok(before.file.checkpoint.pairs.length > 0);

    await page.reload();
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await page.getByRole('button', { name: 'Slot 1, Tester', exact: true }).click();
    await page.getByRole('button', { name: 'Free Play', exact: true }).click();
    const restored = await page.evaluate(async () => {
      await import('/ornament-render-probe.js');
      const fx = document.querySelector('#effects');
      if (fx.getAttribute('aria-pressed') === 'true') fx.click();
      window.advanceFrame();
      const { attachmentCount, hangerVisible, giftVisible, giftToys } = window.ornamentFrame;
      return {
        attachmentCount, hangerVisible, giftVisible, toys: giftToys.length,
        score: Number(document.querySelector('#chaos-score-value').textContent),
      };
    });
    assert.deepEqual(restored, {
      attachmentCount: 1, hangerVisible: false, giftVisible: false, toys: toyCount, score: before.file.score,
    });

    const next = await page.evaluate(async () => {
      const { createSaveFiles } = await import('/src/save-files.js');
      window.launchPreset();
      const labels = new Set();
      for (let step = 0; step < 35; step += 1) {
        window.advanceFrame();
        for (const label of document.querySelectorAll('.score-flights > span')) labels.add(label.textContent);
      }
      document.querySelector('#game-menu-toggle').click();
      document.querySelector('#exit-to-main-menu').click();
      return { labels: [...labels], file: createSaveFiles(document).read(0) };
    });
    assert.ok(next.labels.length);
    assert.ok(!next.labels.includes('+10,000'));
    assert.ok(before.file.checkpoint.pairs.every((pair) => next.file.checkpoint.pairs.includes(pair)));
    assert.ok(next.file.checkpoint.physics.nextDecorationIndex > before.file.checkpoint.physics.nextDecorationIndex);
  }, [renderProbe]);
});

test('same-frame gift and tree hits both emit sparks and the gold shower starts at the tree', async () => {
  await withBrowserPage(async (page, url) => {
    const testUrl = new URL('runtime-test', url).href;
    await page.route(testUrl, (route) => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><div id="viewport" style="width: 400px; height: 300px"></div>',
    }));
    await page.goto(testUrl);

    const result = await page.evaluate(async () => {
      const { createRuntime } = await import('/src/runtime.js');
      const { groundY, presents } = await import('/src/layout.js');
      await import('/ornament-render-probe.js');
      let nextFrame;
      let frame = 0;
      window.requestAnimationFrame = (callback) => { nextFrame = callback; };
      const advance = () => nextFrame(frame++ * 1000 / 60);
      const runtime = createRuntime({
        viewport: document.querySelector('#viewport'),
        onRoundState() {},
      });

      const impacts = [];
      runtime.onImpact((impact) => impacts.push({ ...impact, frame }));
      advance();
      runtime.launch({ velocity: { x: 0, y: -45 / 4.5, z: 0 } });
      const [older] = window.ornamentShots;
      for (let step = 0; step < 12 && !older.grounded; step += 1) advance();
      runtime.launchPreset();
      // The preset reaches the upper tier in 16 fixed ticks.
      for (let step = 0; step < 15; step += 1) advance();
      const { x, z, height } = presents[0];
      older.redirect({ x, y: groundY + height / 2, z: z + 0.9 }, { x: 0, y: 0, z: -90 });
      advance();

      const { celebrating, celebrationPoint, sparkBursts, giftToys } = window.ornamentFrame;
      runtime.dispose();
      return { impacts, celebrating, celebrationPoint, sparkBursts, giftToys };
    });

    assert.deepEqual(result.impacts.map(({ target }) => target), ['tree', 'present']);
    assert.equal(result.impacts[0].frame, result.impacts[1].frame);
    assert.equal(result.giftToys.length, 1);
    assert.equal(result.celebrating, true);
    const points = result.impacts.map(({ point: { x, y, z } }) => [x, y, z]);
    assert.deepEqual(result.celebrationPoint, points[0]);
    assert.deepEqual(result.sparkBursts.map(({ point }) => point), points);
  }, [renderProbe]);
});

test('the first tree reaction keeps scoring while the next shot is in flight', async () => {
  await withBrowserPage(async (page, url) => {
    const testUrl = new URL('runtime-test', url).href;
    await page.route(testUrl, (route) => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><div id="viewport" style="width: 400px; height: 300px"></div>',
    }));
    await page.goto(testUrl);

    const result = await page.evaluate(async () => {
      const { createRuntime } = await import('/src/runtime.js');
      let callback;
      let frame = -4;
      window.requestAnimationFrame = (next) => { callback = next; };
      const advance = () => callback((frame += 4) * 1000 / 60);
      let state;
      let score;
      const runtime = createRuntime({
        viewport: document.querySelector('#viewport'),
        onRoundState: (value) => { state = value; },
        onScoreChange: (value) => { score = value; },
      });
      advance();
      runtime.launchPreset();
      for (let step = 0; step < 30 && state === 'in-flight'; step += 1) advance();
      const hitState = state;
      const hitScore = score;
      // A high shot gives the falling decoration time to hit the snow during flight.
      runtime.launch({ velocity: { x: 0, y: 3, z: 0 } });
      const launchScore = score;
      for (let step = 0; step < 30 && state === 'in-flight' && score < 41_000; step += 1) advance();
      const afterReaction = { state, score };
      runtime.dispose();
      return { hitState, hitScore, launchScore, afterReaction };
    });

    assert.equal(result.hitState, 'hit');
    assert.equal(result.hitScore, 35_000);
    assert.equal(result.launchScore, result.hitScore);
    assert.equal(result.afterReaction.state, 'in-flight');
    // The five snow contacts alone could only bring the score to 40,000.
    assert.ok(result.afterReaction.score >= 41_000);
  });
});

test('a separate toy shot cannot complete the combo on a later tree hit', async () => {
  await withBrowserPage(async (page, url) => {
    const testUrl = new URL('runtime-test', url).href;
    await page.route(testUrl, (route) => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><div id="viewport" style="width: 400px; height: 300px"></div>',
    }));
    await page.goto(testUrl);

    const result = await page.evaluate(async () => {
      const { createRuntime } = await import('/src/runtime.js');
      const { groundY, presents } = await import('/src/layout.js');
      await import('/ornament-render-probe.js');
      Math.random = () => 0.45;
      let callback;
      let frame = 0;
      window.requestAnimationFrame = (next) => { callback = next; };
      const advance = (steps = 1) => callback((frame += steps) * 1000 / 60);
      let state;
      let score;
      const runtime = createRuntime({
        viewport: document.querySelector('#viewport'),
        onRoundState: (value) => { state = value; },
        onScoreChange: (value) => { score = value; },
      });
      runtime.setEnhancedEffects(false);
      const impacts = [];
      runtime.onImpact((impact) => impacts.push(impact));
      advance();
      runtime.launchPreset();
      for (let step = 0; step < 90; step += 1) advance(4);
      const settledScore = score;

      // Open a gift away from the tree and wait for its toy to land.
      runtime.launchPreset();
      const { x, z, height } = presents[0];
      window.ornamentShots.at(-1).redirect(
        { x, y: groundY + height / 2, z: z + 0.9 }, { x: 0, y: 0, z: -90 });
      for (let step = 0; step < 35; step += 1) advance(4);
      const [toyX, toyY, toyZ] = window.ornamentFrame.giftToys[0].position;

      const beforeToy = impacts.length;
      const launchedAtToy = runtime.launchPreset();
      window.ornamentShots.at(-1).redirect(
        { x: toyX + 0.6, y: toyY, z: toyZ - 0.6 }, { x: -28, y: 0, z: 28 });
      for (let step = 0; step < 15; step += 1) advance(4);
      if (state === 'in-flight') {
        // End the separate shot in the snow without letting it hit the tree.
        window.ornamentShots.at(-1).redirect({ x: 7, y: 0.31, z: -4 }, { x: 0, y: -5, z: 0 });
        advance(4);
      }
      const [movedX, , movedZ] = window.ornamentFrame.giftToys[0].position;
      const toyHitSnow = impacts.slice(beforeToy).some(({ source, target, playerCaused }) =>
        source === 'toy' && target === 'ground' && playerCaused);
      const scoreBeforeTree = score;
      const launched = runtime.launchPreset();
      for (let step = 0; step < 60 && state === 'in-flight'; step += 1) advance();
      const laterTree = { launched, state, impactPoints: score - scoreBeforeTree };
      runtime.dispose();
      return { settledScore, launchedAtToy, toyHitSnow, travel: Math.hypot(movedX - toyX, movedZ - toyZ), laterTree };
    });

    assert.equal(result.settledScore, 45_000);
    assert.equal(result.launchedAtToy, true);
    assert.equal(result.toyHitSnow, true);
    assert.ok(result.travel >= 0.65);
    assert.deepEqual(result.laterTree, { launched: true, state: 'hit', impactPoints: 5_000 });
  }, [renderProbe]);
});

test('snow and arena misses cost points once, show brief feedback, and reload', async () => {
  await withBrowserPage(async (page, url) => {
    await installChargeClock(page);
    await page.addInitScript(() => {
      let callback;
      let frame = 0;
      window.requestAnimationFrame = (next) => { callback = next; };
      window.advanceFrame = () => callback(frame++ * 1000 / 60);
    });
    await openPlayfield(page, url);
    const ready = await page.evaluate(async () => {
      await import('/ornament-render-probe.js');
      document.querySelector('#effects').click();
      window.advanceFrame();
      return window.ornamentFrame;
    });
    const grab = ready.readyPoint;
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(grab.x, grab.y + 90);
    await advanceCharge(page, 750);
    await page.mouse.up();

    const result = await page.evaluate(() => {
      const status = document.querySelector('#round-status');
      const grabTarget = document.querySelector('.ornament-grab-target');
      const disabledInFlight = grabTarget.hidden && !window.launchPreset();
      const shot = window.ornamentShots[0];
      for (let frame = 0; frame < 120 && !shot.grounded; frame += 1) window.advanceFrame();
      const afterContact = window.ornamentFrame;
      const reloadedOnContact = shot.grounded && !grabTarget.hidden;
      const contactStatus = status.textContent;
      const scoreAfterContact = document.querySelector('#chaos-score-value').textContent;
      window.launchPreset();
      window.advanceFrame();
      return {
        disabledInFlight, reloadedOnContact, contactStatus, scoreAfterContact, afterContact,
        secondShotCount: window.ornamentShots.length,
        firedDuringSecond: window.ornamentFrame.firedCount,
      };
    });
    assert.ok(result.disabledInFlight);
    assert.ok(result.reloadedOnContact);
    assert.equal(result.contactStatus, 'Missed. Lost 1,000 points.');
    assert.equal(result.scoreAfterContact, '−001000');
    assert.equal(result.afterContact.firedCount, 1);
    assert.equal(result.afterContact.attachmentCount, 0);
    assert.deepEqual(result.afterContact.worldPosition, ready.worldPosition);
    assert.notEqual(result.afterContact.models[0].uuid, ready.models[0].uuid);
    assert.equal(result.secondShotCount, 2);
    assert.equal(result.firedDuringSecond, 1);

    const indicator = page.locator('#miss-penalty');
    await indicator.waitFor({ state: 'visible' });
    assert.equal(await indicator.textContent(), 'Miss −1,000');
    await indicator.waitFor({ state: 'hidden' });

    const { escape, present } = await page.evaluate(async () => {
      const { groundY, presents, projectileRadius } = await import('/src/layout.js');
      const score = document.querySelector('#chaos-score-value');
      const indicator = document.querySelector('#miss-penalty');
      const leaveArena = (shot) => {
        shot.redirect({ x: 24, y: 4, z: 0 }, { x: 90, y: 0, z: 0 });
        for (let frame = 0; frame < 8 && shot.active; frame += 1) window.advanceFrame();
      };
      const shot = window.ornamentShots[1];
      leaveArena(shot);
      const scoreAtExit = score.textContent;
      const indicatorAtExit = indicator.hidden ? null : indicator.textContent;
      // The earlier grounded shot also exits, but it has already been scored.
      const older = window.ornamentShots[0];
      leaveArena(older);
      const settledScore = score.textContent;
      document.querySelector('#reset').click();
      const escape = {
        grounded: shot.grounded, active: shot.active, olderActive: older.active,
        scoreAtExit, indicatorAtExit, settledScore,
        resetScore: score.textContent, resetIndicatorHidden: indicator.hidden,
      };

      window.launchPreset();
      const giftShot = window.ornamentShots[2];
      const { x, z, height } = presents[1];
      giftShot.redirect(
        { x, y: groundY + height + projectileRadius - 0.001, z },
        { x: 0, y: -0.1, z: 0 },
      );
      window.advanceFrame();
      leaveArena(giftShot);
      return {
        escape,
        present: {
          contact: giftShot.firstCollision,
          status: document.querySelector('#round-status').textContent,
          score: score.textContent,
          indicatorHidden: indicator.hidden,
        },
      };
    });
    assert.deepEqual(escape, {
      grounded: false, active: false, olderActive: false,
      scoreAtExit: '−002000', indicatorAtExit: 'Miss −1,000',
      settledScore: '−002000', resetScore: '000000', resetIndicatorHidden: true,
    });
    assert.deepEqual(present, {
      contact: { target: 'present', index: 1 }, status: 'Present hit', score: '000000', indicatorHidden: true,
    });
  }, [renderProbe]);
});

test('a shot reloads on its first bounce one step after an older grounded shot expires', async () => {
  await withBrowserPage(async (page, url) => {
    const testUrl = new URL('runtime-test', url).href;
    await page.route(testUrl, (route) => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><div id="viewport" style="width: 400px; height: 300px"></div>',
    }));
    await page.goto(testUrl);

    const result = await page.evaluate(async () => {
      const { createRuntime } = await import('/src/runtime.js');
      await import('/ornament-render-probe.js');
      let callback;
      let frame = 0;
      window.requestAnimationFrame = (next) => { callback = next; };
      const advance = () => callback(frame++ * 1000 / 60);
      const states = [];
      const runtime = createRuntime({
        viewport: document.querySelector('#viewport'),
        onRoundState: (state) => states.push(state),
      });
      const velocity = { x: 0, y: -5 / 4.5, z: 0 };
      advance();
      const firstLaunch = runtime.launch({ velocity });

      // This velocity reaches the snow in 24 steps. Start the second shot
      // after step 217 so it lands at 241, just after the first expires at 240.
      while (frame <= 217) advance();
      const secondLaunch = runtime.launch({ velocity });
      const [older, newer] = window.ornamentShots;
      const olderWasGrounded = older.grounded && older.active;
      while (frame <= 239) advance();
      const olderWasActive = older.active;
      advance();
      const beforeBounce = {
        olderExpired: !older.active,
        descending: newer.verticalSpeed < 0,
        state: states.at(-1),
      };
      advance();
      const afterBounce = {
        bounced: newer.verticalSpeed > 0,
        state: states.at(-1),
        firedCount: window.ornamentFrame.firedCount,
      };
      runtime.dispose();
      return { firstLaunch, secondLaunch, olderWasGrounded, olderWasActive, beforeBounce, afterBounce, states };
    });

    assert.ok(result.firstLaunch && result.secondLaunch);
    assert.ok(result.olderWasGrounded && result.olderWasActive);
    assert.deepEqual(result.beforeBounce, { olderExpired: true, descending: true, state: 'in-flight' });
    assert.ok(result.afterBounce.bounced);
    assert.equal(result.afterBounce.state, 'missed');
    assert.equal(result.afterBounce.firedCount, 1);
    assert.deepEqual(result.states, ['ready', 'in-flight', 'missed', 'in-flight', 'missed']);
  }, [renderProbe]);
});

test('all 20 random draws load one model and keep it through drag and flight', async () => {
  await withBrowserPage(async (page, url) => {
    await installChargeClock(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await openPlayfield(page, url);
    await page.evaluate(() => import('/ornament-render-probe.js'));
    await page.waitForFunction(() => window.ornamentFrame);
    const status = page.locator('#round-status');
    const reset = page.locator('#reset');
    const expected = [
      'Round bauble', 'Faceted globe', 'Diamond', 'Wreath', 'Cube', 'Drop',
      'Star', 'Snowflake', 'Candy cane', 'Bell', 'Gift', 'Snowman', 'Christmas tree',
      'Gingerbread', 'Peppermint', 'Striped bauble', 'Pinecone', 'Mitten', 'Santa hat', 'Heart',
    ];

    for (const [index, name] of expected.entries()) {
      await reset.evaluate((button, roll) => {
        const random = Math.random;
        try {
          Math.random = () => roll;
          button.click();
        } finally {
          Math.random = random;
        }
      }, (index + 0.5) / expected.length);

      await page.waitForFunction((selectedName) =>
        window.ornamentFrame.models[0]?.name === selectedName, name);
      const ready = await page.evaluate(() => window.ornamentFrame);
      assert.deepEqual(ready.models.map((model) => model.name), [name]);

      await page.mouse.move(ready.readyPoint.x, ready.readyPoint.y);
      await page.mouse.down();
      await advanceCharge(page, 1000);
      await page.getByText('Draw 100%', { exact: true }).waitFor();
      const aiming = await page.evaluate(() => window.ornamentFrame);
      assert.deepEqual(aiming.models, ready.models);

      await page.mouse.up();
      await status.getByText('In flight', { exact: true }).waitFor();
      await page.waitForFunction((z) => window.ornamentFrame.z < z - 0.25, aiming.z);
      const launched = await page.evaluate(() => window.ornamentFrame);
      assert.deepEqual(launched.models, ready.models);
      const speed = await page.evaluate(() => window.ornamentShots.at(-1).speed);
      assert.ok(Math.abs(speed - 90) < 0.01, `${name} launched at ${speed} units/s`);
    }
  }, [renderProbe]);
});

test('Super Bauble reloads announce the heavier shot and keep its flourish through impact', async () => {
  await withBrowserPage(async (page, url) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'devicePixelRatio', { value: 0.25 });
      const rolls = [0.099, 0.2, 0.02];
      window.ammoRollCount = 0;
      window.ornamentAmmoRandom = () => rolls[window.ammoRollCount++];
      let callback;
      let elapsed = 0;
      window.requestAnimationFrame = (next) => { callback = next; };
      window.advanceFrame = () => callback((elapsed += 1000 / 60));
    });

    for (const reducedMotion of [false, true]) {
      await page.emulateMedia({ reducedMotion: reducedMotion ? 'reduce' : 'no-preference' });
      await page.setViewportSize(reducedMotion ? { width: 280, height: 200 } : { width: 800, height: 450 });
      await openPlayfield(page, url);
      const result = await page.evaluate(async () => {
        await import('/ornament-render-probe.js');
        const reset = document.querySelector('#reset');
        const message = document.querySelector('#ammo-callout');
        const status = document.querySelector('#round-status');
        const snapshot = () => ({
          model: window.ornamentFrame.models[0].name,
          hidden: message.hidden,
          announcement: status.textContent,
          animation: getComputedStyle(message).animationName,
          flourishes: window.ornamentFrame.superBaubleBursts,
          rolls: window.ammoRollCount,
        });
        const hit = () => {
          for (let frame = 0; frame < 60 && status.textContent === 'In flight'; frame += 1) {
            window.advanceFrame();
          }
        };

        window.advanceFrame();
        const opening = snapshot();
        window.launchPreset();
        hit();
        const superReload = snapshot();
        const { mass: standardMass, speed: standardSpeed } = window.ornamentShots.at(-1);

        window.launchPreset();
        window.advanceFrame();
        const superLaunch = snapshot();
        hit();
        const superImpact = snapshot();
        const { mass: superMass, speed: superSpeed } = window.ornamentShots.at(-1);
        const impactPoints = window.ornamentFrame.sparkBursts.map(({ point }) => point);

        window.launchPreset();
        hit();
        const secondSuperReload = snapshot();
        reset.click();
        window.advanceFrame();
        const restored = {
          ...snapshot(),
          score: document.querySelector('#chaos-score-value').textContent,
          fired: window.ornamentFrame.firedCount,
        };
        window.launchPreset();
        const resetReplayMass = window.ornamentShots.at(-1).mass;

        return { opening, superReload, superLaunch, superImpact, impactPoints, secondSuperReload,
          restored, standardMass, standardSpeed, superMass, superSpeed, resetReplayMass,
          goldToggle: Boolean(document.querySelector('#gold-shot')) };
      });

      assert.equal(result.goldToggle, false);
      assert.notEqual(result.opening.model, 'Super Bauble');
      assert.equal(result.opening.rolls, 0);
      assert.equal(result.opening.hidden, true);
      assert.equal(result.standardMass, 0.5);
      assert.equal(result.superReload.model, 'Super Bauble');
      assert.equal(result.superReload.hidden, false);
      assert.match(result.superReload.announcement, /^Tree hit.*Super Bauble/);
      assert.equal(result.superReload.animation, reducedMotion ? 'none' : 'ammo-reveal');
      assert.deepEqual(result.superReload.flourishes, []);
      assert.equal(result.superLaunch.hidden, true);
      assert.equal(result.superLaunch.flourishes.length, reducedMotion ? 0 : 1);
      assert.equal(result.superMass, 1.25);
      assert.ok(Math.abs(result.standardSpeed - 60) < 1e-9);
      assert.equal(result.standardSpeed, result.superSpeed);

      assert.equal(result.superImpact.announcement, 'Tree hit');
      assert.notEqual(result.superImpact.model, 'Super Bauble');
      assert.equal(result.superImpact.hidden, true);
      if (reducedMotion) assert.deepEqual(result.superImpact.flourishes, []);
      else assert.ok(result.superImpact.flourishes.some((point) =>
        point[2] < -7 && result.impactPoints.some((impact) =>
          point.every((axis, index) => axis === impact[index]))), 'Impact flourish survives a standard reload');

      assert.equal(result.secondSuperReload.model, 'Super Bauble');
      assert.notEqual(result.restored.model, 'Super Bauble');
      assert.equal(result.restored.hidden, true);
      assert.deepEqual(result.restored.flourishes, []);
      assert.equal(result.restored.rolls, 3);
      assert.equal(result.restored.score, '000000');
      assert.equal(result.restored.fired, 0);
      assert.equal(result.resetReplayMass, 0.5);
    }
  }, [renderProbe]);
});

test('flying awards clear both rare ammo callouts at 1280 × 720', async () => {
  await withBrowserPage(async (page, url) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() => {
      Object.defineProperty(window, 'devicePixelRatio', { value: 0.25 });
      window.ornamentAmmoRandom = () => window.ammoRoll;
      let callback;
      let frame = -1;
      window.requestAnimationFrame = (next) => { callback = next; };
      window.advanceFrame = () => callback(++frame * 1000 / 60);
    });
    await openPlayfield(page, url);
    for (const [roll, ammo] of [[0.099, 'super'], [0.1, 'ice']]) {
      const result = await page.evaluate(async (reloadRoll) => {
        await document.fonts.load('14px "Press Start 2P"');
        window.ammoRoll = reloadRoll;
        document.querySelector('#reset').click();
        const callout = document.querySelector('#ammo-callout');
        const score = document.querySelector('#chaos-score-value');
        const labels = () => [...document.querySelectorAll('.score-flights > span')];
        const overlapFrames = [];
        const arrivalMismatches = [];
        let detachmentFrames = 0;
        window.advanceFrame();
        window.launchPreset();
        for (let frame = 0; frame < 240; frame += 1) {
          const before = labels();
          const previousScore = Number(score.textContent);
          window.advanceFrame();
          const after = labels();
          const landed = before.filter((label) => !label.isConnected)
            .reduce((total, label) => total + Number(label.textContent.split('+').at(-1).replaceAll(',', '')), 0);
          if (Number(score.textContent) - previousScore !== landed) arrivalMismatches.push(frame);
          if (callout.hidden) continue;
          if (after.some((label) => label.textContent === '+5,000')) detachmentFrames += 1;
          const card = callout.getBoundingClientRect();
          if (after.some((label) => {
            const bounds = label.getBoundingClientRect();
            return bounds.left < card.right && bounds.right > card.left &&
              bounds.top < card.bottom && bounds.bottom > card.top;
          })) overlapFrames.push(frame);
        }
        return { detachmentFrames, overlapFrames, arrivalMismatches, score: score.textContent, pending: labels().length, ammo: callout.dataset.ammo };
      }, roll);
      assert.equal(result.ammo, ammo);
      assert.ok(result.detachmentFrames > 0);
      assert.deepEqual(result.overlapFrames, []);
      assert.deepEqual(result.arrivalMismatches, []);
      assert.equal(result.score, '045000');
      assert.equal(result.pending, 0);
    }
  });
});

test('the Ice Bauble callout leaves room for touch controls on compact and portrait screens', async () => {
  await withBrowserPage(async (page, url) => {
    await installChargeClock(page);
    await page.addInitScript(() => {
      Object.defineProperty(window, 'devicePixelRatio', { value: 0.25 });
      window.ornamentAmmoRandom = () => 0.1;
      let callback;
      let frame = -1;
      window.requestAnimationFrame = (next) => { callback = next; };
      window.advanceFrame = () => callback(++frame * 1000 / 60);
    });
    for (const [width, height] of [[280, 200], [320, 640], [390, 844]]) {
      await page.setViewportSize({ width, height });
      const reducedMotion = width === 390;
      await page.emulateMedia({ reducedMotion: reducedMotion ? 'reduce' : 'no-preference' });
      await openPlayfield(page, url);
      const initial = await page.evaluate(async () => {
        await import('/ornament-render-probe.js');
        await document.fonts.load('9px "Press Start 2P"');
        window.advanceFrame();
        window.launchPreset();
        window.ornamentShots.at(-1).redirect({ x: 7, y: 0.32, z: 0 }, { x: 0, y: -8, z: 0 });
        window.advanceFrame();
        window.advanceFrame();
        document.querySelector('#game-menu-toggle').click();
        window.calloutOverlaps = (selectors) => {
          const card = document.querySelector('#ammo-callout').getBoundingClientRect();
          return selectors.filter((selector) => {
            const bounds = document.querySelector(selector).getBoundingClientRect();
            return card.left < bounds.right && card.right > bounds.left &&
              card.top < bounds.bottom && card.bottom > bounds.top;
          });
        };
        return {
          grab: window.ornamentFrame.readyPoint,
          announcement: document.querySelector('#round-status').textContent,
          missVisible: !document.querySelector('#miss-penalty').hidden,
          card: document.querySelector('#ammo-callout').getBoundingClientRect().toJSON(),
          grabBounds: document.querySelector('.ornament-grab-target').getBoundingClientRect().toJSON(),
          overlaps: window.calloutOverlaps([
            '#game-menu-panel', '#chaos-score-value', '#miss-penalty', '.ornament-grab-target',
          ]),
        };
      });
      assert.match(initial.announcement, /^Missed\..*Ice Bauble loaded\. Frozen hit\.$/);
      assert.equal(initial.missVisible, true);
      assert.deepEqual(initial.overlaps, [], JSON.stringify({ card: initial.card, grab: initial.grabBounds }));
      const callout = page.locator('#ammo-callout');
      assert.equal(await callout.getByText('Ice Bauble!', { exact: true }).isVisible(), true);
      assert.equal(await callout.getByText('Frozen Hit', { exact: true }).isVisible(), true);
      assert.equal(await callout.evaluate((element) => getComputedStyle(element).animationName),
        reducedMotion ? 'none' : 'ammo-reveal');
      const touch = await touchInput(page);
      await touch('touchStart', [initial.grab]);
      await advanceCharge(page, 500);
      await page.evaluate(() => window.advanceFrame());
      assert.equal(await page.getByText('Draw 50%', { exact: true }).isVisible(), true);
      assert.deepEqual(await page.evaluate(() => window.calloutOverlaps([
        '.draw-readout', '#chaos-score-value', '.ornament-grab-target',
      ])), [], `Draw HUD clearance at ${width} × ${height}`);
      await touch('touchCancel');
      assert.equal(await callout.isVisible(), true);
    }
  }, [renderProbe]);
});

test('the compact HUD stays clear with six score digits, an Ice Bauble, and flying combos', async () => {
  await withBrowserPage(async (page, url) => {
    await installChargeClock(page);
    await page.setViewportSize({ width: 280, height: 200 });
    await page.addInitScript(() => {
      Object.defineProperty(window, 'devicePixelRatio', { value: 0.25 });
      window.ornamentAmmoRandom = () => 0.1;
      let callback;
      let frame = -1;
      window.requestAnimationFrame = (next) => { callback = next; };
      window.advanceFrame = () => callback(++frame * 1000 / 60);
    });
    await openPlayfield(page, url);
    const grab = await page.evaluate(async () => {
      await import('/ornament-render-probe.js');
      await document.fonts.load('16px "Press Start 2P"');
      window.advanceFrame();
      window.launchPreset();
      const callout = document.querySelector('#ammo-callout');
      for (let frame = 0; frame < 60 && callout.hidden; frame += 1) window.advanceFrame();
      return window.ornamentFrame.readyPoint;
    });
    assert.equal(await page.getByText('Ice Bauble!', { exact: true }).isVisible(), true);
    const touch = await touchInput(page);
    await touch('touchStart', [grab]);
    await advanceCharge(page, 500);
    const result = await page.evaluate(() => {
      const score = document.querySelector('#chaos-score-value');
      const draw = document.querySelector('.draw-readout');
      const hint = draw.querySelector('small');
      const card = document.querySelector('#ammo-callout');
      const range = document.createRange();
      const viewport = document.querySelector('#viewport').getBoundingClientRect();
      let scoreProblems = 0;
      let badgeFrames = 0;
      let hintOverlaps = 0;
      let drawGap = Infinity;
      for (let frame = 0; frame < 140; frame += 1) {
        // Reproduce the accumulated HUD total while the real points from the preset fly in.
        score.textContent = '145000';
        window.advanceFrame();
        score.textContent = '145000';
        range.selectNodeContents(score);
        const digits = range.getBoundingClientRect();
        if (range.getClientRects().length !== 1 || digits.left < viewport.left || digits.right > viewport.right) {
          scoreProblems += 1;
        }
        drawGap = Math.min(drawGap, card.getBoundingClientRect().top - draw.getBoundingClientRect().bottom);
        const hintBounds = hint.getBoundingClientRect();
        for (const badge of document.querySelectorAll('.combo-award')) {
          badgeFrames += 1;
          const bounds = badge.getBoundingClientRect();
          if (bounds.left < hintBounds.right && bounds.right > hintBounds.left &&
              bounds.top < hintBounds.bottom && bounds.bottom > hintBounds.top) hintOverlaps += 1;
        }
      }
      return {
        scoreProblems, badgeFrames, hintOverlaps, drawGap,
        drawVisible: !draw.hidden && hint.getBoundingClientRect().height > 0,
        hint: hint.textContent,
      };
    });
    await touch('touchCancel');
    assert.equal(result.hint, 'Two fingers cancel');
    assert.equal(result.drawVisible, true);
    assert.ok(result.badgeFrames > 0);
    assert.deepEqual({ scoreProblems: result.scoreProblems, hintOverlaps: result.hintOverlaps },
      { scoreProblems: 0, hintOverlaps: 0 });
    assert.ok(result.drawGap >= 8, `Expected at least 8 CSS px of Draw clearance, got ${result.drawGap}`);
  }, [renderProbe]);
});

test('an off-center touch aims at 320 × 640 with a clear Draw readout', async () => {
  await withBrowserPage(async (page, url) => {
    await installChargeClock(page);
    await page.setViewportSize({ width: 320, height: 640 });
    await openPlayfield(page, url);
    await page.evaluate(() => import('/ornament-render-probe.js'));
    await page.waitForFunction(() => window.ornamentFrame);
    const { readyPoint } = await page.evaluate(() => window.ornamentFrame);
    const canvas = await page.locator('canvas').boundingBox();
    const target = await page.locator('.ornament-grab-target').boundingBox();
    assert.ok(target.width >= 32 && target.height >= 32);
    assert.ok(target.x >= canvas.x && target.x + target.width <= canvas.x + canvas.width);
    assert.ok(target.y >= canvas.y && target.y + target.height <= canvas.y + canvas.height);
    const touch = await touchInput(page);
    await touch('touchStart', [{ x: readyPoint.x + 10, y: readyPoint.y }]);
    await advanceCharge(page, 1000);
    const draw = page.locator('.draw-readout');
    await draw.getByText('Draw 100%', { exact: true }).waitFor();
    const drawBounds = await draw.boundingBox();
    const scoreBounds = await page.locator('#chaos-score').boundingBox();
    assert.ok(drawBounds.y >= scoreBounds.y + scoreBounds.height,
      'The Draw readout stays wholly below the score while charging');
    assert.ok(drawBounds.y + drawBounds.height < target.y, 'The meter stays clear of the charging finger');
    assert.equal(await draw.getByRole('meter', { name: 'Draw' }).evaluate((meter) => meter.value), 100);
    await touch('touchEnd');
    await page.locator('#round-status').getByText('Tree hit', { exact: true }).waitFor();
  }, [renderProbe]);
});

test('touch reaches full draw, resets without scrolling, and hits the tree at 320 × 200', async () => {
  await withBrowserPage(async (page, url) => {
    await installChargeClock(page);
    await page.setViewportSize({ width: 320, height: 200 });
    await openPlayfield(page, url);
    await page.evaluate(() => import('/ornament-render-probe.js'));
    await page.waitForFunction(() => window.ornamentFrame);
    const status = page.locator('#round-status');
    const readyMessage = 'Ready. Hold the ornament to charge, drag to aim, and release to fire.';
    await status.getByText(readyMessage, { exact: true }).waitFor();
    const reset = page.getByRole('button', { name: 'Reset' });
    const exit = page.getByRole('button', { name: 'Exit to main menu' });
    const menu = page.getByRole('button', { name: 'Game menu' });
    const canvas = await page.locator('canvas').boundingBox();
    const scoreHud = page.getByRole('status', { name: 'SCORE', exact: true });
    await scoreHud.waitFor();
    const score = await scoreHud.evaluate(async (element) => {
      const faces = await document.fonts.load('16px "Press Start 2P"', 'SCORE0123456789');
      const { x, y, right } = element.getBoundingClientRect();
      const { backgroundColor, borderTopWidth, boxShadow } = getComputedStyle(element);
      const labelShadow = getComputedStyle(element.querySelector('#chaos-score-label')).textShadow;
      const { color, fontSize, textShadow } = getComputedStyle(element.querySelector('#chaos-score-value'));
      return {
        x, y, right, backgroundColor, borderTopWidth, boxShadow, labelShadow,
        color, fontSize, textShadow, pixelFontLoaded: faces[0]?.status === 'loaded',
      };
    });
    assert.ok(score.pixelFontLoaded);
    assert.equal(score.color, 'rgb(255, 224, 138)');
    assert.equal(score.fontSize, '16px');
    assert.equal(score.backgroundColor, 'rgba(0, 0, 0, 0)');
    assert.equal(score.borderTopWidth, '0px');
    assert.equal(score.boxShadow, 'none');
    for (const shadow of [score.labelShadow, score.textShadow]) {
      assert.match(shadow, /rgb\(17, 36, 33\) -1px -1px 0px/);
      assert.match(shadow, /rgb\(17, 36, 33\) 1px 1px 0px/);
    }
    assert.match(score.textShadow, /rgba\(255, 184, 92, /);
    assert.ok(score.x > canvas.x && score.y - canvas.y < 16);
    assert.ok(canvas.x + canvas.width - score.right < 16);
    assert.equal(await status.evaluate((element) => getComputedStyle(element).clipPath), 'inset(50%)');
    assert.equal(await page.getByRole('heading', { level: 1 }).count(), 0);
    assert.equal(await menu.getAttribute('aria-expanded'), 'false');
    assert.equal(await reset.isVisible(), false);
    assert.equal(await exit.isVisible(), false);
    await menu.press('Enter');
    assert.equal(await menu.getAttribute('aria-expanded'), 'true');
    await page.keyboard.press('Tab');
    assert.equal(await reset.evaluate((button) => button === document.activeElement), true);
    await page.keyboard.press('Escape');
    assert.equal(await menu.getAttribute('aria-expanded'), 'false');
    assert.equal(await menu.evaluate((button) => button === document.activeElement), true);

    await menu.tap();
    for (const control of [exit, menu, reset]) {
      const { x, y, width, height } = await control.boundingBox();
      assert.ok(width >= 44 && height >= 44);
      assert.ok(x >= canvas.x && x + width <= canvas.x + canvas.width);
      assert.ok(y >= canvas.y && y + height <= Math.min(canvas.y + canvas.height, 200));
    }
    const menuBounds = await menu.boundingBox();
    assert.ok(menuBounds.x - canvas.x < 16 && menuBounds.y - canvas.y < 16);
    const touch = await page.context().newCDPSession(page);
    const dispatch = (type, touchPoints = []) =>
      touch.send('Input.dispatchTouchEvent', { type, touchPoints });
    const ready = await page.evaluate(() => window.ornamentFrame);
    const target = await page.locator('.ornament-grab-target').boundingBox();
    assert.ok(target.y + target.height <= canvas.y + canvas.height);
    const grab = { x: ready.readyPoint.x, y: ready.readyPoint.y + 12 };
    await dispatch('touchStart', [grab]);
    assert.equal(await menu.getAttribute('aria-expanded'), 'false');
    await advanceCharge(page, 1000);
    await page.getByText('Draw 100%', { exact: true }).waitFor();
    const meter = await page.locator('.draw-readout').boundingBox();
    assert.ok(meter.y >= menuBounds.y + menuBounds.height);
    assert.ok(meter.y + meter.height < grab.y);
    assert.ok(meter.x + meter.width < score.x);
    await page.waitForFunction(() => window.ornamentFrame.aimEndpoint);
    const endpoint = await page.evaluate(() => window.ornamentFrame.aimEndpoint);
    assert.ok(endpoint.matchesArc && endpoint.onTop);
    assert.ok(endpoint.center.x - endpoint.size / 2 >= meter.x + meter.width + 8,
      `Endpoint at x=${endpoint.center.x} needs clearance beyond the Draw panel at x=${meter.x + meter.width}`);
    assert.equal(await page.evaluate(() => window.scrollY), 0);
    await dispatch('touchEnd');
    await status.getByText('In flight', { exact: true }).waitFor();
    const speed = await page.evaluate(() => window.ornamentShots.at(-1).speed);
    assert.ok(Math.abs(speed - 90) < 0.01);

    await status.getByText('Tree hit', { exact: true }).waitFor();
    await page.waitForFunction(() => window.ornamentFrame.sparkBursts.length === 0);
    await menu.tap();
    await reset.tap();
    assert.equal(await menu.getAttribute('aria-expanded'), 'false');
    await status.getByText(readyMessage, { exact: true }).waitFor();
    assert.equal(await exit.isVisible(), false);
    assert.equal(await page.evaluate(() => window.scrollY), 0);
    await page.waitForFunction((y) => window.ornamentFrame.readyPoint.y === y, ready.readyPoint.y);

    await dispatch('touchStart', [grab]);
    await advanceCharge(page, 500);
    await page.getByText('Draw 50%', { exact: true }).waitFor();
    await dispatch('touchEnd');
    assert.equal(await page.evaluate(() => window.ornamentShots.at(-1).speed), 45);
    await status.getByText('Tree hit', { exact: true }).waitFor();
  }, [renderProbe]);
});

test('an open Game menu clears the ornament grab target at 280 × 200', async () => {
  await withBrowserPage(async (page, url) => {
    await installChargeClock(page);
    await page.setViewportSize({ width: 280, height: 200 });
    await openPlayfield(page, url);
    await page.evaluate(() => import('/ornament-render-probe.js'));
    await page.waitForFunction(() => window.ornamentFrame?.readyPoint);

    const menu = page.getByRole('button', { name: 'Game menu' });
    await menu.tap();
    assert.equal(await menu.getAttribute('aria-expanded'), 'true');
    const reset = await page.getByRole('button', { name: 'Reset' }).boundingBox();
    const effects = await page.getByRole('button', { name: 'Enhanced effects' }).boundingBox();
    const sound = await page.getByRole('button', { name: 'Sound' }).boundingBox();
    const music = await page.getByRole('button', { name: 'Music' }).boundingBox();
    const exit = await page.getByRole('button', { name: 'Exit to main menu' }).boundingBox();
    assert.equal(await page.getByRole('button', { name: 'Test launch' }).count(), 0);
    assert.equal(await page.getByRole('button', { name: 'Files', exact: true }).count(), 0);
    assert.equal(await page.getByRole('button', { name: 'Ice shot (freeze Frosty)' }).count(), 0);
    const panel = await page.locator('#game-menu-panel').boundingBox();
    const canvas = await page.locator('canvas').boundingBox();
    assert.ok(panel.x + panel.width <= canvas.x + canvas.width);
    const actions = [reset, effects, sound, music, exit];
    for (const [index, bounds] of actions.entries()) {
      const previous = actions[index - 1];
      assert.equal(bounds.y, reset.y);
      if (previous) assert.ok(previous.x + previous.width < bounds.x);
      assert.ok(bounds.width >= 44 && bounds.height >= 44);
      assert.ok(bounds.x + bounds.width <= panel.x + panel.width);
    }
    const target = await page.locator('.ornament-grab-target').boundingBox();
    assert.ok(panel.y + panel.height <= target.y);

    const grab = await page.evaluate(() => window.ornamentFrame.readyPoint);
    const touch = await touchInput(page);
    await touch('touchStart', [grab]);
    assert.equal(await menu.getAttribute('aria-expanded'), 'false');
    await advanceCharge(page, 500);
    await page.getByText('Draw 50%', { exact: true }).waitFor();
    await touch('touchEnd');
    assert.equal(await page.evaluate(() => window.ornamentShots.at(-1).speed), 45);
  }, [renderProbe]);
});

test('the compact miss notice clears the open menu and rebound awards at 280 × 200', async () => {
  await withBrowserPage(async (page, url) => {
    await installChargeClock(page);
    await page.setViewportSize({ width: 280, height: 200 });
    await page.addInitScript(() => {
      let callback;
      let frame = 0;
      window.requestAnimationFrame = (next) => { callback = next; };
      window.advanceFrame = () => callback(frame++ * 1000 / 60);
    });
    await openPlayfield(page, url);
    const grab = await page.evaluate(async () => {
      await document.fonts.load('10px "Press Start 2P"');
      await import('/ornament-render-probe.js');
      window.advanceFrame();
      return window.ornamentFrame.readyPoint;
    });

    const touch = await touchInput(page);
    await touch('touchStart', [grab]);
    await touch('touchMove', [{ ...grab, y: grab.y + 40 }]);
    await advanceCharge(page, 650);
    await touch('touchEnd');

    const result = await page.evaluate(() => {
      const notice = document.querySelector('#miss-penalty');
      const menu = document.querySelector('#game-menu-toggle');
      const panel = document.querySelector('#game-menu-panel');
      const score = document.querySelector('#chaos-score-value');
      const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

      for (let step = 0; step < 60 && notice.hidden; step += 1) window.advanceFrame();
      menu.click();
      const menuOverlaps = overlaps(notice.getBoundingClientRect(), panel.getBoundingClientRect());
      let awardFrames = 0;
      const overlapFrames = [];
      for (let step = 0; step < 72 && !notice.hidden; step += 1) {
        const protectedBounds = [notice.getBoundingClientRect(), score.getBoundingClientRect()];
        const labels = [...document.querySelectorAll('.score-flights > span')];
        if (labels.length > 0) awardFrames += 1;
        if (labels.some((label) => protectedBounds.some((bounds) => overlaps(bounds, label.getBoundingClientRect())))) {
          overlapFrames.push(step);
        }
        window.advanceFrame();
      }
      return { menuOpen: !panel.hidden, menuOverlaps, awardFrames, overlapFrames };
    });

    assert.ok(result.menuOpen);
    assert.equal(result.menuOverlaps, false);
    assert.ok(result.awardFrames > 0, 'The bounced shot earns awards while the miss notice is visible');
    assert.deepEqual(result.overlapFrames, []);
  }, [renderProbe]);
});

test('a gift burst brings Santa, who can be hit and leaves playable gifts and ornaments behind', async () => {
  await withBrowserPage(async (page, url) => {
    await installChargeClock(page);
    await page.addInitScript(() => {
      window.santaAudio = [];
      const AudioContext = window.AudioContext;
      window.AudioContext = class extends AudioContext {
        constructor() {
          super();
          window.visitAudioContext = this;
        }
        track(node, cue) {
          const start = node.start.bind(node);
          const stop = node.stop.bind(node);
          node.start = (time) => {
            const label = cue();
            if (label) window.santaAudio.push(label);
            start(time);
          };
          node.stop = (...args) => {
            if (args.length === 0 && cue()) window.santaAudio.push('cut');
            stop(...args);
          };
          return node;
        }
        createOscillator() {
          const oscillator = super.createOscillator();
          let pitch;
          const setPitch = oscillator.frequency.setValueAtTime.bind(oscillator.frequency);
          oscillator.frequency.setValueAtTime = (value, time) => {
            pitch = value;
            setPitch(value, time);
          };
          const labels = { 1460: 'arrival', 120: 'present', 420: 'toss', 1047: 'hang', 112: 'thud', 81: 'tumble' };
          return this.track(oscillator, () => labels[pitch]);
        }
        createBufferSource() {
          const source = super.createBufferSource();
          return this.track(source, () => {
            if (source.buffer.duration > 0.2) return 'ho';
            if (source.buffer.duration > 0.18) return 'oof';
          });
        }
      };
    });
    const fixture = new URL('santa-visit-test', url).href;
    await page.route(fixture, (route) => route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><link rel="stylesheet" href="/src/style.css">
        <div id="viewport" style="width: 958px; height: 774px"></div>`,
    }));
    await page.goto(fixture);
    await page.evaluate(async () => {
      await import('/ornament-render-probe.js');
      const { createRuntime } = await import('/src/runtime.js');
      Object.defineProperty(window, 'devicePixelRatio', { value: 0.25 });
      let nextFrame;
      let frame = 0;
      let state;
      let score;
      const impacts = [];
      window.requestAnimationFrame = (callback) => { nextFrame = callback; };
      const runtime = createRuntime({
        viewport: document.querySelector('#viewport'),
        onRoundState: (value) => { state = value; },
        onScoreChange: (value) => { score = value; },
      });
      window.addEventListener('pointerdown', runtime.unlockSound, { capture: true });
      runtime.setEnhancedEffects(false);
      runtime.onImpact((impact) => impacts.push(impact.target));
      window.launchSnowMiss = () => runtime.launch({ velocity: { x: 0, y: -10, z: 0 } });
      window.resetSantaRound = () => {
        const random = Math.random;
        Math.random = () => 0;
        runtime.reset();
        Math.random = random;
        impacts.length = 0;
      };
      window.advanceSantaFrames = (count) => {
        for (let step = 0; step < count; step += 1) nextFrame(frame++ * 1000 / 60);
        const { santaVisible, santaGiftCount, santaOrnamentCount } = window.ornamentFrame;
        return { state, score, santaVisible, santaGiftCount, santaOrnamentCount, impacts };
      };
      window.resetSantaRound();
    });

    async function fire(hold, dx, dy) {
      const grab = await page.locator('.ornament-grab-target').boundingBox();
      const x = Math.round(grab.x + grab.width / 2);
      const y = Math.round(grab.y + grab.height / 2);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y + dy);
      await advanceCharge(page, hold);
      await page.mouse.up();
    }

    const advance = (frames) => page.evaluate((n) => window.advanceSantaFrames(n), frames);
    const cues = () => page.evaluate(() => window.santaAudio);
    const knockdown = ['oof', 'thud', 'tumble'];
    assert.equal((await advance(180)).santaVisible, false);

    await fire(290, -35, 17);
    await page.waitForFunction(() => window.visitAudioContext?.state === 'running', undefined, { polling: 10 });
    const disturbed = await advance(45);
    assert.ok(disturbed.impacts.length > 0 && disturbed.impacts.every((target) => target === 'present'));
    assert.equal(disturbed.santaVisible, false);
    assert.deepEqual(await cues(), []);
    const arrived = await advance(345);
    assert.equal(arrived.santaVisible, true);
    assert.equal(arrived.santaGiftCount, 3);
    assert.equal(arrived.santaOrnamentCount, 9);
    assert.deepEqual(await cues(), [
      'arrival', 'ho', 'ho', 'ho', 'present', 'present', 'toss',
    ]);

    await fire(500, 15, 17);
    const hit = await advance(30);
    assert.equal(hit.state, 'santa-hit');
    assert.equal(hit.score, 15_000);
    assert.equal(hit.impacts.filter((target) => target === 'santa').length, 1);
    assert.ok(!hit.impacts.includes('tree'));
    assert.deepEqual((await cues()).filter((cue) => knockdown.includes(cue)), knockdown);

    await advance(22);
    const pose = await page.evaluate(() => ({
      lean: window.ornamentFrame.santaLean,
      head: window.ornamentFrame.santaHeadTurn,
    }));
    assert.ok(pose.lean < -1.4);
    assert.ok(Math.abs(pose.head) > 0.02);
    await advance(85);
    assert.ok(Math.abs(await page.evaluate(() => window.ornamentFrame.santaLean)) < 0.01);

    const departed = await advance(310);
    assert.equal(departed.santaVisible, false);
    assert.equal(departed.santaGiftCount, 3);
    assert.equal(departed.santaOrnamentCount, 9);
    const visitCues = await cues();
    assert.deepEqual(visitCues.filter((cue) => knockdown.includes(cue)), knockdown);
    assert.equal(visitCues.filter((cue) => cue === 'hang').length, 1);

    assert.equal(await page.evaluate(() => window.launchSnowMiss()), true);
    const miss = await advance(12);
    assert.equal(miss.state, 'missed');
    assert.equal(miss.score, 14_000);

    await page.evaluate(() => window.resetSantaRound());
    const reset = await advance(1);
    assert.deepEqual(reset, {
      state: 'ready', score: 0, santaVisible: false, santaGiftCount: 0, santaOrnamentCount: 0, impacts: [],
    });

    await fire(290, -35, 17);
    await page.evaluate(() => { window.santaAudio.length = 0; });
    await page.evaluate(() => {
      for (let i = 0; i < 150 && !window.ornamentFrame.santaVisible; i += 1) window.advanceSantaFrames(1);
      window.resetSantaRound();
    });
    const afterReset = await cues();
    assert.ok(afterReset.includes('arrival'));
    assert.ok(afterReset.includes('cut'));
    assert.deepEqual(await advance(650), reset);
    assert.deepEqual(await cues(), afterReset);
  }, [renderProbe]);
});

test('side trees catch direct shots and announce a 10x main-tree ricochet', async () => {
  await withBrowserPage(async (page, url) => {
    await installChargeClock(page);
    await page.addInitScript(() => {
      let callback;
      let frame = 0;
      window.requestAnimationFrame = (next) => { callback = next; };
      window.advanceFrame = () => callback(frame++ * 1000 / 60);
    });

    for (const ricochet of [false, true]) {
      await page.setViewportSize(ricochet ? { width: 390, height: 844 } : { width: 1000, height: 800 });
      await page.emulateMedia({ reducedMotion: ricochet ? 'reduce' : 'no-preference' });
      await openPlayfield(page, url);
      const grab = await page.evaluate(async () => {
        await import('/ornament-render-probe.js');
        const fx = document.querySelector('#effects');
        if (fx.getAttribute('aria-pressed') === 'true') fx.click();
        window.advanceFrame();
        return window.ornamentFrame.readyPoint;
      });
      const canvas = await page.locator('canvas').boundingBox();
      const scale = Math.max(200, Math.min(canvas.width, canvas.height)) / 780;
      // At half draw, aim past the right edge for a direct hit or skim the left foliage.
      const end = {
        x: grab.x + (ricochet ? -41 : 83) * scale,
        y: grab.y + (ricochet ? 11 : -5) * scale,
      };
      if (ricochet) {
        const touch = await touchInput(page);
        await touch('touchStart', [grab]);
        await touch('touchMove', [end]);
        await advanceCharge(page, 500);
        await touch('touchEnd');
      } else {
        await page.mouse.move(grab.x, grab.y);
        await page.mouse.down();
        await page.mouse.move(end.x, end.y);
        await advanceCharge(page, 500);
        await page.mouse.up();
      }

      const result = await page.evaluate((ricochet) => {
        const score = document.querySelector('#chaos-score-value');
        const award = () => document.querySelector(
          ricochet ? '.ricochet-award' : '.score-flights > span');
        for (let step = 0; step < 110 && !award(); step += 1) window.advanceFrame();
        const label = award();
        const bounds = label?.getBoundingClientRect();
        const playfield = document.querySelector('#viewport').getBoundingClientRect();
        const result = {
          award: label?.textContent,
          onScreen: bounds && bounds.width > 0 && bounds.height > 0 &&
            bounds.left >= playfield.left && bounds.right <= playfield.right &&
            bounds.top >= playfield.top && bounds.bottom <= playfield.bottom,
          attached: window.ornamentFrame.attached,
          attachmentOnScreen: window.ornamentFrame.attachedPoint &&
            playfield.left < window.ornamentFrame.attachedPoint.x && window.ornamentFrame.attachedPoint.x < playfield.right &&
            playfield.top < window.ornamentFrame.attachedPoint.y && window.ornamentFrame.attachedPoint.y < playfield.bottom,
          announcement: document.querySelector('.score-flights + [role="status"]').textContent,
          status: document.querySelector('#round-status').textContent,
        };
        for (let step = 0; step < 100 && award(); step += 1) {
          const previousScore = Number(score.textContent);
          window.advanceFrame();
          if (!label?.isConnected) result.arrivalPoints = Number(score.textContent) - previousScore;
        }
        result.score = Number(score.textContent);
        result.stillAttached = window.ornamentFrame.attached;
        document.querySelector('#reset').click();
        window.advanceFrame();
        result.resetScore = score.textContent;
        result.resetAttachments = window.ornamentFrame.attachmentCount;
        return result;
      }, ricochet);

      assert.equal(result.award, ricochet ? '10x +50,000' : '+5,000');
      assert.ok(result.onScreen);
      assert.ok(result.attachmentOnScreen);
      assert.equal(result.announcement, ricochet ? 'Ricochet bonus. 10 times points. Plus 50,000.' : '');
      assert.equal(result.attached?.parentName, ricochet ? 'side-tree-0' : 'side-tree-1');
      assert.deepEqual(result.stillAttached, result.attached);
      assert.equal(result.status, ricochet ? 'Tree hit' : 'Side tree hit');
      assert.equal(result.arrivalPoints, ricochet ? 50_000 : 5_000);
      if (ricochet) assert.ok(result.score >= 60_000);
      else assert.equal(result.score, 5_000);
      assert.equal(result.resetScore, '000000');
      assert.equal(result.resetAttachments, 0);
    }
  }, [renderProbe]);
});

test('a second side-tree shot replaces the attachment and the loose ornament falls after reload', async () => {
  await withBrowserPage(async (page, url) => {
    await installChargeClock(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      let callback;
      let frame = 0;
      window.requestAnimationFrame = (next) => { callback = next; };
      window.advanceFrame = () => callback(frame++ * 1000 / 60);
    });
    await openPlayfield(page, url);
    await page.evaluate(async () => {
      await import('/ornament-render-probe.js');
      const fx = document.querySelector('#effects');
      if (fx.getAttribute('aria-pressed') === 'true') fx.click();
      window.advanceFrame();
    });
    const canvas = await page.locator('canvas').boundingBox();
    const scale = Math.min(canvas.width, canvas.height) / 780;
    const hitSideTree = async () => {
      const grab = await page.evaluate(() => window.ornamentFrame.readyPoint);
      await page.mouse.move(grab.x, grab.y);
      await page.mouse.down();
      await page.mouse.move(grab.x + 83 * scale, grab.y - 5 * scale);
      await advanceCharge(page, 500);
      await page.mouse.up();
      return page.evaluate(() => {
        const status = document.querySelector('#round-status');
        for (let frame = 0; frame < 110 && status.textContent === 'In flight'; frame += 1) window.advanceFrame();
        return { ...window.ornamentFrame, status: status.textContent };
      });
    };

    const first = await hitSideTree();
    assert.equal(first.attached?.parentName, 'side-tree-1');
    const second = await hitSideTree();
    assert.equal(second.status, 'Side tree hit');
    assert.deepEqual(second.attached?.worldPosition, first.attached.worldPosition);
    assert.equal(second.attachmentCount, 1);
    assert.equal(second.looseFiredPositions.length, 1);

    const settled = await page.evaluate(() => {
      for (let frame = 0; frame < 150; frame += 1) window.advanceFrame();
      return { ...window.ornamentFrame, score: document.querySelector('#chaos-score-value').textContent };
    });
    assert.equal(settled.attachmentCount, 1);
    assert.equal(settled.looseFiredPositions.length, 1);
    assert.ok(Math.abs(settled.looseFiredPositions[0][1] - groundY - projectileRadius) < 0.01);
    assert.equal(settled.score, '015000');
  }, [renderProbe]);
});

test('a real mouse drag sticks to the visible left, right, and far grove trees', async () => {
  await withBrowserPage(async (page, url) => {
    await installChargeClock(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      let callback;
      let frame = 0;
      window.requestAnimationFrame = (next) => { callback = next; };
      window.advanceFrame = (steps = 1) => callback((frame += steps) * 1000 / 60);
    });
    await page.setViewportSize({ width: 1280, height: 720 });
    await openPlayfield(page, url);
    await page.evaluate(async () => {
      await import('/ornament-render-probe.js');
      const fx = document.querySelector('#effects');
      if (fx.getAttribute('aria-pressed') === 'true') fx.click();
      window.advanceFrame();
    });

    const shots = [
      { x: -8.3, z: treeZ - 3.8, dx: -134, dy: 8 },
      { x: 7.4, z: treeZ - 2.8, dx: 91, dy: -1 },
      { x: 17, z: treeZ - 8.5, dx: 146, dy: -37, far: true },
    ];
    for (const { x, z, dx, dy, far } of shots) {
      const index = sideTrees.findIndex((tree) => tree.x === x && tree.z === z);
      const grab = await page.evaluate(() => window.ornamentFrame.readyPoint);
      await page.mouse.move(grab.x, grab.y);
      await page.mouse.down();
      await page.mouse.move(grab.x + dx, grab.y + dy);
      await advanceCharge(page, 600);
      const aim = await page.evaluate(() => {
        window.advanceFrame();
        return window.ornamentFrame.aimEndpoint?.worldPosition;
      });
      assert.ok(aim, 'The laser shows the first contact while charging.');
      assert.ok(aim[1] > 0 && Math.hypot(aim[0] - x, aim[2] - z) < sideTrees[index].height * 0.24,
        `The sight stops on the foliage of tree ${index} at ${aim}.`);
      await page.mouse.up();

      const result = await page.evaluate(() => {
        const score = document.querySelector('#chaos-score-value');
        const status = document.querySelector('#round-status');
        for (let step = 0; step < 100 && score.textContent === '000000'; step += 4) window.advanceFrame(4);
        const attached = window.ornamentFrame.attached;
        const hit = { score: score.textContent, status: status.textContent, attached };
        window.advanceFrame(4);
        hit.stillAttached = window.ornamentFrame.attached;
        document.querySelector('#reset').click();
        window.advanceFrame();
        hit.resetAttachments = window.ornamentFrame.attachmentCount;
        return hit;
      });

      assert.equal(result.status, 'Side tree hit');
      assert.equal(result.attached?.parentName, `side-tree-${index}`);
      if (far) assert.ok(Math.hypot(...result.attached.worldPosition) > 25);
      assert.deepEqual(result.stillAttached, result.attached);
      assert.equal(result.score, '005000');
      assert.equal(result.resetAttachments, 0);
    }
  }, [renderProbe]);
});

test('Frosty plays one short victory melody with Music off and Reset cuts it', async () => {
  await withBrowserPage(async (page, url) => {
    await page.addInitScript(() => {
      const AudioContext = window.AudioContext;
      const OscillatorNode = window.OscillatorNode;
      window.frostyNotes = [];
      window.frostyCuts = 0;
      window.AudioContext = class extends AudioContext {
        constructor() {
          super();
          window.frostyAudio = this;
        }
        createOscillator() {
          const node = super.createOscillator();
          node.start = (time) => {
            if (node.type === 'sine') window.frostyNotes.push({ start: time });
            OscillatorNode.prototype.start.call(node, time);
          };
          node.stop = (...args) => {
            if (node.type === 'sine') {
              if (args.length) window.frostyNotes.at(-1).end = args[0];
              else window.frostyCuts += 1;
            }
            OscillatorNode.prototype.stop.apply(node, args);
          };
          return node;
        }
      };
      Math.random = () => 0;
      let callback;
      let now = 0;
      window.requestAnimationFrame = (next) => { callback = next; };
      window.advanceFrame = () => callback(now += 75);
    });
    await page.goto(url);
    await page.getByRole('button', { name: 'Music', exact: true }).click();
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await createTestFile(page);
    await page.waitForFunction(() => window.frostyAudio?.state === 'running', undefined, { polling: 10 });
    const result = await page.evaluate(async () => {
      const fx = document.querySelector('#effects');
      if (fx.getAttribute('aria-pressed') === 'true') fx.click();
      const { Scene } = await import('/ornament-render-probe.js');
      Scene.prototype.onBeforeRender = function (renderer, scene, camera) {
        camera.layers.disableAll();
      };
      for (let frame = 0; frame < 300 && !window.frostyNotes.length; frame += 1) window.advanceFrame();
      const notes = window.frostyNotes.slice();
      document.querySelector('#reset').click();
      const cuts = window.frostyCuts;
      document.querySelector('#sound').click();
      for (let frame = 0; frame < 300; frame += 1) window.advanceFrame();
      return { notes, cuts, afterMute: window.frostyNotes.length };
    });
    assert.equal(result.notes.length, 16);
    const duration = Math.max(...result.notes.map(({ end }) => end)) - result.notes[0].start;
    assert.ok(duration >= 2.3 && duration <= 2.5);
    assert.ok(result.cuts > 0);
    assert.equal(result.afterMute, result.notes.length);
    assert.equal(await page.locator('#chaos-score-value').textContent(), '000000');
  }, [renderProbe]);
});

test('Frosty escapes 50% faster and reacts to fired ammo through repeat rescues', async () => {
  await withBrowserPage(async (page, url) => {
    await installChargeClock(page);
    await page.addInitScript(() => {
      let callback;
      let frameTime = 0;
      Math.random = () => 0;
      window.ammoRoll = 0.1;
      window.ornamentAmmoRandom = () => window.ammoRoll;
      window.requestAnimationFrame = (next) => { callback = next; };
      window.advanceFrame = (step = 1000 / 60) => callback((frameTime += step));
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openPlayfield(page, url);
    const menu = page.getByRole('button', { name: 'Game menu' });
    const reset = page.getByRole('button', { name: 'Reset' });
    await menu.click();
    const fx = page.getByRole('button', { name: 'Enhanced effects' });
    if (await fx.isVisible() && await fx.getAttribute('aria-pressed') === 'true') await fx.click();
    await menu.press('Escape');
    await page.evaluate(async () => {
      const { Scene } = await import('/ornament-render-probe.js');
      const probe = Scene.prototype.onBeforeRender;
      Scene.prototype.onBeforeRender = function (...args) {
        probe.apply(this, args);
        // Fast-forward the round without drawing clearing geometry on every synthetic frame.
        args[2].layers.disableAll();
      };
    });

    async function takeShot(targetY, expectedStatus) {
      const { target, grab, size, walkSpeed } = await page.evaluate(() => {
        let previous;
        for (let i = 0; i < 360; i += 1) {
          window.advanceFrame(75);
          const position = window.frostyFrame.position;
          if (previous && position && position[0] >= -1.8 && position[0] < -1.4) {
            const { width, height } = document.querySelector('canvas').getBoundingClientRect();
            const target = position.map((value, axis) => value + (value - previous[axis]) * 0.165 / 0.075);
            const walkSpeed = Math.hypot(...position.map((value, axis) => value - previous[axis])) / 0.075;
            return { target, grab: window.ornamentFrame.readyPoint, size: Math.min(width, height), walkSpeed };
          }
          previous = position;
        }
        throw new Error('Frosty did not cross the aim lane');
      });
      const dx = target[0] - (launchOrigin.x - launchForward.x * maxPull);
      const dz = target[2] - (launchOrigin.z - launchForward.z * maxPull);
      const distance = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx * -launchForward.z + dz * launchForward.x,
        dx * launchForward.x + dz * launchForward.z);
      const pitch = Math.atan2(targetY - launchOrigin.y + 0.5 * 9.81 * (distance / 90) ** 2, distance);
      const pixelsPerRadian = 1.5 * size / Math.PI;
      await page.mouse.move(grab.x, grab.y);
      await page.mouse.down();
      await advanceCharge(page, 1000);
      await page.mouse.move(grab.x + yaw * pixelsPerRadian, grab.y - pitch * pixelsPerRadian);
      await page.mouse.up();
      const contact = await page.evaluate(() => {
        const status = document.querySelector('#round-status');
        for (let i = 0; i < 60 && status.textContent === 'In flight'; i += 1) window.advanceFrame();
        const shot = window.ornamentShots.at(-1);
        // Keep later rebounds from adding unrelated tree points to the Frosty totals.
        if (status.textContent.startsWith('Frosty')) shot.redirect({ x: -26, y: 1, z: 0 }, { x: -5, y: 0, z: 0 });
        return { state: status.textContent, mass: shot.mass, origin: shot.position, velocity: shot.velocity,
          firstCollision: shot.firstCollision, frosty: window.frostyFrame };
      });
      assert.equal(contact.state, expectedStatus, JSON.stringify({ target, grab, yaw, pitch, contact }));
      assert.equal(contact.mass, 0.5);
      return walkSpeed;
    }

    const sample = (frames) => page.evaluate((count) => {
      for (let i = 0; i < count; i += 1) window.advanceFrame();
      const score = document.querySelector('#chaos-score-value').textContent;
      const overlay = document.querySelector('.score-flights').textContent;
      return { score, overlay, frosty: window.frostyFrame, hats: window.snowmanHats,
        ammo: window.ornamentFrame.models[0].name };
    }, frames);

    async function hitWornHat(owner, expectedStatus) {
      assert.ok(await page.evaluate(() => window.launchPreset()));
      const result = await page.evaluate((hatOwner) => {
        const [x, y, z] = hatOwner === 'Frosty' ? window.frostyFrame.hat : window.snowmanHats.rescuerHat;
        const shot = window.ornamentShots.at(-1);
        // Use a controlled flight from the loaded ammo to target the moving hat at close range.
        shot.redirect({ x, y: y + 0.13, z: z + 1.2 }, { x: 0, y: 0, z: -45 });
        const status = document.querySelector('#round-status');
        for (let i = 0; i < 20 && status.textContent === 'In flight'; i += 1) window.advanceFrame();
        shot.redirect({ x: -26, y: 1, z: 0 }, { x: -5, y: 0, z: 0 });
        return status.textContent;
      }, owner);
      assert.equal(result, expectedStatus);
    }

    const loadIceViaMiss = () => page.evaluate(() => {
      window.ammoRoll = 0.199;
      window.launchPreset();
      window.ornamentShots.at(-1).redirect({ x: 7, y: 0.32, z: 0 }, { x: 0, y: -8, z: 0 });
      window.advanceFrame();
      window.advanceFrame();
      window.ammoRoll = 0.2;
      return window.ornamentFrame.models[0].name;
    });

    async function interruptRescuer(expectedStatus) {
      await page.evaluate(() => {
        // Wait until the first rescuer has lifted Frosty's hat clear of the snow.
        for (let i = 0; i < 720; i += 1) {
          window.advanceFrame();
          if (window.snowmanHats.rescuerHat && window.frostyFrame.hat[1] > 1.15) return;
        }
        throw new Error('The first rescuer did not pick up Frosty’s hat');
      });
      await hitWornHat('rescuer', expectedStatus);
    }

    const observeCallout = (phrase) => page.evaluate((message) => {
      const flights = document.querySelector('.score-flights');
      for (let i = 0; i < 1_200; i += 1) {
        window.advanceFrame();
        if (flights.textContent.includes(message)) {
          return { text: flights.textContent, frosty: window.frostyFrame, hats: window.snowmanHats };
        }
      }
      throw new Error('Expected rescue callout was not shown');
    }, phrase);

    // The ordinary hit still dances and scores normally while the next ornament is Ice.
    await takeShot(1.18, 'Frosty hit Ice Bauble loaded. Frozen hit.');
    const start = await sample(1);
    assert.equal(start.ammo, 'Ice bauble');
    assert.equal(start.frosty.frozen, false);
    assert.ok(start.hats.frostyUp > 0.99 && start.hats.brimBelowCrown);
    const danced = await sample(11);
    assert.ok(Math.abs(start.frosty.position[0] - danced.frosty.position[0]) > 0.08);
    assert.equal((await sample(50)).score, '010000');

    await menu.click();
    await reset.click();
    assert.notEqual((await sample(1)).ammo, 'Ice bauble');
    await page.evaluate(() => { window.ammoRoll = 0.2; });
    const walkSpeed = await takeShot(frostyShape.hat.y + 0.13, 'Frosty lost his hat');
    const dropped = await sample(110);
    assert.ok(dropped.frosty.hat[1] < 0.6);
    assert.equal(dropped.score, '010000');
    assert.equal(dropped.frosty.rescuer, false);
    assert.equal((await sample(135)).frosty.rescuer, false);
    await interruptRescuer('Rescuer lost his hat');
    const interrupted = await sample(110);
    assert.equal(interrupted.score, '020000');
    assert.ok(interrupted.frosty.hat[1] < 0.6);
    assert.ok(interrupted.hats.rescuerHat[1] < 0.6);
    assert.equal(interrupted.hats.replacement, null);

    const rescued = await observeCallout('Frosty rescued');
    assert.ok(rescued.frosty.hat[1] >= 2.2 && rescued.hats.frostyUp > 0.99 && rescued.hats.brimBelowCrown);
    assert.ok(rescued.hats.replacement);
    const escaping = await sample(8);
    const escapeSpeed = Math.hypot(...escaping.frosty.position.map((value, axis) =>
      value - rescued.frosty.position[axis])) / (8 / 60);
    assert.ok(Math.abs(escapeSpeed / walkSpeed - 1.5) < 1e-6, `Escape speed ratio was ${escapeSpeed / walkSpeed}`);
    assert.ok(escaping.frosty.position[0] > rescued.frosty.position[0]);
    await hitWornHat('Frosty', 'Frosty lost his hat');
    const strandedAgain = await sample(60);
    assert.ok(strandedAgain.frosty.hat[1] < 0.6);
    assert.equal(strandedAgain.score, '030000');

    const helperRescued = await observeCallout('Rescuer rescued');
    assert.ok(helperRescued.hats.rescuerHat[1] >= 2.2 && helperRescued.hats.rescuerUp > 0.99);
    const rescuedAgain = await observeCallout('Frosty rescued');
    assert.ok(rescuedAgain.frosty.hat[1] >= 2.2);
    const afterExit = await sample(360);
    assert.equal(afterExit.score, '030000');
    assert.equal(afterExit.frosty.position, null);

    await menu.click();
    await reset.click();
    assert.equal(await loadIceViaMiss(), 'Ice bauble');
    // The Ice hit still freezes Frosty while the next ornament is standard.
    await takeShot(1.18, 'Frosty frozen');
    const frozen = await sample(90);
    assert.equal(frozen.score, '049000');
    assert.notEqual(frozen.ammo, 'Ice bauble');
    assert.equal(frozen.frosty.frozen, true);
    assert.equal(await loadIceViaMiss(), 'Ice bauble');
    await interruptRescuer('Rescuer frozen');
    assert.equal((await sample(90)).score, '098000');
    const reversal = await observeCallout('Frosty thawed');
    assert.match(reversal.text, /Frosty thawed −50,000/);
    assert.equal((await sample(90)).score, '048000');
    assert.equal(await loadIceViaMiss(), 'Ice bauble');
    await hitWornHat('Frosty', 'Frosty frozen');
    const refrozen = await sample(90);
    // A third reload miss costs 1,000, and Frosty's repeat freeze earns 50,000.
    assert.equal(refrozen.score, '097000');
    assert.equal(refrozen.frosty.frozen, true);
    assert.notEqual(refrozen.ammo, 'Ice bauble');
    const helperReversal = await observeCallout('Rescuer thawed');
    assert.match(helperReversal.text, /Rescuer thawed −50,000/);
    const repeatReversal = await observeCallout('Frosty thawed');
    assert.match(repeatReversal.text, /Frosty thawed −50,000/);
    assert.equal((await sample(150)).score, '−003000');

    await menu.click();
    await reset.click();
    assert.equal(await loadIceViaMiss(), 'Ice bauble');
    await takeShot(1.18, 'Frosty frozen');
    assert.equal(await loadIceViaMiss(), 'Ice bauble');
    await interruptRescuer('Rescuer frozen');
    await menu.click();
    await reset.click();
    const cleared = await sample(360);
    assert.equal(cleared.score, '000000');
    assert.equal(cleared.overlay, '');
    assert.deepEqual(cleared.frosty, { position: null, hat: null, rescuer: false, frozen: false });
    assert.notEqual(cleared.ammo, 'Ice bauble');
    assert.equal(cleared.hats.rescuerHat, null);
    assert.equal(cleared.hats.replacement, null);
  }, [renderProbe]);
});

test('a real-time pointer shot just below Frosty’s brim knocks off his hat', async () => {
  await withBrowserPage(async (page, url) => {
    await page.setViewportSize({ width: 640, height: 480 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openPlayfield(page, url);
    const menu = page.getByRole('button', { name: 'Game menu' });
    await menu.click();
    const fx = page.getByRole('button', { name: 'Enhanced effects' });
    if (await fx.isVisible() && await fx.getAttribute('aria-pressed') === 'true') await fx.click();
    await menu.press('Escape');
    await page.evaluate(async () => {
      const { Scene } = await import('/ornament-render-probe.js');
      const probe = Scene.prototype.onBeforeRender;
      Scene.prototype.onBeforeRender = function (renderer, scene, camera) {
        probe.call(this, renderer, scene, camera);
        const previous = window.frostyAimSample;
        const position = window.frostyFrame.position;
        const now = performance.now();
        const dt = Math.min(0.08, (now - previous?.now) / 1000);
        const velocity = position && previous?.position && dt > 0 ?
          position.map((axis, index) => (axis - previous.position[index]) / dt) : null;
        const reindeer = scene.getObjectByName('reindeer');
        window.frostyAimSample = { position, velocity, now, reindeerX: reindeer.visible ? reindeer.position.x : Infinity };
      };
    });

    const pointer = await page.context().newCDPSession(page);

    async function fireAtHead() {
      await page.waitForFunction(() => {
        const frame = window.frostyAimSample;
        return Math.abs(frame?.position?.[0]) < 4 && Math.abs(frame.reindeerX) > 6;
      }, null, { timeout: 65_000 });
      const grab = await page.evaluate(() => window.ornamentFrame.readyPoint);
      await page.mouse.move(grab.x, grab.y);
      const earlierShots = await page.evaluate(() => window.ornamentShots.length);
      await page.mouse.down();
      const draw = page.getByRole('meter', { name: 'Draw' });
      await draw.waitFor();
      const drawAtRelease = await page.waitForFunction(() => {
        const charge = document.querySelector('meter').value / 100;
        if (charge < 0.87) return;
        const { velocity } = window.frostyAimSample;
        if (!velocity?.[0]) return;
        const { width, height } = document.querySelector('canvas').getBoundingClientRect();
        return { hat: window.frostyFrame.hat, velocity, width, height, charge };
      });
      const aim = await drawAtRelease.jsonValue();
      const origin = [launchOrigin.x - launchForward.x * aim.charge * maxPull,
        launchOrigin.z - launchForward.z * aim.charge * maxPull];
      const flightTime = Math.hypot(aim.hat[0] - origin[0], aim.hat[2] - origin[1]) / (90 * aim.charge);
      const dx = aim.hat[0] + aim.velocity[0] * (flightTime + 0.03) - origin[0];
      const dz = aim.hat[2] + aim.velocity[2] * (flightTime + 0.03) - origin[1];
      const yaw = Math.atan2(dx * -launchForward.z + dz * launchForward.x,
        dx * launchForward.x + dz * launchForward.z);
      const pitch = Math.atan2(aim.hat[1] - 0.54 - launchOrigin.y + 0.5 * 9.81 * flightTime ** 2, Math.hypot(dx, dz));
      const pixelsPerRadian = 1.5 * Math.min(aim.width, aim.height) / Math.PI;
      await pointer.send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x: grab.x + yaw * pixelsPerRadian,
        y: grab.y - pitch * pixelsPerRadian,
        button: 'left',
        clickCount: 1,
      });

      const result = await page.waitForFunction((earlierShots) => {
        const status = document.querySelector('#round-status').textContent;
        if (window.ornamentShots.length > earlierShots && status !== 'In flight') return {
          status, shot: window.ornamentShots.at(-1), frosty: window.frostyFrame,
        };
      }, earlierShots);
      return { aim, impact: await result.jsonValue() };
    }

    const attempts = [];
    let result;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (attempt) {
        await menu.click();
        await page.getByRole('button', { name: 'Reset' }).click();
      }
      const shot = await fireAtHead();
      attempts.push(shot);
      const contacts = shot.impact.shot.snowmanContacts;
      // Only a head hit with no direct hat contact exercises the new rule.
      if (contacts.includes('head') && !contacts.includes('hat')) {
        result = shot;
        break;
      }
    }
    assert.ok(result, `No head contact without a hat contact: ${JSON.stringify(attempts)}`);
    assert.match(result.impact.status, /^Frosty lost his hat/, JSON.stringify(result));
    await page.waitForFunction(() => window.frostyFrame.hat?.[1] < 0.7);
  }, [renderProbe], { fixedAmmo: false });
});

test('pointer shots can freeze a hatless snowman and strand rescuers during approach and carry', async () => {
  await withBrowserPage(async (page, url) => {
    await installChargeClock(page);
    await page.addInitScript(() => {
      let next;
      let clock = 0;
      Math.random = () => 0;
      window.requestAnimationFrame = (callback) => { next = callback; };
      window.advanceFrame = () => next(clock += 1000 / 60);
      window.ornamentAmmoRandom = () => window.ammoRoll ?? 0.5;
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openPlayfield(page, url);
    await page.evaluate(async () => {
      const { Scene } = await import('/ornament-render-probe.js');
      const probe = Scene.prototype.onBeforeRender;
      Scene.prototype.onBeforeRender = function (...args) {
        probe.apply(this, args);
        // Keep the simulation and pointer path intact while advancing the test clock.
        args[2].layers.disableAll();
      };
      const fx = document.querySelector('#effects');
      if (fx.getAttribute('aria-pressed') === 'true') fx.click();
      window.advanceFrame();
    });

    async function fireAt(actor, targetY, { afterX, carrying = false, reload = 0.5 } = {}) {
      const aim = await page.evaluate(({ actor, afterX, carrying, reload }) => {
        window.ammoRoll = reload;
        let previous;
        for (let frame = 0; frame < 1_500; frame += 1) {
          window.advanceFrame();
          const position = actor === 'frosty' ? window.frostyFrame.position : window.snowmanHats[actor];
          const carriedHat = window.frostyFrame.hat;
          if (previous && position && (afterX === undefined || position[0] >= afterX) &&
              (!carrying || (carriedHat[1] > 1.3 && carriedHat[1] < 1.6))) {
            const { width, height } = document.querySelector('canvas').getBoundingClientRect();
            return {
              position, velocity: position.map((axis, index) => (axis - previous[index]) * 60),
              grab: window.ornamentFrame.readyPoint, pixelsPerRadian: 1.5 * Math.min(width, height) / Math.PI,
            };
          }
          previous = position;
        }
        throw new Error('The snowman did not reach the requested position');
      }, { actor, afterX, carrying, reload });
      const x = launchOrigin.x - launchForward.x * maxPull;
      const z = launchOrigin.z - launchForward.z * maxPull;
      const flightTime = Math.hypot(aim.position[0] - x, aim.position[2] - z) / 90;
      const dx = aim.position[0] + aim.velocity[0] * flightTime - x;
      const dz = aim.position[2] + aim.velocity[2] * flightTime - z;
      const yaw = Math.atan2(-dx * launchForward.z + dz * launchForward.x,
        dx * launchForward.x + dz * launchForward.z);
      const pitch = Math.atan2(targetY - launchOrigin.y + 0.5 * 9.81 * flightTime ** 2, Math.hypot(dx, dz));
      await page.mouse.move(aim.grab.x, aim.grab.y);
      await page.mouse.down();
      await advanceCharge(page, 1000);
      await page.mouse.move(aim.grab.x + yaw * aim.pixelsPerRadian, aim.grab.y - pitch * aim.pixelsPerRadian);
      await page.mouse.up();
      return page.evaluate(() => {
        const status = document.querySelector('#round-status');
        for (let frame = 0; frame < 120 && status.textContent === 'In flight'; frame += 1) window.advanceFrame();
        return {
          status: status.textContent,
          contacts: window.ornamentShots.at(-1).snowmanContacts,
          awards: Array.from(document.querySelectorAll('.score-flights span'), (label) => label.textContent),
          frosty: window.frostyFrame,
          hats: window.snowmanHats,
        };
      });
    }

    const sample = (frames) => page.evaluate((frames) => {
      for (let i = 0; i < frames; i += 1) window.advanceFrame();
      return {
        score: document.querySelector('#chaos-score-value').textContent,
        frosty: window.frostyFrame, hats: window.snowmanHats,
      };
    }, frames);

    const knockedOff = await fireAt('frosty', 2.44, { afterX: -1.8 });
    assert.match(knockedOff.status, /^Frosty lost his hat/);
    assert.ok(knockedOff.contacts.includes('hat'));
    const stranded = await sample(55);
    const normal = await fireAt('frosty', 1.18, { reload: 0.15 });
    assert.match(normal.status, /^Frosty hit/, JSON.stringify(normal));
    assert.deepEqual(normal.contacts, ['torso']);
    assert.ok(Math.abs((await sample(6)).frosty.position[0] - stranded.frosty.position[0]) > 0.04);
    assert.equal((await sample(50)).score, '020000');

    const ice = await fireAt('frosty', 1.18, { reload: 0.15 });
    assert.match(ice.status, /^Frosty frozen/);
    assert.deepEqual(ice.contacts, ['torso']);
    assert.equal((await sample(90)).score, '070000');
    assert.equal((await sample(1)).frosty.frozen, true);
    const repeatIce = await fireAt('frosty', 1.18);
    assert.equal(repeatIce.status, 'Frosty frozen');
    assert.deepEqual(repeatIce.contacts, ['torso']);
    assert.equal((await sample(90)).score, '070000');

    const torso = await fireAt('rescuer', 1.18, { afterX: -8 });
    assert.equal(torso.status, 'Rescuer hit');
    assert.deepEqual(torso.contacts, ['torso']);
    assert.ok(Math.abs((await sample(4)).hats.rescuer[0] - torso.hats.rescuer[0]) > 0.04);

    const approaching = await fireAt('rescuer', 1.75, { afterX: -6 });
    assert.equal(approaching.status, 'Rescuer lost his hat');
    assert.ok(approaching.contacts.includes('head') && !approaching.contacts.includes('hat'));
    assert.ok(approaching.awards.includes('+10,000'));
    assert.ok((await sample(55)).hats.rescuerHat[1] < 0.7);

    const hatlessRescuer = await fireAt('rescuer', 1.75);
    assert.equal(hatlessRescuer.status, 'Rescuer hit');
    assert.ok(hatlessRescuer.contacts.includes('head') && !hatlessRescuer.contacts.includes('hat'));
    assert.ok(hatlessRescuer.awards.includes('+10,000'));

    const carrying = await fireAt('replacement', 2.45, { carrying: true });
    assert.equal(carrying.status, 'Rescuer lost his hat');
    assert.ok(carrying.contacts.includes('hat'));
    assert.ok(carrying.awards.includes('+10,000'));
    const queued = await sample(105);
    assert.ok([queued.frosty.position, queued.hats.rescuer, queued.hats.replacement].every(Boolean));
    assert.ok([queued.frosty.hat, queued.hats.rescuerHat, queued.hats.replacementHat].every((hat) => hat[1] < 0.7));
    // The shots can rebound into other targets. Let all earlier score flights settle before the thaw.
    const beforeThaw = Number((await sample(155)).score);
    await page.evaluate(() => {
      for (let frame = 0; frame < 1_500; frame += 1) {
        window.advanceFrame();
        if (document.querySelector('.score-flights').textContent.includes('Frosty thawed −50,000')) return;
      }
      throw new Error('The next rescuer did not thaw Frosty');
    });
    assert.equal(Number((await sample(100)).score), beforeThaw - 50_000);
  }, [renderProbe]);
});

async function assertResultActionsAtEdges(page) {
  const { leftInset, rightInset, gap, rowOffset } = await page.locator('.result-actions').evaluate((footer) => {
    const bounds = footer.getBoundingClientRect();
    const retry = footer.querySelector('#attempt-retry').getBoundingClientRect();
    const primary = footer.querySelector('#attempt-map').getBoundingClientRect();
    const style = getComputedStyle(footer);
    return {
      leftInset: retry.left - bounds.left - parseFloat(style.paddingLeft),
      rightInset: bounds.right - primary.right - parseFloat(style.paddingRight),
      gap: primary.left - retry.right,
      rowOffset: retry.top - primary.top,
    };
  });
  assert.ok(Math.abs(leftInset) < 1, 'Retry hugs the left edge');
  assert.ok(Math.abs(rightInset) < 1, 'The primary action hugs the right edge');
  assert.ok(gap >= 8 && Math.abs(rowOffset) < 1, 'The buttons share one row with a gap');
}

async function aimCampaignShot(field, draw, yaw, pitch) {
  await field.focus();
  // Batch the steering keys so only the test's fixed ticks determine the medal.
  await field.evaluate((element, keys) => {
    for (const key of keys) element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  }, [
    ...Array((100 - draw) / 5).fill('-'),
    ...Array(Math.abs(yaw)).fill(yaw < 0 ? 'ArrowLeft' : 'ArrowRight'),
    ...Array(Math.abs(pitch)).fill(pitch < 0 ? 'ArrowDown' : 'ArrowUp'),
  ]);
  await field.press('Enter');
}

const campaignSimulationOnly = {
  name: 'test-campaign-simulation-only',
  transform(source, id) {
    if (!id.endsWith('/src/runtime.js')) return;
    // Fixed-tick campaign replays still simulate and update the UI on each frame.
    // Skip drawing the synthetic frames so software WebGL cannot backlog input.
    return source.replace(
      '    if (bloom) bloom.render(renderCamera, elapsed);\n    else renderer.render(scene, renderCamera);',
      '',
    );
  },
};

test('the atlas uncovers locations, saves campaign clears by slot, and retains Free Play', async () => {
  await withBrowserPage(async (page, url) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      let callback;
      let now = 0;
      window.requestAnimationFrame = (next) => { callback = next; };
      window.advanceFrames = (count, duration = 75) => {
        for (let frame = 0; frame < count; frame += 1) callback(now += duration);
      };
    });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const field = page.getByRole('region', { name: 'Playfield' });
    const pins = page.getByRole('group', { name: 'Discovered locations' }).getByRole('button');
    const result = page.getByRole('dialog');
    const playLevel = button('Play level');
    const medalRows = page.getByRole('list', { name: 'Medal times' }).getByRole('listitem');
    const assertSelectedLocation = async (id, name) => {
      const selected = pins.and(page.getByRole('button', { pressed: true }));
      assert.deepEqual(await selected.evaluateAll((nodes) => nodes.map((pin) => Number(pin.dataset.level))), [id]);
      assert.equal(await selected.evaluate((pin) => pin === document.activeElement), true);
      assert.equal(await page.locator('#briefing-title').textContent(), name);
    };
    const assertBriefingMedals = async (earnedTiers) => {
      assert.equal(await medalRows.count(), 3);
      for (const [index, name] of ['Bronze', 'Silver', 'Gold'].entries()) {
        const row = medalRows.nth(index);
        const icon = row.locator('.briefing-medal-icon');
        const earned = index < earnedTiers;
        assert.equal(await icon.isVisible(), true);
        assert.equal(await icon.evaluate((element) => getComputedStyle(element).filter),
          earned ? 'none' : 'grayscale(1)');
        const accessible = await row.ariaSnapshot();
        assert.match(accessible, new RegExp(`\\b${name}\\b`));
        assert.match(accessible, earned ? /\bEarned\b/ : /\bUnearned\b/);
        assert.doesNotMatch(accessible, /★|✓/);
      }
    };
    const createFile = async (slot, name) => {
      await button(`Slot ${slot}, New game`).tap();
      await page.getByLabel('Player name').fill(name);
      await button('Start game').tap();
    };
    const disableFX = async () => {
      const effects = page.locator('#effects');
      if (await effects.getAttribute('aria-pressed') === 'true') await effects.evaluate((element) => element.click());
    };

    await page.goto(url);
    await button('Play').tap();
    await createFile(1, 'Tester');
    assert.equal(await pins.count(), 1);
    assert.equal(await page.locator('canvas').count(), 0);
    assert.equal(await page.locator('#briefing-title').textContent(), 'First Flurry');
    assert.deepEqual(await page.locator('#briefing-goals li').allTextContents(), [
      'First, hit the middle tier with a fresh shot.',
      'Second, hit the left grove fir with a fresh shot.',
    ]);
    assert.match(await page.locator('#briefing-medals').textContent(), /Bronze ≤ 30 s.*Silver ≤ 16 s.*Gold ≤ 8 s/);
    await assertBriefingMedals(0);
    assert.equal(await pins.first().evaluate((pin) => pin === document.activeElement), true);

    await playLevel.tap();
    await button('Game menu').tap();
    assert.equal(await button('Exit to main menu').count(), 0);
    await button('Abandon Level').tap();
    assert.equal(await result.getByRole('heading', { level: 2 }).textContent(), 'Level abandoned');
    const resultGoals = result.locator('#result-goals');
    assert.equal(await resultGoals.getByRole('checkbox', { checked: false }).count(), 2);
    assert.deepEqual(await resultGoals.locator('.goal-progress').allTextContents(), ['Incomplete', 'Incomplete']);
    assert.equal(await button('Continue').count(), 0);
    await button('Back to Map').tap();
    assert.equal(await pins.first().evaluate((pin) => pin === document.activeElement), true);
    assert.equal(await page.locator('canvas').count(), 0);
    await playLevel.tap();
    await disableFX();
    const goals = page.locator('#attempt-goals');
    const middleTier = goals.getByRole('checkbox', { name: 'First, hit the middle tier with a fresh shot.' });
    const leftFir = goals.getByRole('checkbox', { name: 'Second, hit the left grove fir with a fresh shot.' });
    assert.equal(await middleTier.getAttribute('aria-readonly'), 'true');
    assert.match(await goals.locator('[aria-current="step"]').textContent(), /middle tier.*Current/);
    assert.deepEqual(await goals.locator('.goal-progress').allTextContents(), ['Current', 'Locked']);
    await field.press('Enter');
    await page.evaluate(() => window.advanceFrames(15));
    assert.equal(await result.isVisible(), false, 'A single center shot cannot clear First Flurry');
    assert.equal(await middleTier.getAttribute('aria-checked'), 'true');
    assert.equal(await leftFir.getAttribute('aria-checked'), 'false');
    assert.match(await goals.locator('[aria-current="step"]').textContent(), /left grove fir.*Current/);
    assert.deepEqual(await goals.locator('.goal-progress').allTextContents(), ['Complete', 'Current']);
    await aimCampaignShot(field, 100, -15, -2);
    await page.evaluate(() => window.advanceFrames(15));
    assert.equal(await result.getByRole('heading', { level: 2 }).textContent(), 'Gold medal');
    assert.equal(await resultGoals.getByRole('checkbox', { checked: true }).count(), 2);
    assert.match(await result.locator('#result-score').textContent(), /Main fir hit.*Total score/);
    assert.match(await result.locator('#result-records').textContent(), /First medal.*Fastest clear.*High score/);
    assert.match(await result.locator('#result-medals li').first().textContent(), /Gold ≤ 8 s.*under.*Earned/);
    await assertResultActionsAtEdges(page);
    await page.keyboard.press('Tab');
    assert.equal(await button('Retry Level').evaluate((retry) => retry === document.activeElement), true);
    await page.keyboard.press('Tab');
    assert.equal(await button('Continue').evaluate((next) => next === document.activeElement), true);
    await page.keyboard.press('Enter');
    assert.equal(await pins.count(), 2);
    await assertSelectedLocation(2, 'Tinsel Drop');
    await assertBriefingMedals(0);
    await page.keyboard.press('ArrowLeft');
    await assertBriefingMedals(3);
    assert.match(await page.locator('#briefing-record').textContent(), /Best score [\d,]+/);
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('#briefing-title').textContent(), 'Tinsel Drop');
    await assertBriefingMedals(0);

    await playLevel.tap();
    await field.press('=');
    // Begin after the Gold cutoff, with time for the two directed follow-up shots.
    await page.evaluate(() => window.advanceFrames(156, 100));
    await aimCampaignShot(field, 100, 0, 0);
    await page.evaluate(() => window.advanceFrames(25));
    await aimCampaignShot(field, 100, 0, -3);
    await page.evaluate(() => window.advanceFrames(15));
    await aimCampaignShot(field, 100, 11, -2);
    await page.evaluate(() => window.advanceFrames(15));
    assert.equal(await result.getByRole('heading', { level: 2 }).textContent(), 'Silver medal');
    await button('Continue').tap();
    assert.equal(await pins.count(), 3);
    await assertSelectedLocation(3, 'Rip the Ribbon');
    await page.keyboard.press('ArrowLeft');
    await assertBriefingMedals(2);
    await page.keyboard.press('ArrowRight');

    await page.setViewportSize({ width: 1000, height: 800 });
    await playLevel.click();
    await field.press('=');
    // Pass the 24-second Silver cutoff before opening the two gifts.
    await page.evaluate(() => window.advanceFrames(300, 100));
    const waitForReload = async () => {
      await page.evaluate(() => {
        const grab = document.querySelector('.ornament-grab-target');
        const results = document.querySelector('#attempt-result');
        for (let frame = 0; frame < 54 && grab.hidden && !results.open; frame++) {
          window.advanceFrames(1, 1000 / 12);
        }
      });
      const status = await page.locator('#round-status').textContent();
      const outcome = await page.locator('#attempt-summary').textContent();
      assert.equal(await page.locator('.ornament-grab-target').isVisible(), true, `${status} · ${outcome}`);
    };
    const fireAtGift = async (dx, dy) => {
      await waitForReload();
      const grab = await page.locator('.ornament-grab-target').boundingBox();
      const x = Math.round(grab.x + grab.width / 2);
      const y = Math.round(grab.y + grab.height / 2);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y + dy);
      await page.evaluate(() => window.advanceFrames(18, 1000 / 60));
      await page.mouse.up();
      await page.evaluate(() => window.advanceFrames(30, 75));
    };
    await fireAtGift(-52, 19);
    assert.equal(await goals.getByRole('checkbox', { name: /plum gift/, checked: true }).count(), 1);
    assert.equal(await goals.getByRole('checkbox', { name: /red gift/, checked: false }).count(), 1);
    await fireAtGift(52, 19);
    assert.equal(await result.getByRole('heading', { level: 2 }).textContent(), 'Bronze medal');
    await button('Continue').tap();
    assert.equal(await pins.count(), 4);
    await assertSelectedLocation(4, 'Special Delivery');
    await page.keyboard.press('ArrowLeft');
    await assertBriefingMedals(1);
    await playLevel.click();
    await button('Game menu').click();
    await button('Abandon Level').click();
    await button('Back to Map').click();
    await assertSelectedLocation(3, 'Rip the Ribbon');
    await page.keyboard.press('ArrowRight');
    assert.equal(await playLevel.isEnabled(), true);

    await playLevel.click();
    await disableFX();
    await aimCampaignShot(field, 30, -8, -5);
    await page.evaluate(() => window.advanceFrames(92, 83));
    assert.equal(await result.isVisible(), false, 'opening a starting gift must only call Santa');
    assert.equal(await goals.getByRole('checkbox', { name: /call Santa/, checked: true }).count(), 1);
    assert.equal(await goals.getByRole('checkbox', { name: /gifts from that visit/, checked: false }).count(), 1);
    await aimCampaignShot(field, 30, -1, -6);
    await page.evaluate(() => window.advanceFrames(26, 83));
    await waitForReload();
    await aimCampaignShot(field, 30, 12, -5);
    await page.evaluate(() => window.advanceFrames(26, 83));
    await waitForReload();
    await aimCampaignShot(field, 100, 11, -2);
    await page.evaluate(() => window.advanceFrames(18, 83));
    assert.equal(await result.isVisible(), true, await page.locator('#round-status').textContent());
    assert.equal(await result.getByRole('heading', { level: 2 }).textContent(), 'Gold medal');
    await button('Continue').tap();

    await page.reload();
    await button('Play').tap();
    await button('Slot 1, Tester').tap();
    assert.equal(await pins.count(), 5);
    await button('Free Play').tap();
    assert.equal(await page.locator('#chaos-score-value').textContent(), '000000');
    await button('Game menu').tap();
    assert.equal(await button('Abandon Level').count(), 0);
    await button('Exit to main menu').tap();
    assert.equal(await button('Slot 1, Tester').evaluate((slot) => slot === document.activeElement), true);
    await createFile(2, 'Other player');
    assert.equal(await pins.count(), 1);
    assert.equal(await page.locator('#briefing-record').textContent(), 'Best score —');
  }, [campaignSimulationOnly]);
});

test('Rip the Ribbon keeps the first gift available after an aimed mouse or touch bounce', async (t) => {
  await withBrowserPage(async (page, url) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      Object.defineProperty(window, 'devicePixelRatio', { value: 0.25 });
      let frame;
      let now = 0;
      window.requestAnimationFrame = (callback) => { frame = callback; };
      window.advance = (count) => {
        for (let i = 0; i < count; i++) frame(now += 1000 / 60);
      };
    });
    await page.context().addCookies([{
      url, name: 'ornament_save_v2_%2F_1',
      value: encodeURIComponent(JSON.stringify({
        id: 'rip-the-ribbon', name: 'Ribbon Tester', score: 0, best: 0,
        campaign: { 1: { medal: 'bronze', ticks: 600, score: 0 }, 2: { medal: 'bronze', ticks: 600, score: 0 } },
      })),
    }]);
    await page.goto(url);
    await page.evaluate(() => import('/ornament-projectile-probe.js'));
    const button = (name) => page.getByRole('button', { name, exact: true });
    const field = page.getByRole('region', { name: 'Playfield' });
    const touch = await touchInput(page);
    const advance = (count) => page.evaluate((ticks) => window.advance(ticks), count);
    const menu = button('Game menu');
    const goal = page.locator('#attempt-goals');
    await button('Play').click();
    await button('Slot 1, Ribbon Tester').click();
    await page.locator('.atlas-pin[data-level="3"]').click();
    await button('Play level').click();
    await page.locator('#effects').evaluate((element) => {
      if (element.getAttribute('aria-pressed') === 'true') element.click();
    });

    const shoot = async (input, ticks, dx, dy) => {
      const ready = await page.locator('#attempt-ready').isVisible();
      const grab = await page.locator('.ornament-grab-target').boundingBox();
      const bounds = await field.boundingBox();
      const scale = Math.max(200, Math.min(bounds.width, bounds.height)) / 800;
      const start = { x: grab.x + grab.width / 2, y: grab.y + grab.height / 2 };
      const end = { x: start.x + dx * scale, y: start.y - dy * scale };
      if (input === 'touch') await touch('touchStart', [start]);
      else {
        await page.mouse.move(start.x, start.y);
        await page.mouse.down();
      }
      await advance(ticks + Number(ready));
      assert.equal(await page.locator('.draw-readout meter').evaluate((meter) => Math.round(meter.value)),
        Math.round(ticks * 100 / 60));
      if (input === 'touch') {
        await touch('touchMove', [end]);
        await touch('touchEnd');
      } else {
        await page.mouse.move(end.x, end.y);
        await page.mouse.up();
      }
      await advance(105);
    };

    for (const input of ['mouse', 'touch']) {
      await t.test(input, async () => {
        try {
          await shoot(input, 11, -65, 20);
          const contacts = await page.evaluate(() => window.ornamentShots.at(-1).presentContacts);
          assert.ok(contacts.some(({ index, grounded }) => index === 11 && grounded), JSON.stringify(contacts));
          assert.equal(await page.locator('#attempt-result').isVisible(), false,
            await page.locator('#attempt-summary').textContent());
          assert.match(await goal.locator('[aria-current="step"]').textContent(), /plum gift/);
          assert.equal(await goal.getByRole('checkbox', { checked: true }).count(), 0);
          await shoot(input, 18, -160 / 3, -20);
          assert.equal(await page.locator('#attempt-result').isVisible(), false);
          assert.match(await goal.locator('[aria-current="step"]').textContent(), /red gift/);
          assert.equal(await goal.getByRole('checkbox', { checked: true }).count(), 1);
          await shoot(input, 18, 160 / 3, -20);
          assert.match(await page.locator('#attempt-heading').textContent(), /medal$/);
          assert.equal(await page.locator('#result-goals').getByRole('checkbox', { checked: true }).count(), 2);
        } finally {
          if (!(await page.locator('#attempt-result').isVisible())) {
            await menu.click();
            await button('Abandon Level').click();
          }
          await button('Retry Level').click();
        }
      });
    }
  }, [renderProbe]);
});

test('the Game menu shows Reset only in Free Play when switching modes', async () => {
  await withBrowserPage(async (page, url) => {
    await page.setViewportSize({ width: 320, height: 200 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const menu = button('Game menu');
    const reset = button('Reset');

    await openPlayfield(page, url);
    await menu.click();
    assert.equal(await reset.isVisible(), true);
    await button('Exit to main menu').click();

    await button('Slot 1, Tester').click();
    await button('Play level').click();
    await menu.click();
    assert.equal(await page.locator('#reset').isVisible(), false);
    assert.equal(await reset.count(), 0);
    await button('Abandon Level').click();
    await button('Back to Map').click();

    await button('Free Play').click();
    await menu.click();
    assert.equal(await reset.isVisible(), true);
  });
});

test('campaign pointer replay matches across single ticks, five-tick batches, and a stalled frame', async () => {
  await withBrowserPage(async (page, url) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      Object.defineProperty(window, 'devicePixelRatio', { value: 0.25 });
      let nextFrame;
      let now = 0;
      window.requestAnimationFrame = (callback) => { nextFrame = callback; };
      window.stepFrames = (count, frameMs) => {
        for (let frame = 0; frame < count; frame += 1) nextFrame(now += frameMs);
      };
    });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const advance = (frames, duration) => page.evaluate(([count, ms]) => window.stepFrames(count, ms), [frames, duration]);
    await page.goto(url);
    await page.evaluate(() => import('/ornament-projectile-probe.js'));
    await button('Play').click();
    await button('Slot 1, New game').click();
    await page.getByLabel('Player name').fill('Replay');
    await button('Start game').click();

    const replays = [];
    for (const ticksPerFrame of [1, 5]) {
      const frameMs = ticksPerFrame * 1000 / 60;
      await button('Play level').click();
      await page.locator('#effects').evaluate((button) => {
        if (button.getAttribute('aria-pressed') === 'true') button.click();
      });
      await advance(1, 0);
      await page.evaluate(() => { window.ornamentShots.length = 0; });
      const grab = await page.locator('.ornament-grab-target').boundingBox();
      await page.mouse.move(grab.x + grab.width / 2, grab.y + grab.height / 2);
      await page.mouse.down();
      await advance(1, 0);

      await advance(1, ticksPerFrame === 5 ? 2000 : frameMs);
      assert.equal(await page.locator('.draw-readout meter').evaluate((meter) => Math.round(meter.value)),
        Math.round(ticksPerFrame * 100 / 60));
      await advance(60 / ticksPerFrame - 1, frameMs);
      assert.equal(await page.locator('.draw-readout meter').evaluate((meter) => meter.value), 100);
      await page.mouse.up();
      assert.equal(await page.evaluate(() => window.ornamentShots.length), 0, 'Release queues a shot until the next tick');

      await advance(90 / ticksPerFrame, frameMs);
      assert.equal(await page.evaluate(() => window.ornamentShots.length), 1);
      await aimCampaignShot(page.getByRole('region', { name: 'Playfield' }), 100, -15, -2);
      await advance(90 / ticksPerFrame, frameMs);
      const shots = await page.evaluate(() => window.ornamentShots.map(({ velocity, position }) => ({ velocity, position })));
      assert.equal(shots.length, 2);
      assert.equal(await page.locator('#attempt-heading').textContent(), 'Gold medal');
      assert.equal(await page.locator('#result-records').isVisible(), ticksPerFrame === 1);
      replays.push({
        shots,
        time: await page.locator('#result-finish-time').textContent(),
        score: await page.locator('#result-score').textContent(),
        medal: await page.locator('#attempt-heading').textContent(),
      });
      if (ticksPerFrame === 1) await button('Continue').click();
      else await page.keyboard.press('Escape');
      assert.equal(await page.locator('#briefing-title').textContent(), 'Tinsel Drop');
      await page.keyboard.press('ArrowLeft');
    }
    assert.deepEqual(replays[1], replays[0]);
  }, [renderProbe, campaignSimulationOnly]);
});

test('the campaign keeps playing after the medal window and offers a clean retry on a late clear', async () => {
  await withBrowserPage(async (page, url) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      Object.defineProperty(window, 'devicePixelRatio', { value: 0.125 });
      let nextFrame;
      let now = 0;
      window.advanceFrames = (count) => {
        for (let i = 0; i < count; i += 1) nextFrame(now += 1000 / 12);
      };
      window.requestAnimationFrame = (callback) => { nextFrame = callback; };
    });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const attempt = page.getByRole('dialog', { name: 'Level complete' });
    const field = page.getByRole('region', { name: 'Playfield' });
    await page.goto(url);
    await button('Play').tap();
    await button('Slot 1, New game').tap();
    await page.getByLabel('Player name').fill('Overtime');
    await button('Start game').tap();
    await button('Play level').tap();
    const timerBounds = await page.locator('.attempt-timer').boundingBox();
    const fieldBounds = await field.boundingBox();
    assert.ok(fieldBounds.y + fieldBounds.height - (timerBounds.y + timerBounds.height) < 15);
    assert.ok(fieldBounds.x + fieldBounds.width - (timerBounds.x + timerBounds.width) < 15);
    assert.equal(await page.locator('#attempt-clock').textContent(), '0:30');
    assert.deepEqual(await page.locator('#attempt-goals .goal-progress').allTextContents(),
      ['Current', 'Locked']);

    const goals = page.locator('.attempt-goals');
    const assertMenuClearsGoals = async (size) => {
      await button('Game menu').tap();
      const openMenu = await page.locator('#game-menu-panel').boundingBox();
      assert.ok(openMenu.y + openMenu.height < (await goals.boundingBox()).y, `Menu clears Goals at ${size}`);
      await button('Game menu').tap();
    };
    await page.setViewportSize({ width: 390, height: 410 });
    await assertMenuClearsGoals('390 × 410');

    await page.setViewportSize({ width: 280, height: 200 });
    await page.waitForFunction(() => {
      const grab = document.querySelector('.ornament-grab-target').getBoundingClientRect();
      const goals = document.querySelector('.attempt-goals').getBoundingClientRect();
      const timer = document.querySelector('.attempt-timer').getBoundingClientRect();
      return grab.bottom < goals.top && grab.right < timer.left;
    }, undefined, { polling: 20 });
    await assertMenuClearsGoals('280 × 200');

    await field.press('ArrowLeft');
    const draw = await page.locator('.draw-readout').boundingBox();
    const compactScore = await page.locator('#chaos-score-value').boundingBox();
    assert.ok(draw.y + draw.height < (await goals.boundingBox()).y);
    assert.ok(draw.x + draw.width < compactScore.x);
    await field.press('Escape');
    await page.setViewportSize({ width: 320, height: 640 });

    await page.locator('#effects').evaluate((button) => {
      if (button.getAttribute('aria-pressed') === 'true') button.click();
    });
    await page.evaluate(() => window.advanceFrames(370));
    assert.equal(await page.locator('#attempt-clock').textContent(), '0:00');
    assert.equal(await page.locator('#attempt-overtime').textContent(), 'Medal window closed');
    assert.equal(await page.getByRole('dialog').count(), 0);

    const finishLate = async () => {
      await field.press('Enter');
      await page.evaluate(() => window.advanceFrames(18));
      await aimCampaignShot(field, 100, -15, -2);
      await page.evaluate(() => window.advanceFrames(18));
      assert.equal(await attempt.isVisible(), true);
      assert.equal(await attempt.locator('#result-goals').getByRole('checkbox', { checked: true }).count(), 2);
      assert.match(await attempt.locator('#result-medals li').last().textContent(), /Bronze ≤ 30 s.*over/);
      assert.equal(await attempt.locator('#result-records').isVisible(), false);
      assert.equal(await button('Continue').count(), 0);
    };
    await finishLate();
    await button('Retry Level').tap();
    assert.equal(await page.getByRole('dialog').count(), 0);
    assert.equal(await page.locator('#attempt-clock').textContent(), '0:30');
    assert.equal(await page.locator('#attempt-goals').getByRole('checkbox', { checked: false }).count(), 2);
    assert.match(await page.locator('#attempt-goals [aria-current="step"]').textContent(), /middle tier/);
    assert.equal(await page.locator('#chaos-score-value').textContent(), '000000');

    await field.press('=');
    await page.evaluate(() => window.advanceFrames(370));
    await page.setViewportSize({ width: 280, height: 200 });
    await finishLate();
    await assertResultActionsAtEdges(page);
    await button('Back to Map').tap();
    assert.equal(await page.locator('#atlas-locations button').count(), 1);
    assert.equal(await page.locator('#briefing-record').textContent(), 'Best score —');
  }, [campaignSimulationOnly]);
});

test('the campaign clock waits for slingshot input and rearms after Retry Level', async () => {
  await withBrowserPage(async (page, url) => {
    await page.setViewportSize({ width: 320, height: 200 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      Object.defineProperty(window, 'devicePixelRatio', { value: 0.25 });
      let frame;
      let now = 0;
      window.requestAnimationFrame = (callback) => { frame = callback; };
      window.advance = (count) => {
        for (let i = 0; i < count; i += 1) frame(now += 100);
      };
    });
    const advance = (frames) => page.evaluate((count) => window.advance(count), frames);
    const button = (name) => page.getByRole('button', { name, exact: true });
    const field = page.getByRole('region', { name: 'Playfield' });
    const label = page.locator('#attempt-clock-label');
    const clock = page.locator('#attempt-clock');
    const hint = page.locator('#attempt-ready');
    const grab = page.locator('.ornament-grab-target');
    const touch = await touchInput(page);
    const grabPoint = async () => {
      await page.waitForFunction(() => {
        const grab = document.querySelector('.ornament-grab-target');
        const box = grab.getBoundingClientRect();
        return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === grab;
      }, undefined, { polling: 20 });
      const { x, y, width, height } = await grab.boundingBox();
      return { x: x + width / 2, y: y + height / 2 };
    };
    const verifyReady = async () => {
      await advance(24);
      assert.equal(await label.textContent(), 'Ready');
      assert.equal(await clock.textContent(), '0:30');
      assert.equal(await hint.isVisible(), true);
    };
    const verifyStarted = async () => {
      assert.equal(await label.textContent(), 'Medal time left');
      assert.equal(await hint.isVisible(), false);
      await advance(13);
      assert.ok(Number((await clock.textContent()).split(':')[1]) < 30);
    };

    await page.goto(url);
    await button('Play').click();
    await button('Slot 1, New game').click();
    await page.getByLabel('Player name').fill('Ready Tester');
    await button('Start game').click();
    await button('Play level').click();
    await page.locator('#effects').evaluate((element) => {
      if (element.getAttribute('aria-pressed') === 'true') element.click();
    });
    const menu = button('Game menu');
    await menu.click();
    await menu.click();
    await menu.press('ArrowDown');
    await verifyReady();

    await grab.hover();
    await page.mouse.down();
    await verifyStarted();
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await advance(24);
    assert.ok(Number((await clock.textContent()).split(':')[1]) < 28, 'Cancel keeps the timer running');

    await menu.click();
    await button('Abandon Level').click();
    await button('Retry Level').click();
    await verifyReady();
    const grabTop = await grab.evaluate((target) => target.style.top);
    await page.setViewportSize({ width: 390, height: 844 });
    // Wait for the resize handler to reposition the target before measuring it.
    await page.waitForFunction((previousTop) => {
      const grab = document.querySelector('.ornament-grab-target');
      return grab.style.top !== previousTop;
    }, grabTop, { polling: 20 });
    const point = await grabPoint();
    await touch('touchStart', [point]);
    await verifyStarted();
    await touch('touchCancel');
    await menu.click();
    await button('Abandon Level').click();
    await button('Retry Level').click();
    await verifyReady();

    await field.press('ArrowLeft');
    await verifyStarted();
    await page.keyboard.press('Escape');
    await menu.click();
    await button('Abandon Level').click();
    await button('Retry Level').click();
    await verifyReady();
    await menu.click();
    await button('Abandon Level').click();
    assert.equal(await page.locator('#result-finish-time').textContent(), 'Time played · 0.00 s');
  });
});

test('campaign goals overlay the lower left without covering the controls', async () => {
  await withBrowserPage(async (page, url) => {
    await page.addInitScript(() => { window.requestAnimationFrame = () => 0; });
    const campaign = Object.fromEntries(campaignLevels.slice(0, -1).map(({ id }) => [
      id, { medal: 'bronze', ticks: 600, score: 0 },
    ]));
    await page.context().addCookies([{
      url,
      name: 'ornament_save_v2_%2F_1',
      value: encodeURIComponent(JSON.stringify({ id: 'compact-hud', name: 'HUD Tester', score: 0, best: 0, campaign })),
    }]);
    const button = (name) => page.getByRole('button', { name, exact: true });
    const menu = button('Game menu');
    const goals = page.getByRole('region', { name: 'Level goals', exact: true });
    await page.goto(url);
    await button('Play').click();
    await button('Slot 1, HUD Tester').click();

    for (const level of campaignLevels) {
      await page.locator(`.atlas-pin[data-level="${level.id}"]`).evaluate((pin) => pin.click());
      await button('Play level').click();
      const rowCount = campaignChecklist(level).length;
      assert.equal(await goals.getByRole('checkbox', { checked: false }).count(), rowCount);
      const sizes = [
        [320, 200], [320, 240], [280, 220], [390, 844], [667, 375], [768, 480], [844, 390], [1000, 800],
        [1280, 720], [1280, 736], [1280, 737], [1280, 768],
      ];
      if ([1, 8, 30].includes(level.id)) {
        sizes.push([280, 200], [768, 600], [800, 500], [320, 640]);
      }
      if ([26, 30].includes(level.id)) sizes.push([880, 550], [900, 550]);
      if (level.id === 30) sizes.push([896, 600]);

      for (const [width, height] of sizes) {
        const label = `${width} × ${height}, level ${level.id}`;
        await page.setViewportSize({ width, height });
        const readGeometry = () => page.evaluate(() => {
          const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
          const contains = (outer, inner) => inner.width > 0 && inner.height > 0 &&
            inner.left >= outer.left && inner.right <= outer.right &&
            inner.top >= outer.top && inner.bottom <= outer.bottom;
          const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
          const goals = document.querySelector('.attempt-goals');
          const panel = goals.getBoundingClientRect();
          const grab = rect('.ornament-grab-target');
          const timer = rect('.attempt-timer');
          const menuPanel = document.querySelector('#game-menu-panel');
          const menuBounds = menuPanel.hidden ? [] : [
            menuPanel.getBoundingClientRect(),
            ...Array.from(menuPanel.querySelectorAll(':is(#install-app, #install-hint):not([hidden])'),
              (entry) => entry.getBoundingClientRect()),
          ];
          const controls = [grab, timer, ...menuBounds];
          const tune = document.querySelector('#tune-performance');
          const tuneBounds = tune.getBoundingClientRect();
          const layout = rect('#playfield-layout');
          const field = rect('#viewport');
          const hud = rect('#campaign-hud');
          const rows = [...goals.querySelectorAll('li')].map((row) => row.getBoundingClientRect());
          return {
            panelOverlaysLowerLeft: contains(field, panel) && panel.left === hud.left && panel.bottom === hud.bottom,
            goalColumns: new Set(rows.map((row) => row.left)).size,
            rowsReachable: goals.scrollWidth <= goals.clientWidth && rows.every((row) =>
              row.bottom + goals.scrollTop <= panel.top + goals.scrollHeight),
            windowFits: layout.left >= 0 && layout.right <= innerWidth &&
              (innerHeight <= 200 || layout.bottom <= innerHeight), // The shortest windows allow page scroll.
            controlsClear: controls.every((box) => !overlaps(panel, box) && contains(field, box)),
            grabbable: menuBounds.every((box) => !overlaps(grab, box)) &&
              document.elementFromPoint(grab.x + grab.width / 2, grab.y + grab.height / 2)
                ?.matches('.ornament-grab-target'),
            tuneReachable: menuPanel.hidden || (contains(field, tuneBounds) && !overlaps(grab, tuneBounds) &&
              tune.contains(document.elementFromPoint(
                tuneBounds.x + tuneBounds.width / 2, tuneBounds.y + tuneBounds.height / 2,
              ))),
          };
        });
        const expected = {
          panelOverlaysLowerLeft: true, rowsReachable: true, windowFits: true, controlsClear: true, grabbable: true,
          tuneReachable: true,
        };
        async function assertGeometry(state) {
          const { goalColumns, ...geometry } = await readGeometry();
          assert.deepEqual(geometry, expected, `${label}, ${state}`);
          assert.equal(goalColumns, 2, `${label}, ${state}`);
        }
        await menu.click();
        await assertGeometry('menu open');
        if ((level.id === 8 && width === 667 && height === 375) ||
            (level.id === 26 && height === 550) ||
            (level.id === 30 && width === 320 && height === 640)) {
          for (const id of ['install-app', 'install-hint']) {
            const entry = page.locator(`#${id}`);
            await entry.evaluate((element) => { element.hidden = false; });
            await assertGeometry(`menu open with ${id}`);
            await entry.evaluate((element) => { element.hidden = true; });
          }
        }
        await menu.click();
        await assertGeometry('menu closed');
      }

      if (level.id === 30) {
        await page.setViewportSize({ width: 320, height: 200 });
        await goals.press('End');
        await page.waitForFunction(() => {
          const panel = document.querySelector('.attempt-goals');
          const lastGoal = panel.querySelector('li:last-child').getBoundingClientRect();
          return panel.scrollTop > 0 && lastGoal.bottom <= panel.getBoundingClientRect().bottom;
        }, undefined, { polling: 50 });
        const grab = await page.locator('.ornament-grab-target').boundingBox();
        await page.mouse.move(grab.x + grab.width / 2, grab.y + grab.height / 2);
        await page.mouse.down();
        assert.equal(await page.locator('.draw-readout').isVisible(), true);
        await page.mouse.up();
        await menu.click();
        await button('Abandon Level').click();
        await button('Retry Level').click();
        assert.equal(await goals.getByRole('checkbox', { checked: false }).count(), rowCount);
        assert.equal(await goals.evaluate((panel) => panel.scrollTop), 0);
      }

      await menu.click();
      await button('Abandon Level').click();
      await button('Back to Map').click();
    }
  });
});
