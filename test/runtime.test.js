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

test('mouse and touch aim the loaded ornament and reset draws a fresh round', async (t) => {
  await withBrowserPage(async (page, url) => {
    await page.goto(url);
    const status = page.locator('#round-status');
    await status.getByText(/^Ready/).waitFor();
    const canvas = await page.locator('canvas').boundingBox();

    await page.evaluate(() => import('/ornament-render-probe.js'));
    await page.waitForFunction(() => window.ornamentFrame);
    const { readyPoint: grab, pullPoint: pull, z: readyZ } =
      await page.evaluate(() => window.ornamentFrame);
    const reset = page.getByRole('button', { name: 'Reset' });
    const shots = () => page.evaluate(() => window.ornamentShots);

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
    const { position: start } = (await shots()).at(-1);
    const sample = await page.waitForFunction(({ readyZ, treeZ }) => {
      const [x, , z] = window.ornamentFrame.localPosition;
      return z < readyZ - 1 && z > treeZ + 3 && { x, z };
    }, { readyZ, treeZ });
    const { x, z } = await sample.jsonValue();
    const laneX = start.x * (treeZ - z) / (treeZ - start.z);
    assert.ok(Math.abs(x - laneX) < 1e-6, 'The straight shot follows the bearing to the tree');
    await status.getByText(/^(Tree hit|Missed)$/).waitFor();
    assert.equal(await status.textContent(), 'Tree hit', JSON.stringify((await shots()).at(-1)));

    await reset.click();
    const touch = await page.context().newCDPSession(page);
    const dispatch = (type, touchPoints = []) =>
      touch.send('Input.dispatchTouchEvent', { type, touchPoints });
    await dispatch('touchStart', [grab]);
    await dispatch('touchMove', [{ x: grab.x + 18, y: pull.y }]);
    await page.waitForFunction(({ x, y }) => {
      const { readyPoint, bandEndErrors } = window.ornamentFrame;
      return readyPoint.x > x + 2 && readyPoint.y > y + 3 &&
        bandEndErrors.every((error) => error < 1e-6);
    }, grab);
    await dispatch('touchCancel');
    await status.getByText(/^Ready/).waitFor();
    await page.waitForFunction((z) => window.ornamentFrame.z === z, readyZ);
    assert.equal((await shots()).length, 1, 'a cancelled pull never adds a second projectile');
    t.diagnostic('Touch cancellation restored the loaded position and added zero shots.');
    assert.equal(await draws(), 2);

    await dispatch('touchStart', [grab]);
    await dispatch('touchMove', [pull]);
    await reset.evaluate((button) => button.click());
    await dispatch('touchEnd');
    await status.getByText(/^Ready/).waitFor();
    assert.equal(await draws(), 3);

    await dispatch('touchStart', [grab]);
    await dispatch('touchMove', [pull]);
    await dispatch('touchMove', [{ x: canvas.x - 8, y: pull.y }]);
    await dispatch('touchEnd');
    await status.getByText('In flight', { exact: true }).waitFor();
    assert.equal(await draws(), 3);
    const afterTouchRelease = await shots();
    assert.equal(afterTouchRelease.length, 2);
    assert.ok(Math.abs(afterTouchRelease.at(-1).velocity.x) > 1);
    t.diagnostic('Touch release 8 CSS px beyond the canvas added exactly one steered shot.');
    await reset.click();
    await status.getByText(/^Ready/).waitFor();
    assert.equal(await draws(), 4);

    await page.mouse.click(grab.x, grab.y);
    await status.getByText(/^Ready/).waitFor();
    await page.mouse.down();
    await page.mouse.move(grab.x, grab.y - 2);
    await page.mouse.up();
    await status.getByText(/^Ready/).waitFor();
    assert.equal((await shots()).length, 2, 'a short pull cannot fire');
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(pull.x, pull.y);
    await page.mouse.move(canvas.x - 8, pull.y);
    await page.mouse.up();
    await status.getByText('In flight', { exact: true }).waitFor();
    assert.equal(await draws(), 4);
    const afterOutsideRelease = await shots();
    assert.equal(afterOutsideRelease.length, 3);
    assert.ok(Math.abs(afterOutsideRelease.at(-1).velocity.x) > 1,
      'the release point beyond the canvas still steers the shot');
    t.diagnostic('Mouse release 8 CSS px beyond the canvas added exactly one steered shot.');

    await reset.click();
    await page.getByRole('button', { name: 'Test launch' }).press('Enter');
    await status.getByText('In flight', { exact: true }).waitFor();
    assert.equal(await draws(), 5);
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
      import { World } from 'cannon-es';
      import { Scene, Vector3 } from 'three';
      import { projectileRadius, slingshot, treeZ } from '/src/layout.js';

      window.ornamentShots = [];
      window.ornamentHits = [];
      const addBody = World.prototype.addBody;
      World.prototype.addBody = function (body) {
        const result = addBody.call(this, body);
        if (body.velocity.lengthSquared() > 0) {
          window.ornamentShots.push({
            position: body.position.clone(),
            velocity: body.velocity.clone(),
            speed: body.velocity.length(),
          });
          let hit = false;
          body.addEventListener('collide', ({ body: other, contact }) => {
            if (hit || other.position.z !== treeZ || other.mass !== 0) return;
            hit = true;
            const offset = contact.bi === body ? contact.ri : contact.rj;
            window.ornamentHits.push(body.position.y + offset.y);
          });
        }
        return result;
      };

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
        const readyPoint = toScreen(projectile.getWorldPosition(new Vector3()));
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
        const fullDrag = Math.min(Math.max(canvas.height * 0.14, 32), 88, canvas.bottom - readyPoint.y - 3);
        window.ornamentFrame = {
          readyPoint,
          gentlePullPoint: { x: readyPoint.x, y: readyPoint.y + fullDrag * 0.25 },
          fullDrag,
          bandEndErrors,
          pullPoint: { x: readyPoint.x, y: readyPoint.y + fullDrag + 1 },
          overPullPoint: { x: readyPoint.x, y: readyPoint.y + fullDrag + 13 },
          canvasBottom: canvas.bottom,
          z: projectile.position.z,
          localPosition: projectile.position.toArray(),
          worldPosition: projectile.getWorldPosition(new Vector3()).toArray(),
          parentId: projectile.parent.uuid,
          parentY: projectile.parent.position.y,
          parentTilt: projectile.parent.rotation.x,
          models: projectile.children.filter(({ isGroup, visible }) => isGroup && visible)
            .map(({ name, uuid }) => ({ name, uuid })),
        };
      };
    `;
  },
};

test('pull length changes physics launch speed up to the cap and focus loss cancels', async (t) => {
  await withBrowserPage(async (page, url) => {
    await page.goto(url);
    await page.evaluate(() => import('/ornament-render-probe.js'));
    await page.waitForFunction(() => window.ornamentFrame);
    const { readyPoint, gentlePullPoint, pullPoint, overPullPoint, z, worldPosition } =
      await page.evaluate(() => window.ornamentFrame);
    const status = page.locator('#round-status');
    const reset = page.getByRole('button', { name: 'Reset' });
    const shots = () => page.evaluate(() => window.ornamentShots);

    async function pullTo(point) {
      await page.mouse.move(readyPoint.x, readyPoint.y);
      await page.mouse.down();
      await page.mouse.move(point.x, point.y);
    }

    await pullTo(pullPoint);
    await page.waitForFunction((readyZ) => window.ornamentFrame.z > readyZ + 0.5, z);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await page.mouse.up();
    await page.waitForFunction((readyZ) => window.ornamentFrame.z === readyZ, z);
    await status.getByText(/^Ready/).waitFor();
    assert.equal((await shots()).length, 0);

    for (const point of [gentlePullPoint, pullPoint, overPullPoint]) {
      await pullTo(point);
      await page.mouse.up();
      await status.getByText('In flight', { exact: true }).waitFor();
      await reset.click();
    }
    const launches = await shots();
    const [gentle, strong, beyondCap] = launches;
    const { testVelocity } = await import('../src/layout.js');
    const maxSpeed = Math.hypot(...Object.values(testVelocity));
    const drawDistance = ({ position }) => Math.hypot(
      position.x - worldPosition[0], position.y - worldPosition[1], position.z - worldPosition[2],
    );
    assert.equal(launches.length, 3);
    assert.ok(gentle.speed > 0 && strong.speed > gentle.speed * 2);
    assert.ok(Math.abs(strong.speed - maxSpeed) < 0.01);
    assert.ok(Math.abs(beyondCap.speed - maxSpeed) < 0.01);
    assert.ok(Math.abs(drawDistance(gentle) - 0.425) < 0.04);
    assert.ok(Math.abs(drawDistance(beyondCap) - 1.7) < 0.01);
    t.diagnostic(`Physics launch speeds in world units/s (gentle, strong, beyond cap) ${[
      gentle.speed, strong.speed, beyondCap.speed,
    ].map((speed) => speed.toFixed(2)).join(', ')}.`);
  }, [renderProbe]);
});

test('mouse and phone touch can repeat low and high hits at the same partial draw', async (t) => {
  await withBrowserPage(async (page, url) => {
    for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      await page.goto(url);
      await page.evaluate(() => import('/ornament-render-probe.js'));
      await page.waitForFunction(() => window.ornamentFrame);
      const phone = viewport.width < 500;
      const status = page.locator('#round-status');
      const reset = page.getByRole('button', { name: 'Reset' });
      const draw = page.locator('.draw-readout');
      const readyZ = await page.evaluate(() => window.ornamentFrame.z);
      const touch = await page.context().newCDPSession(page);
      const dispatch = (type, touchPoints = []) =>
        touch.send('Input.dispatchTouchEvent', { type, touchPoints });

      for (const high of [false, true]) {
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const { readyPoint, fullDrag } = await page.evaluate(() => window.ornamentFrame);
          const grab = { x: Math.round(readyPoint.x), y: Math.round(readyPoint.y) };
          const distance = Math.round(fullDrag * 0.93);
          const partialPullPoint = { x: grab.x, y: grab.y + (high ? distance : -distance) };
          if (phone) {
            await dispatch('touchStart', [grab]);
            await dispatch('touchMove', [partialPullPoint]);
          } else {
            await page.mouse.move(grab.x, grab.y);
            await page.mouse.down();
            await page.mouse.move(partialPullPoint.x, partialPullPoint.y, { steps: 4 });
          }
          await draw.getByText(/^Draw (92|93|94)%$/).waitFor({ timeout: 3000 });
          await page.waitForFunction(({ y, high }) => {
            const offset = window.ornamentFrame.readyPoint.y - y;
            return high ? offset > 3 : offset < -3;
          }, { y: readyPoint.y, high });
          const errors = await page.evaluate(() => window.ornamentFrame.bandEndErrors);
          assert.equal(errors.length, 2);
          assert.ok(errors.every((error) => error < 1e-6), `band end errors: ${errors}`);
          if (phone) await dispatch('touchEnd');
          else await page.mouse.up();
          await status.getByText(/^(Tree hit|Missed)$/).waitFor({ timeout: 8000 });
          const shot = await page.evaluate(() => window.ornamentShots.at(-1));
          assert.equal(await status.textContent(), 'Tree hit',
            `${phone ? 'phone' : 'desktop'} ${high ? 'high' : 'low'}: ${JSON.stringify(shot)}`);
          await reset.click();
          await page.waitForFunction((z) => window.ornamentFrame.z === z, readyZ);
        }
      }

      const { shots, hits } = await page.evaluate(() => ({
        shots: window.ornamentShots, hits: window.ornamentHits,
      }));
      assert.equal(hits.length, 4);
      assert.ok(hits.slice(0, 2).every((y) => y > 0.97 && y < 3), `lower hits: ${hits}`);
      assert.ok(hits.slice(2).every((y) => y > 5.5 && y < 7.45), `upper hits: ${hits}`);
      const speeds = shots.map(({ speed }) => speed);
      assert.ok(speeds.every((speed) => speed > 15.6 && speed < 16));
      assert.ok(Math.max(...speeds) - Math.min(...speeds) < 1e-9);
      t.diagnostic(`${phone ? 'Phone touch' : 'Desktop mouse'} contact heights at 93% draw (low, low, high, high) ${
        hits.map((y) => y.toFixed(2)).join(', ')
      }, at speeds ${speeds.map((speed) => speed.toFixed(2)).join(', ')} world units/s.`);
      await touch.detach();
    }
  }, [renderProbe]);
});

test('the preset shot follows the struck branch and Reset clears the attachment and wobble', async () => {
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
      for (let frame = 0; frame < 120 && status.textContent !== 'Tree hit'; frame += 1) {
        window.advanceFrame();
      }
      const hit = window.ornamentFrame;
      const hitStatus = status.textContent;
      for (let frame = 0; frame < 5; frame += 1) window.advanceFrame();
      const swaying = window.ornamentFrame;

      reset.click();
      window.advanceFrame();
      const resetFrame = window.ornamentFrame;
      const resetStatus = status.textContent;

      launch.click();
      for (let frame = 0; frame < 120 && status.textContent !== 'Tree hit'; frame += 1) {
        window.advanceFrame();
      }
      return { ready, hit, hitStatus, swaying, resetFrame, resetStatus, replay: window.ornamentFrame };
    });

    const { treeLayers } = await import('../src/layout.js');
    assert.equal(result.hitStatus, 'Tree hit');
    assert.notEqual(result.hit.parentId, result.ready.parentId);
    assert.equal(result.hit.parentY, treeLayers[1].bottom);
    assert.equal(result.swaying.parentId, result.hit.parentId);
    assert.deepEqual(result.swaying.localPosition, result.hit.localPosition);
    assert.ok(Math.abs(result.swaying.parentTilt) > 0.05);
    assert.notDeepEqual(result.swaying.worldPosition, result.hit.worldPosition);
    assert.match(result.resetStatus, /^Ready/);
    assert.equal(result.resetFrame.parentId, result.ready.parentId);
    assert.deepEqual(result.resetFrame.worldPosition, result.ready.worldPosition);
    assert.equal(result.replay.parentId, result.hit.parentId);
    assert.equal(result.replay.parentTilt, 0);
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
    const target = await page.locator('.ornament-grab-target').boundingBox();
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

test('touch reaches full draw and an off-ornament swipe reaches Reset at 320 × 200', async (t) => {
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
    const target = await page.locator('.ornament-grab-target').boundingBox();
    assert.ok(target.y + target.height <= canvas.y + canvas.height);
    assert.ok(initial.pullPoint.y - initial.readyPoint.y >= 32,
      'There is room for a full-power pull in the short playfield');
    await swipeToReset();
    await status.getByText(/^Ready/).waitFor();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForFunction((y) =>
      window.scrollY === 0 && window.ornamentFrame.readyPoint.y === y, initial.readyPoint.y);

    const ready = await page.evaluate(() => window.ornamentFrame);
    const grab = { x: ready.readyPoint.x, y: ready.readyPoint.y + 12 };
    const fullPull = { x: grab.x, y: ready.canvasBottom - 2 };
    assert.ok(fullPull.y - grab.y < 32, 'the low grab leaves less than the normal minimum travel');
    await dispatch('touchStart', [grab]);
    await dispatch('touchMove', [fullPull]);
    await page.waitForFunction((origin) => {
      const offset = window.ornamentFrame.worldPosition.map((value, index) => value - origin[index]);
      return Math.hypot(...offset) > 1.68;
    }, ready.worldPosition);
    await page.getByText('Draw 100%', { exact: true }).waitFor();
    t.diagnostic(`320 × 200 touch reached 100% draw with ${(fullPull.y - grab.y).toFixed(0)} CSS px of travel.`);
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
