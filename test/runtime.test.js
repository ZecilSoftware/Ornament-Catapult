import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { decorations, maxPull, presents, testVelocity, treeLayers } from '../src/layout.js';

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

async function assertOpposesPull(page, start, end) {
  const shot = await page.evaluate(() => window.projectLatestShot());
  const x = start.x - end.x;
  const y = start.y - end.y;
  const cosine = (shot.x * x + shot.y * y) / (Math.hypot(shot.x, shot.y) * Math.hypot(x, y));
  assert.ok(cosine > 0.999, `projected launch must oppose the pull (cosine ${cosine.toFixed(3)})`);
  return Math.acos(Math.min(cosine, 1)) * 180 / Math.PI;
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
    assert.equal(await page.evaluate(() => window.ornamentFrame.aimSight), null);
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
    await page.waitForFunction(() => window.ornamentFrame.aimSight === null);
    assert.equal(await draws(), 1);
    await assertOpposesPull(page, grab, pull);
    await status.getByText(/^(Tree hit|Missed)$/).waitFor();
    assert.equal(await status.textContent(), 'Tree hit', JSON.stringify((await shots()).at(-1)));

    await reset.click();
    const touch = await page.context().newCDPSession(page);
    const dispatch = (type, touchPoints = []) =>
      touch.send('Input.dispatchTouchEvent', { type, touchPoints });
    await dispatch('touchStart', [grab]);
    await dispatch('touchMove', [{ x: grab.x + 18, y: pull.y }]);
    await page.waitForFunction(({ x, y }) => {
      const { readyPoint, bandEndErrors, aimSight } = window.ornamentFrame;
      return readyPoint.x > x + 2 && readyPoint.y > y + 3 &&
        bandEndErrors.every((error) => error < 1e-6) && aimSight !== null;
    }, grab);
    await dispatch('touchCancel');
    await status.getByText(/^Ready/).waitFor();
    await page.waitForFunction((z) => window.ornamentFrame.z === z && window.ornamentFrame.aimSight === null, readyZ);
    assert.equal((await shots()).length, 1, 'a cancelled pull never adds a second projectile');
    t.diagnostic('Touch cancellation restored the loaded position and added zero shots.');
    assert.equal(await draws(), 2);

    await dispatch('touchStart', [grab]);
    await dispatch('touchMove', [pull]);
    await page.waitForFunction(() => window.ornamentFrame.aimSight !== null);
    const drawReadout = page.locator('.draw-readout');
    await drawReadout.waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Test launch' }).focus();
    await page.keyboard.press('Tab');
    assert.equal(await reset.evaluate((button) => button === document.activeElement), true);
    await page.keyboard.press('Enter');
    await dispatch('touchEnd');
    await status.getByText(/^Ready/).waitFor();
    await drawReadout.waitFor({ state: 'hidden' });
    await page.waitForFunction((z) => window.ornamentFrame.z === z && window.ornamentFrame.aimSight === null, readyZ);
    assert.equal((await shots()).length, 1, 'releasing a reset drag cannot launch');
    assert.equal(await draws(), 3);

    await dispatch('touchStart', [grab]);
    await dispatch('touchMove', [pull]);
    await dispatch('touchMove', [{ x: canvas.x - 8, y: pull.y }]);
    await dispatch('touchEnd');
    await status.getByText('In flight', { exact: true }).waitFor();
    assert.equal(await draws(), 3);
    const afterTouchRelease = await shots();
    assert.equal(afterTouchRelease.length, 2);
    await assertOpposesPull(page, grab, { x: canvas.x - 8, y: pull.y });
    t.diagnostic('Touch release 8 CSS px beyond the canvas added exactly one steered shot.');
    await reset.click();
    await status.getByText(/^Ready/).waitFor();
    assert.equal(await page.locator('#chaos-score').textContent(), 'Chaos score: 0');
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
    await assertOpposesPull(page, grab, { x: canvas.x - 8, y: pull.y });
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
      import { PerspectiveCamera, Scene, Vector3 } from 'three';
      import { projectileRadius, slingshot, treeStar, treeZ } from '/src/layout.js';

      window.ornamentShots = [];
      window.ornamentHits = [];
      let attachedShotCount = 0;
      const framedCamera = new PerspectiveCamera();
      const addBody = World.prototype.addBody;
      World.prototype.addBody = function (body) {
        const result = addBody.call(this, body);
        if (body.velocity.lengthSquared() > 0) {
          window.ornamentShots.push({
            position: body.position.clone(),
            velocity: body.velocity.clone(),
            speed: body.velocity.length(),
            bodyCount: this.bodies.length,
            uniqueBodyCount: new Set(this.bodies).size,
            constraintCount: this.constraints.length,
            collisionListeners: this.bodies.map((entry) => entry._listeners?.collide?.length ?? 0),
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
        const worldPosition = projectile.getWorldPosition(new Vector3());
        if (projectile.parent !== scene && attachedShotCount !== window.ornamentShots.length) {
          attachedShotCount = window.ornamentShots.length;
          window.ornamentHits.push(worldPosition.y);
        }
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
        const treeTip = toScreen(new Vector3().copy(treeStar.position).add(new Vector3(0, 0, treeZ)));
        const away = { x: readyPoint.x - treeTip.x, y: readyPoint.y - treeTip.y };
        const awayLength = Math.hypot(away.x, away.y);
        // These fixtures put the release below and to the right of the loaded ornament.
        const fullDrag = Math.min(264, Math.max(96, canvas.height * 0.42),
          (Math.min(canvas.bottom, innerHeight) - readyPoint.y - 3) * awayLength / away.y,
          (Math.min(canvas.right, innerWidth) - readyPoint.x - 3) * awayLength / away.x);
        const pull = (distance) => ({
          x: readyPoint.x + away.x / awayLength * distance,
          y: readyPoint.y + away.y / awayLength * distance,
        });
        window.projectLatestShot = () => {
          const shot = window.ornamentShots.at(-1);
          const start = new Vector3().copy(shot.position);
          const end = toScreen(start.clone().addScaledVector(shot.velocity, 0.05));
          const projectedStart = toScreen(start);
          return { x: end.x - projectedStart.x, y: end.y - projectedStart.y };
        };
        const fallingBauble = scene.getObjectByName('tree-decoration-19');
        const gift = scene.getObjectByName('present-0');
        const sight = scene.getObjectByName('aim-sight');
        const aimSight = sight?.visible ? {
          segment: Array.from(sight.geometry.getAttribute('instanceStart').data.array.slice(0, 6)),
          opacity: sight.material.opacity,
          width: sight.material.linewidth,
        } : null;
        const decorations = fallingBauble.parent.children.filter(({ name }) => name.startsWith('tree-decoration-'));
        const position = new Vector3();
        framedCamera.copy(camera).updateProjectionMatrix();
        const projectionShift = Math.hypot(...[8, 9].map((index) =>
          camera.projectionMatrix.elements[index] - framedCamera.projectionMatrix.elements[index]));
        window.ornamentFrame = {
          readyPoint,
          aimSight,
          gentlePullPoint: { x: readyPoint.x, y: readyPoint.y + fullDrag * 0.25 },
          fullDrag,
          treeTip,
          bandEndErrors,
          pullPoint: pull(fullDrag + 1),
          overPullPoint: pull(fullDrag + 13),
          canvasBottom: canvas.bottom,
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
          projectionShift,
          sparkBursts: scene.getObjectsByProperty('name', 'impact-sparks').filter(({ visible }) => visible)
            .map(({ position, geometry }) => ({ point: position.toArray(), count: geometry.drawRange.count })),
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
    await page.waitForFunction((readyZ) => window.ornamentFrame.z > readyZ + 0.5 &&
      window.ornamentFrame.aimSight !== null, z);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await page.mouse.up();
    await page.waitForFunction((readyZ) => window.ornamentFrame.z === readyZ &&
      window.ornamentFrame.aimSight === null, z);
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
    const maxSpeed = 30;
    const drawDistance = ({ position }) => Math.hypot(
      position.x - worldPosition[0], position.y - worldPosition[1], position.z - worldPosition[2],
    );
    assert.equal(launches.length, 3);
    assert.ok(gentle.speed > 0 && strong.speed > gentle.speed * 2);
    assert.ok(Math.abs(strong.speed - maxSpeed) < 0.01);
    assert.ok(Math.abs(beyondCap.speed - maxSpeed) < 0.01);
    assert.ok(Math.abs(drawDistance(gentle) - maxPull * 0.25) < 0.08);
    const fullDistance = drawDistance(beyondCap);
    assert.ok(Math.abs(fullDistance - maxPull) < 0.01);
    assert.ok(Math.hypot(pullPoint.x - readyPoint.x, pullPoint.y - readyPoint.y) > 176);
    t.diagnostic(`Full draw moved the ornament ${fullDistance.toFixed(2)} world units.`);
    t.diagnostic(`Physics launch speeds in world units/s (gentle, strong, beyond cap) ${[
      gentle.speed, strong.speed, beyondCap.speed,
    ].map((speed) => speed.toFixed(2)).join(', ')}.`);
  }, [renderProbe]);
});

test('desktop mouse and phone touch reverse angled pulls and reach the tree', async (t) => {
  await withBrowserPage(async (page, url) => {
    for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
      const phone = viewport.width < 500;
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: phone ? 'reduce' : 'no-preference' });
      await page.goto(url);
      await page.evaluate(() => import('/ornament-render-probe.js'));
      await page.waitForFunction(() => window.ornamentFrame);
      const status = page.locator('#round-status');
      const reset = page.getByRole('button', { name: 'Reset' });
      const touch = await page.context().newCDPSession(page);
      const dispatch = (type, touchPoints = []) =>
        touch.send('Input.dispatchTouchEvent', { type, touchPoints });
      const { readyPoint, treeTip, fullDrag, z } = await page.evaluate(() => window.ornamentFrame);
      const grab = { x: Math.round(readyPoint.x), y: Math.round(readyPoint.y) };
      const away = Math.atan2(readyPoint.y - treeTip.y, readyPoint.x - treeTip.x);
      const errors = [];

      for (const { angle, draw, checkHit } of [
        { angle: away, draw: 0.55, checkHit: true },
        { angle: away, draw: 0.69, checkHit: true },
        { angle: away + 0.035, draw: 0.62, checkHit: true },
        { angle: away + 0.6, draw: 0.95 },
        { angle: away - 0.65, draw: 0.75 },
      ]) {
        const end = {
          x: grab.x + Math.round(Math.cos(angle) * fullDrag * draw),
          y: grab.y + Math.round(Math.sin(angle) * fullDrag * draw),
        };
        const shotCount = errors.length + 1;
        if (phone) {
          await dispatch('touchStart', [grab]);
          await dispatch('touchMove', [end]);
        } else {
          await page.mouse.move(grab.x, grab.y);
          await page.mouse.down();
          await page.mouse.move(end.x, end.y);
        }

        await page.waitForFunction(({ grab, end }) => {
          const { readyPoint, bandEndErrors, aimSight } = window.ornamentFrame;
          const deltaX = readyPoint.x - grab.x;
          const deltaY = readyPoint.y - grab.y;
          return deltaX * (end.x - grab.x) + deltaY * (end.y - grab.y) > 100 &&
            bandEndErrors.length === 2 && bandEndErrors.every((error) => error < 1e-6) && aimSight !== null;
        }, { grab, end });
        const sight = await page.evaluate(() => window.ornamentFrame.aimSight);
        assert.equal(sight.opacity, phone ? 0.65 : 0.9);
        assert.equal(sight.width, 2.5);

        if (phone) await dispatch('touchEnd');
        else await page.mouse.up();
        await page.waitForFunction((count) => window.ornamentShots.length === count, shotCount);
        const { position, velocity } = await page.evaluate(() => window.ornamentShots.at(-1));
        const [startX, startY, startZ, nextX, nextY, nextZ] = sight.segment;
        assert.ok(Math.hypot(startX - position.x, startY - position.y, startZ - position.z) < 1e-5);
        assert.ok(Math.hypot(nextX - startX - velocity.x * 0.05, nextY - startY - velocity.y * 0.05,
          nextZ - startZ - velocity.z * 0.05) < 0.02);
        await page.waitForFunction(() => window.ornamentFrame.aimSight === null);
        errors.push(await assertOpposesPull(page, grab, end));
        if (checkHit) {
          await status.getByText(/^(Tree hit|Missed)$/).waitFor({ timeout: 8000 });
          assert.equal(await status.textContent(), 'Tree hit', `draw ${draw} at viewport ${viewport.width}`);
        }
        if (checkHit) {
          const expectedHits = shotCount;
          await page.waitForFunction((count) => window.ornamentHits.length === count, expectedHits);
        }
        await reset.click();
        await page.waitForFunction((readyZ) => window.ornamentFrame.z === readyZ, z);
      }

      const { shots, hits } = await page.evaluate(() => ({
        shots: window.ornamentShots, hits: window.ornamentHits,
      }));
      assert.equal(hits.length, 3);
      assert.ok(hits[1] >= 3.75 && hits[1] > hits[0] + 0.6, `contact heights: ${hits}`);
      assert.ok(shots[1].speed > shots[0].speed + 2);
      t.diagnostic(`${phone ? 'Phone touch' : 'Desktop mouse'} maximum screen-angle error ${Math.max(...errors)
        .toFixed(2)}° across five shots. Tree hits at ${hits.map((y) => y.toFixed(2)).join(', ')} world units.`);
      await touch.detach();
    }
  }, [renderProbe]);
});

