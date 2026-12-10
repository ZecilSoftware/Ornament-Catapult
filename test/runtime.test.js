import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { treeZ } from '../src/layout.js';

async function withBrowserPage(run, plugins = []) {
  const server = await createServer({ plugins, server: { host: '127.0.0.1', port: 0 } });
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

test('full mouse and touch pulls hit the upper tier and reset draws a fresh round', async () => {
  await withBrowserPage(async (page, url) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(url);
    const status = page.locator('#round-status');
    await status.getByText(/^Ready/).waitFor();
    const canvas = await page.locator('canvas').boundingBox();

    await page.evaluate(() => import('/ornament-render-probe.js'));
    await page.waitForFunction(() => window.ornamentFrame);
    const { readyPoint: grab, pullPoint: pull, localPosition: [readyX, , readyZ] } =
      await page.evaluate(() => window.ornamentFrame);

    async function assertStraightFlight() {
      const sample = await page.waitForFunction(({ readyZ, treeZ }) => {
        const [x, , z] = window.ornamentFrame.localPosition;
        return z < readyZ - 1 && z > treeZ + 3 && { x, z };
      }, { readyZ, treeZ });
      const { x, z } = await sample.jsonValue();
      const laneX = readyX * (treeZ - z) / (treeZ - readyZ);
      assert.ok(Math.abs(x - laneX) < 1e-6, 'The straight shot follows the tree-facing launch axis');
    }
    const reset = page.getByRole('button', { name: 'Reset' });

    await page.evaluate(() => {
      window.ornamentDraws = 0;
      Math.random = () => {
        window.ornamentDraws += 1;
        return window.ornamentDraws % 2 === 1 ? 0.01 : 0.99;
      };
    });
    const draws = () => page.evaluate(() => window.ornamentDraws);
    await reset.click();
    assert.equal(await draws(), 1);
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(pull.x, pull.y);
    await status.getByText(/^Ready/).waitFor();
    assert.equal(await draws(), 1);
    await page.mouse.up();
    await status.getByText('In flight', { exact: true }).waitFor();
    assert.equal(await draws(), 1);
    await assertStraightFlight();
    await status.getByText('Tree hit', { exact: true }).waitFor();
    await page.waitForFunction(() => window.ornamentFrame.parentName === 'tree-branch-2');

    await reset.click();
    const touch = await page.context().newCDPSession(page);
    const dispatch = (type, touchPoints = []) =>
      touch.send('Input.dispatchTouchEvent', { type, touchPoints });
    await dispatch('touchStart', [grab]);
    await dispatch('touchMove', [pull]);
    await dispatch('touchCancel');
    await status.getByText(/^Ready/).waitFor();
    assert.equal(await draws(), 2);

    await dispatch('touchStart', [grab]);
    await dispatch('touchMove', [pull]);
    await reset.evaluate((button) => button.click());
    await dispatch('touchEnd');
    await status.getByText(/^Ready/).waitFor();
    assert.equal(await draws(), 3);

    await dispatch('touchStart', [grab]);
    await dispatch('touchMove', [pull]);
    await dispatch('touchEnd');
    await status.getByText('In flight', { exact: true }).waitFor();
    assert.equal(await draws(), 3);
    await assertStraightFlight();
    await status.getByText('Tree hit', { exact: true }).waitFor();
    await page.waitForFunction(() => window.ornamentFrame.parentName === 'tree-branch-2');
    await reset.click();
    await status.getByText(/^Ready/).waitFor();
    assert.equal(await draws(), 4);

    await page.mouse.click(grab.x, grab.y);
    await status.getByText(/^Ready/).waitFor();
    await page.mouse.down();
    await page.mouse.move(grab.x, grab.y - 50);
    await page.mouse.up();
    await status.getByText(/^Ready/).waitFor();
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(pull.x, pull.y);
    await page.mouse.move(pull.x, canvas.y + canvas.height + 5);
    await page.mouse.up();
    await status.getByText('In flight', { exact: true }).waitFor();
    assert.equal(await draws(), 4);

    await reset.click();
    await page.getByRole('button', { name: 'Test launch' }).press('Enter');
    await status.getByText('In flight', { exact: true }).waitFor();
    assert.equal(await draws(), 5);
    await status.getByText('Tree hit', { exact: true }).waitFor();
  }, [renderProbe]);
});