test('the preset scores its chain reaction and replays two complete rounds without duplicate bodies or listeners', async () => {
  await withBrowserPage(async (page, url) => {
    await page.addInitScript(() => {
      const addEventListener = EventTarget.prototype.addEventListener;
      window.controlBindings = [];
      EventTarget.prototype.addEventListener = function (type, listener, options) {
        if ((this === window && type === 'blur') ||
            (this instanceof Element && this.matches('#launch, #reset, #viewport canvas, .ornament-grab-target') &&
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
    await page.goto(url);
    const result = await page.evaluate(async () => {
      await import('/ornament-render-probe.js');
      const status = document.querySelector('#round-status');
      const launch = document.querySelector('#launch');
      const reset = document.querySelector('#reset');
      const score = () => document.querySelector('#chaos-score').textContent;
      const advance = (frames) => {
        // Batch up to four fixed steps within the runtime's catch-up limit.
        for (let frame = 0; frame < frames; frame += 4) {
          window.advanceFrame(Math.min(4, frames - frame));
        }
      };
      window.advanceFrame();
      const ready = window.ornamentFrame;
      const bindings = [...window.controlBindings];

      launch.click();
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
      const hitScore = score();
      for (let frame = 0; frame < 5; frame += 1) window.advanceFrame();
      const swaying = window.ornamentFrame;

      for (let frame = 0; frame < 60; frame += 1) window.advanceFrame();
      const afterCollision = window.ornamentFrame;
      const chainScore = score();
      advance(90);
      const afterRepeatContacts = score();
      advance(260);
      const settledScore = score();
      advance(30);
      const restingScore = score();

      reset.click();
      window.advanceFrame();
      const resetFrame = window.ornamentFrame;
      const resetStatus = status.textContent;
      const resetScore = score();

      launch.click();
      for (let frame = 0; frame < 120 && status.textContent !== 'Tree hit'; frame += 1) {
        window.advanceFrame();
      }
      const replay = window.ornamentFrame;
      advance(420);
      const replayScore = score();
      reset.click();
      window.advanceFrame();

      return { ready, hit, hitStatus, swaying, resetFrame, resetStatus,
        afterCollision, flightFrames, maxDecorationDrift, replay,
        flightStatus, flightScore, afterAbortedFlight, hitScore, chainScore, afterRepeatContacts,
        settledScore, restingScore, resetScore, replayScore, finalScore: score(),
        finalStatus: status.textContent, finalPosition: window.ornamentFrame.worldPosition,
        bindings, finalBindings: window.controlBindings, launches: window.ornamentShots };
    });

    assert.equal(result.ready.decorationPositions.length, 21);
    assert.ok(result.flightFrames >= 30);
    assert.ok(result.maxDecorationDrift <= 1e-6, `A decoration moved ${result.maxDecorationDrift} before impact`);
    assert.equal(result.hitStatus, 'Tree hit');
    assert.notEqual(result.hit.parentId, result.ready.parentId);
    assert.equal(result.hit.parentName, 'tree-branch-2');
    assert.equal(result.swaying.parentId, result.hit.parentId);
    assert.deepEqual(result.swaying.localPosition, result.hit.localPosition);
    assert.ok(Math.abs(result.swaying.parentTilt - result.hit.parentTilt) > 0.001);
    assert.notDeepEqual(result.swaying.worldPosition, result.hit.worldPosition);
    assert.equal(result.afterCollision.hangerVisible, false);
    assert.ok(result.afterCollision.baubleY < 1);
    assert.match(result.resetStatus, /^Ready/);
    assert.equal(result.resetFrame.parentId, result.ready.parentId);
    assert.deepEqual(result.resetFrame.worldPosition, result.ready.worldPosition);
    assert.equal(result.resetFrame.hangerVisible, true);
    assert.deepEqual(result.resetFrame.decorationPositions, result.ready.decorationPositions);
    assert.equal(result.resetFrame.giftTilt, 0);
    assert.equal(result.replay.parentId, result.hit.parentId);
    assert.equal(result.replay.parentTilt, result.hit.parentTilt);
    assert.deepEqual(result.replay.worldPosition, result.hit.worldPosition);
    assert.equal(result.flightStatus, 'In flight');
    assert.equal(result.flightScore, 'Chaos score: 0');
    assert.match(result.afterAbortedFlight.status, /^Ready/);
    assert.equal(result.afterAbortedFlight.score, 'Chaos score: 0');
    assert.deepEqual(result.afterAbortedFlight.position, result.ready.worldPosition);
    assert.deepEqual([result.hitScore, result.chainScore, result.settledScore],
      ['Chaos score: 15', 'Chaos score: 16', 'Chaos score: 16']);
    assert.equal(result.afterRepeatContacts, result.chainScore);
    assert.equal(result.restingScore, result.settledScore);
    assert.equal(result.resetScore, 'Chaos score: 0');
    assert.equal(result.replayScore, result.settledScore);
    assert.equal(result.finalScore, 'Chaos score: 0');
    assert.match(result.finalStatus, /^Ready/);
    assert.deepEqual(result.finalPosition, result.ready.worldPosition);

    assert.equal(result.bindings.length, 8);
    assert.deepEqual(result.finalBindings, result.bindings);
    assert.equal(result.launches.length, 3);
    for (const launch of result.launches) {
      for (const axis of ['x', 'y', 'z']) {
        assert.equal(launch.velocity[axis], testVelocity[axis] * 1.5);
      }
      const expectedBodies = 3 + treeLayers.length + decorations.length + presents.length;
      assert.equal(launch.bodyCount, expectedBodies);
      assert.equal(launch.uniqueBodyCount, expectedBodies);
      assert.equal(launch.constraintCount, treeLayers.length + decorations.length);
      assert.ok(launch.collisionListeners.every((count) => count === 0 || count === 1));
      assert.equal(launch.collisionListeners.filter((count) => count === 1).length,
        1 + decorations.length + presents.length);
    }
  }, [renderProbe]);
});

test('impact sparks follow the preset chain reaction and clear on reset', async (t) => {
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
          let frame = 0;
          window.requestAnimationFrame = (next) => { callback = next; };
          window.advanceFrame = () => callback(frame++ * 1000 / 60);
        });
        await page.goto(url);
        await page.evaluate(async () => {
          await import('/ornament-render-probe.js');
          window.advanceFrame();
        });

        const launch = page.getByRole('button', { name: 'Test launch' });
        const ready = await page.evaluate(() => window.ornamentFrame);
        const button = await launch.boundingBox();
        if (reducedMotion === 'reduce') {
          await page.touchscreen.tap(button.x + button.width / 2, button.y + button.height / 2);
        } else {
          await page.mouse.click(button.x + button.width / 2, button.y + button.height / 2);
        }

        const { hit, preHitBursts, secondaryBursts, expired } = await page.evaluate(() => {
          let preHitBursts = 0;
          const status = document.querySelector('#round-status');
          for (let frame = 0; frame < 120 && status.textContent !== 'Tree hit'; frame += 1) {
            window.advanceFrame();
            if (status.textContent === 'In flight') preHitBursts += window.ornamentFrame.sparkBursts.length;
          }
          const hit = window.ornamentFrame;
          const secondaryBursts = [];
          for (let frame = 0; frame < 120; frame += 1) {
            window.advanceFrame();
            secondaryBursts.push(...window.ornamentFrame.sparkBursts);
          }
          return { hit, preHitBursts, secondaryBursts, expired: window.ornamentFrame };
        });

        assert.equal(ready.sparkBursts.length, 0);
        assert.equal(preHitBursts, 0);
        assert.equal(hit.sparkBursts.length, 1);
        const primary = hit.sparkBursts[0];
        assert.ok(Math.hypot(...primary.point.map((value, axis) => value - hit.worldPosition[axis])) < 0.35);
        assert.ok(secondaryBursts.some(({ point }) => Math.abs(point[1]) < 0.01));
        assert.equal(hit.projectionShift, 0, 'the preset grazes the upper tier');
        assert.equal(expired.sparkBursts.length, 0);

        async function hitMiddleTier() {
          const { readyPoint, pullPoint } = await page.evaluate(() => {
            document.querySelector('#reset').click();
            window.advanceFrame();
            return window.ornamentFrame;
          });
          const grab = { x: Math.round(readyPoint.x), y: Math.round(readyPoint.y) };
          const end = {
            x: Math.round(grab.x + (pullPoint.x - readyPoint.x) * 0.55),
            y: Math.round(grab.y + (pullPoint.y - readyPoint.y) * 0.55),
          };
          if (reducedMotion === 'reduce') {
            const touch = await page.context().newCDPSession(page);
            await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [grab] });
            await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [end] });
            await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            await touch.detach();
          } else {
            await page.mouse.move(grab.x, grab.y);
            await page.mouse.down();
            await page.mouse.move(end.x, end.y);
            await page.mouse.up();
          }
          return page.evaluate(() => {
            const status = document.querySelector('#round-status');
            for (let frame = 0; frame < 120 && status.textContent === 'In flight'; frame += 1) {
              window.advanceFrame();
            }
            return window.ornamentFrame;
          });
        }

        const strongHit = await hitMiddleTier();
        assert.equal(strongHit.sparkBursts.length, 1);
        assert.ok(strongHit.sparkBursts[0].count > primary.count);
        if (reducedMotion === 'reduce') assert.equal(strongHit.projectionShift, 0);
        if (reducedMotion === 'no-preference') {
          assert.ok(strongHit.projectionShift > 0 && strongHit.projectionShift <= 0.02);
          const settled = await page.evaluate(() => {
            for (let frame = 0; frame < 15; frame += 1) window.advanceFrame();
            return window.ornamentFrame;
          });
          assert.equal(settled.projectionShift, 0);
          const replay = await hitMiddleTier();
          assert.ok(replay.projectionShift > 0);
          await page.emulateMedia({ reducedMotion: 'reduce' });
          const muted = await page.evaluate(() => {
            window.advanceFrame();
            return window.ornamentFrame;
          });
          assert.equal(muted.projectionShift, 0);
          assert.equal(muted.sparkBursts.length, 1);
        }
        const reset = await page.evaluate(() => {
          document.querySelector('#reset').click();
          window.advanceFrame();
          return window.ornamentFrame;
        });
        assert.equal(reset.sparkBursts.length, 0);
        assert.equal(reset.projectionShift, 0);
      }, [renderProbe]);
    });
  }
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
      const speed = await page.evaluate(() => window.ornamentShots.at(-1).speed);
      assert.ok(Math.abs(speed - 30) < 0.01, `${name} launched at ${speed} units/s`);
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
    assert.ok(pullPoint.y - readyPoint.y >= 88,
      'There is room for a full-power pull inside the playfield');

    const touch = await page.context().newCDPSession(page);
    const x = readyPoint.x + 10;
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [{ x, y: readyPoint.y }],
    });
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ x: pullPoint.x + 10, y: pullPoint.y }],
    });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.locator('#round-status').getByText('Tree hit', { exact: true }).waitFor();
  }, [renderProbe]);
});