const renderProbe = {
  name: 'test-ornament-render-probe',
  resolveId(id) {
    if (id === '/ornament-render-probe.js') return id;
  },
  load(id) {
    if (id !== '/ornament-render-probe.js') return;
    return `
      import { Scene, Vector3 } from 'three';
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
        const readyPoint = toScreen(projectile.position.clone());
        const fallingBauble = scene.getObjectByName('tree-decoration-14');
        const gift = scene.getObjectByName('present-0');
        const decorations = fallingBauble.parent.children.filter(({ name }) => name.startsWith('tree-decoration-'));
        const position = new Vector3();
        window.ornamentFrame = {
          readyPoint,
          // Pull straight toward the bottom of the screen regardless of camera angle.
          pullPoint: { x: readyPoint.x, y: Math.min(readyPoint.y + 72, canvas.bottom - 2) },
          z: projectile.position.z,
          localPosition: projectile.position.toArray(),
          worldPosition: projectile.getWorldPosition(new Vector3()).toArray(),
          parentId: projectile.parent.uuid,
          parentName: projectile.parent.name,
          parentTilt: projectile.parent.rotation.x,
          baubleY: fallingBauble.position.y,
          decorationPositions: decorations.map((ornament) => ornament.getWorldPosition(position).toArray()),
          hangerVisible: fallingBauble.getObjectByName('hanger').visible,
          giftTilt: 2 * Math.hypot(gift.quaternion.x, gift.quaternion.z),
          models: projectile.children.filter(({ isGroup, visible }) => isGroup && visible)
            .map(({ name, uuid }) => ({ name, uuid })),
        };
      };
    `;
  },
};

test('the preset holds every bauble still until impact, then tips a present and resets', async () => {
  await withBrowserPage(async (page, url) => {
    await page.addInitScript(() => {
      let callback;
      let frame = 0;
      window.requestAnimationFrame = (next) => { callback = next; };
      window.advanceFrame = () => callback(frame++ * 1000 / 60);
    });
    await page.goto(url);
    const result = await page.evaluate(async () => {
      await import('/ornament-render-probe.js');
      const status = document.querySelector('#round-status');
      const launch = document.querySelector('#launch');
      const reset = document.querySelector('#reset');
      window.advanceFrame();
      const ready = window.ornamentFrame;

      launch.click();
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
      for (let frame = 0; frame < 5; frame += 1) window.advanceFrame();
      const swaying = window.ornamentFrame;

      let giftTilt = 0;
      for (let frame = 0; frame < 52; frame += 1) {
        window.advanceFrame();
        giftTilt = Math.max(giftTilt, window.ornamentFrame.giftTilt);
      }
      const afterCollision = window.ornamentFrame;

      reset.click();
      window.advanceFrame();
      const resetFrame = window.ornamentFrame;
      const resetStatus = status.textContent;

      launch.click();
      for (let frame = 0; frame < 120 && status.textContent !== 'Tree hit'; frame += 1) {
        window.advanceFrame();
      }
      return { ready, hit, hitStatus, swaying, resetFrame, resetStatus,
        afterCollision, giftTilt, flightFrames, maxDecorationDrift, replay: window.ornamentFrame };
    });

    assert.equal(result.ready.decorationPositions.length, 21);
    assert.ok(result.flightFrames >= 30);
    assert.ok(result.maxDecorationDrift <= 1e-6, `A decoration moved ${result.maxDecorationDrift} before impact`);
    assert.equal(result.hitStatus, 'Tree hit');
    assert.notEqual(result.hit.parentId, result.ready.parentId);
    assert.equal(result.hit.parentName, 'tree-branch-1');
    assert.equal(result.swaying.parentId, result.hit.parentId);
    assert.deepEqual(result.swaying.localPosition, result.hit.localPosition);
    assert.ok(Math.abs(result.swaying.parentTilt - result.hit.parentTilt) > 0.02);
    assert.notDeepEqual(result.swaying.worldPosition, result.hit.worldPosition);
    assert.equal(result.afterCollision.hangerVisible, false);
    assert.ok(result.afterCollision.baubleY < 1);
    assert.ok(result.giftTilt > 0.1);
    assert.match(result.resetStatus, /^Ready/);
    assert.equal(result.resetFrame.parentId, result.ready.parentId);
    assert.deepEqual(result.resetFrame.worldPosition, result.ready.worldPosition);
    assert.equal(result.resetFrame.hangerVisible, true);
    assert.deepEqual(result.resetFrame.decorationPositions, result.ready.decorationPositions);
    assert.equal(result.resetFrame.giftTilt, 0);
    assert.equal(result.replay.parentId, result.hit.parentId);
    assert.equal(result.replay.parentTilt, result.hit.parentTilt);
    assert.deepEqual(result.replay.worldPosition, result.hit.worldPosition);
  }, [renderProbe]);
});