test('touch reaches full draw, resets by swiping, and hits the tree at 320 × 200', async (t) => {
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

    async function scrollToLauncher(readyY) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForFunction((y) =>
        window.scrollY === 0 && window.ornamentFrame.readyPoint.y === y, readyY);
    }

    const initial = await page.evaluate(() => window.ornamentFrame);
    const target = await page.locator('.ornament-grab-target').boundingBox();
    assert.ok(target.y + target.height <= canvas.y + canvas.height);
    assert.ok(initial.pullPoint.y - initial.readyPoint.y >= 32,
      'There is room for a full-power pull in the short playfield');
    await swipeToReset();
    await status.getByText(/^Ready/).waitFor();
    await scrollToLauncher(initial.readyPoint.y);

    const ready = await page.evaluate(() => window.ornamentFrame);
    const grab = { x: ready.readyPoint.x, y: ready.readyPoint.y + 12 };
    const endY = ready.canvasBottom - 2;
    const slope = (ready.readyPoint.x - ready.treeTip.x) / (ready.readyPoint.y - ready.treeTip.y);
    const fullPull = { x: grab.x + (endY - grab.y) * slope, y: endY };
    const travel = Math.hypot(fullPull.x - grab.x, fullPull.y - grab.y);
    assert.ok(travel < 96, 'the low grab leaves less than the normal minimum travel');
    await dispatch('touchStart', [grab]);
    await dispatch('touchMove', [fullPull]);
    await page.waitForFunction(({ origin, maxDistance }) => {
      const offset = window.ornamentFrame.worldPosition.map((value, index) => value - origin[index]);
      return Math.hypot(...offset) > maxDistance - 0.02;
    }, { origin: ready.worldPosition, maxDistance: maxPull });
    await page.getByText('Draw 100%', { exact: true }).waitFor();
    t.diagnostic(`320 × 200 touch reached 100% draw with ${travel.toFixed(0)} CSS px of travel.`);
    assert.equal(await page.evaluate(() => window.scrollY), 0);
    await dispatch('touchEnd');
    await status.getByText('In flight', { exact: true }).waitFor();
    const speed = await page.evaluate(() => window.ornamentShots.at(-1).speed);
    assert.ok(Math.abs(speed - 30) < 0.01);

    await swipeToReset();
    const button = await reset.boundingBox();
    await page.touchscreen.tap(button.x + button.width / 2, button.y + button.height / 2);
    await status.getByText(/^Ready/).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Test launch' }).isEnabled(), true);

    await scrollToLauncher(initial.readyPoint.y);
    const lowerPowerTravelY = (fullPull.y - grab.y) * 0.62;
    const lowerPowerPull = { x: grab.x + lowerPowerTravelY * slope, y: grab.y + lowerPowerTravelY };
    await dispatch('touchStart', [grab]);
    await dispatch('touchMove', [lowerPowerPull]);
    await page.getByText(/^Draw 6[0-5]%$/).waitFor();
    await dispatch('touchEnd');
    await status.getByText('Tree hit', { exact: true }).waitFor();
  }, [renderProbe]);
});