test('all 20 random draws load one model and keep it through drag and flight', async () => {
  await withBrowserPage(async (page, url) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(url);
    await page.evaluate(() => import('/ornament-render-probe.js'));
    await page.waitForFunction(() => window.ornamentFrame);
    const status = page.locator('#round-status');
    const reset = page.getByRole('button', { name: 'Reset' });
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
      await page.mouse.move(ready.pullPoint.x, ready.pullPoint.y);
      await page.waitForFunction((z) => window.ornamentFrame.z > z + 0.5, ready.z);
      const aiming = await page.evaluate(() => window.ornamentFrame);
      assert.deepEqual(aiming.models, ready.models);

      await page.mouse.up();
      await status.getByText('In flight', { exact: true }).waitFor();
      await page.waitForFunction((z) => window.ornamentFrame.z < z - 0.25, aiming.z);
      const launched = await page.evaluate(() => window.ornamentFrame);
      assert.deepEqual(launched.models, ready.models);
    }
  }, [renderProbe]);
});

test('the portrait grab target accepts an off-center touch at 320 × 640', async () => {
  await withBrowserPage(async (page, url) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(url);
    await page.evaluate(() => import('/ornament-render-probe.js'));
    await page.waitForFunction(() => window.ornamentFrame);
    const { readyPoint, pullPoint } = await page.evaluate(() => window.ornamentFrame);
    const canvas = await page.locator('canvas').boundingBox();
    const target = await page.locator('.ornament-touch-target').boundingBox();
    assert.ok(target.width >= 32 && target.height >= 32);
    assert.ok(target.x >= canvas.x && target.x + target.width <= canvas.x + canvas.width);
    assert.ok(target.y >= canvas.y && target.y + target.height <= canvas.y + canvas.height);
    assert.ok(pullPoint.y - readyPoint.y >= Math.min(64, canvas.height * 0.12),
      'There is room for a full-power pull inside the playfield');

    const touch = await page.context().newCDPSession(page);
    const x = readyPoint.x + 10;
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [{ x, y: readyPoint.y }],
    });
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ x, y: pullPoint.y }],
    });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.locator('#round-status').getByText('Tree hit', { exact: true }).waitFor();
  }, [renderProbe]);
});

test('touch drag hits the tree and an off-ornament swipe reaches Reset at 320 × 200', async () => {
  await withBrowserPage(async (page, url) => {
    await page.setViewportSize({ width: 320, height: 200 });
    await page.goto(url);
    await page.evaluate(() => import('/ornament-render-probe.js'));
    await page.waitForFunction(() => window.ornamentFrame);
    const status = page.locator('#round-status');
    const reset = page.getByRole('button', { name: 'Reset' });
    const canvas = await page.locator('canvas').boundingBox();
    const touch = await page.context().newCDPSession(page);
    const dispatch = (type, touchPoints = []) =>
      touch.send('Input.dispatchTouchEvent', { type, touchPoints });

    async function swipeToReset() {
      assert.ok((await reset.boundingBox()).y >= 200, 'Reset starts below the viewport');
      await page.evaluate(() => {
        window.swipeSettled = false;
        document.addEventListener('scrollend', () => { window.swipeSettled = true; }, { once: true });
      });
      const x = canvas.x + canvas.width * 0.2;
      await dispatch('touchStart', [{ x, y: 165 }]);
      for (const y of [135, 105, 75, 45, 15]) {
        await dispatch('touchMove', [{ x, y }]);
      }
      await dispatch('touchEnd');
      await page.waitForFunction(() => {
        const reset = document.querySelector('#reset').getBoundingClientRect();
        return window.swipeSettled && window.scrollY > 0 &&
          reset.top >= 0 && reset.bottom <= window.innerHeight;
      }, undefined, { timeout: 3000 });
    }

    const initial = await page.evaluate(() => window.ornamentFrame);
    const target = await page.locator('.ornament-touch-target').boundingBox();
    assert.ok(target.y + target.height <= canvas.y + canvas.height);
    assert.ok(initial.pullPoint.y - initial.readyPoint.y >= 32,
      'There is room for a full-power pull in the short playfield');
    await swipeToReset();
    await status.getByText(/^Ready/).waitFor();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForFunction((y) =>
      window.scrollY === 0 && window.ornamentFrame.readyPoint.y === y, initial.readyPoint.y);

    const ready = await page.evaluate(() => window.ornamentFrame);
    await dispatch('touchStart', [ready.readyPoint]);
    await dispatch('touchMove', [ready.pullPoint]);
    await page.waitForFunction((z) => window.ornamentFrame.z > z + 0.5, ready.z);
    assert.equal(await page.evaluate(() => window.scrollY), 0);
    await dispatch('touchEnd');
    await status.getByText('In flight', { exact: true }).waitFor();
    await status.getByText('Tree hit', { exact: true }).waitFor();

    await swipeToReset();
    const button = await reset.boundingBox();
    await page.touchscreen.tap(button.x + button.width / 2, button.y + button.height / 2);
    await status.getByText(/^Ready/).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Test launch' }).isEnabled(), true);
  }, [renderProbe]);
});
