import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { decorations, groundY, maxPull, presents, testVelocity, treeLayers, treeZ } from '../src/layout.js';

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
    const aimedPull = {
      x: grab.x + (pull.x - grab.x) * 0.2,
      y: grab.y + (pull.y - grab.y) * 0.2,
    };
    assert.equal(await page.evaluate(() => window.ornamentFrame.aimSight), null);
    const reset = page.getByRole('button', { name: 'Reset' });
    const shots = () => page.evaluate(() => window.ornamentShots);

    const modelId = () => page.evaluate(() => window.ornamentFrame.models[0].uuid);
    const initialModel = await modelId();
    await reset.click();
    await page.waitForFunction((previous) => window.ornamentFrame.models[0].uuid !== previous, initialModel);
    const firstModel = await modelId();
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(aimedPull.x, aimedPull.y);
    await status.getByText(/^Ready/).waitFor();
    assert.equal(await modelId(), firstModel);
    await page.mouse.up();
    await status.getByText('In flight', { exact: true }).waitFor();
    await page.waitForFunction(() => window.ornamentFrame.aimSight === null);
    await assertOpposesPull(page, grab, aimedPull);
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

    await dispatch('touchStart', [grab]);
    await dispatch('touchMove', [pull]);
    await dispatch('touchMove', [{ x: canvas.x - 8, y: pull.y }]);
    await dispatch('touchEnd');
    await status.getByText('In flight', { exact: true }).waitFor();
    const afterTouchRelease = await shots();
    assert.equal(afterTouchRelease.length, 2);
    await assertOpposesPull(page, grab, { x: canvas.x - 8, y: pull.y });
    t.diagnostic('Touch release 8 CSS px beyond the canvas added exactly one steered shot.');
    await reset.click();
    await status.getByText(/^Ready/).waitFor();
    assert.equal(await page.locator('#chaos-score-value').textContent(), '000000');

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
    const afterOutsideRelease = await shots();
    assert.equal(afterOutsideRelease.length, 3);
    await assertOpposesPull(page, grab, { x: canvas.x - 8, y: pull.y });
    t.diagnostic('Mouse release 8 CSS px beyond the canvas added exactly one steered shot.');

    await reset.click();
    await page.getByRole('button', { name: 'Test launch' }).press('Enter');
    await status.getByText('In flight', { exact: true }).waitFor();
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
      import { Plane, World } from 'cannon-es';
      import { Color, PerspectiveCamera, Scene, Vector3 } from 'three';
      import { projectileRadius, slingshot, treeStar, treeZ } from '/src/layout.js';

      window.ornamentShots = [];
      window.ornamentHits = [];
      const reportedAttachments = new Set();
      const framedCamera = new PerspectiveCamera();
      const sparkColor = new Color();
      const addBody = World.prototype.addBody;
      World.prototype.addBody = function (body) {
        const result = addBody.call(this, body);
        if (body.velocity.lengthSquared() > 0) {
          const shot = {
            position: body.position.clone(),
            velocity: body.velocity.clone(),
            speed: body.velocity.length(),
            bodyCount: this.bodies.length,
            uniqueBodyCount: new Set(this.bodies).size,
            constraintCount: this.constraints.length,
            collisionListeners: this.bodies.map((entry) => entry._listeners?.collide?.length ?? 0),
            grounded: false,
            get verticalSpeed() { return body.velocity.y; },
            get active() { return body.world !== null; },
            redirect(position, velocity) {
              body.position.copy(position);
              body.velocity.copy(velocity);
              body.aabbNeedsUpdate = true;
            },
          };
          body.addEventListener('collide', ({ body: target }) => {
            if (target.shapes[0] instanceof Plane) shot.grounded = true;
          });
          window.ornamentShots.push(shot);
        }
        return result;
      };

      Scene.prototype.onBeforeRender = (renderer, scene, camera) => {
        if (renderer.getRenderTarget()) return;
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
        const fallingBauble = scene.getObjectByName('tree-decoration-17');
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
          gentlePullPoint: {
            x: readyPoint.x,
            y: readyPoint.y + Math.min(fullDrag, Math.min(canvas.bottom, innerHeight) - readyPoint.y - 3) * 0.25,
          },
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
          firedCount: fired.length,
          attachmentCount: attachments.length,
          looseFiredPositions: fired.filter((model) => model.parent === scene).map((model) => model.position.toArray()),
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
          giftToys: scene.children.filter(({ name }) => name.startsWith('gift-toy-'))
            .map(({ position, userData }) => ({ position: position.toArray(), restHeight: userData.restHeight })),
          giftFragments: scene.getObjectByName('gift-wrapper-fragments').children.filter(({ visible }) => visible).length,
          projectionShift,
          celebrating: scene.getObjectByName('celebration-sparks').visible,
          celebrationPoint: scene.getObjectByName('celebration-sparks').position.toArray(),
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
                size: material.size, depthTest: material.depthTest,
              };
            }),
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
    const maxSpeed = 90;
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

test('edge-limited mouse and touch drags match the preset speed at its draw and reach full speed', async () => {
  await withBrowserPage(async (page, url) => {
    await page.setViewportSize({ width: 1050, height: 613 });
    await page.goto(url);
    await page.evaluate(() => import('/ornament-render-probe.js'));
    await page.waitForFunction(() => window.ornamentFrame);
    const { readyPoint, fullDrag, canvasBottom } = await page.evaluate(() => window.ornamentFrame);
    const grab = { x: Math.round(readyPoint.x), y: Math.round(readyPoint.y) };
    const travel = canvasBottom - grab.y - 3;
    assert.ok(travel < fullDrag * 0.95, 'a vertical pull runs out of room before the reference diagonal');

    const lastSpeed = () => page.evaluate(() => window.ornamentShots.at(-1).speed);
    await page.getByRole('button', { name: 'Test launch' }).click();
    const presetSpeed = await lastSpeed();
    assert.ok(Math.abs(presetSpeed - 60) < 1e-9);

    const reset = page.getByRole('button', { name: 'Reset' });
    const touch = await page.context().newCDPSession(page);
    await page.evaluate(() => {
      window.releasePointers = [];
      document.querySelector('canvas').addEventListener('pointerup', ({ isTrusted, pointerType }) => {
        window.releasePointers.push({ isTrusted, pointerType });
      });
    });

    for (const pointerType of ['mouse', 'touch']) {
      for (const draw of [0.5, presetSpeed / 90, 1]) {
        await reset.click();
        const end = { x: grab.x, y: Math.round(grab.y + travel * draw) };
        if (pointerType === 'mouse') {
          await page.mouse.move(grab.x, grab.y);
          await page.mouse.down();
          await page.mouse.move(end.x, end.y, { steps: 4 });
        } else {
          await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [grab] });
          await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [end] });
        }

        const drawPercent = Math.round(draw * 100);
        await page.getByText(`Draw ${drawPercent}%`, { exact: true }).waitFor();
        if (pointerType === 'mouse') await page.mouse.up();
        else await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

        const speed = await lastSpeed();
        const tolerance = draw === 1 || draw === 0.5 ? 0.01 : 90 / travel;
        assert.ok(Math.abs(speed - 90 * draw) <= tolerance, `${pointerType} launched at ${speed} world units/s`);
        assert.deepEqual(await page.evaluate(() => window.releasePointers.at(-1)), { isTrusted: true, pointerType });
      }
    }
    await touch.detach();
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
        { angle: away, draw: 0.16, checkHit: true },
        { angle: away, draw: 0.21, checkHit: true },
        { angle: away + 0.035, draw: 0.2, checkHit: true },
        { angle: away, draw: 1.02, checkHit: true },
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
          return deltaX * (end.x - grab.x) + deltaY * (end.y - grab.y) > 20 &&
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
      assert.equal(hits.length, 4);
      assert.ok(Math.abs(shots[3].speed - 90) < 0.01);
      assert.ok(hits[1] >= 3.75 && hits[1] > hits[0] + 0.6, `contact heights: ${hits}`);
      assert.ok(shots[1].speed > shots[0].speed + 2);
      t.diagnostic(`${phone ? 'Phone touch' : 'Desktop mouse'} maximum screen-angle error ${Math.max(...errors)
        .toFixed(2)}° across six shots. Tree hits at ${hits.map((y) => y.toFixed(2)).join(', ')} world units.`);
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
      const score = () => document.querySelector('#chaos-score-value').textContent;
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

      const canRelaunch = !launch.disabled;
      const scoreBeforeSecondLaunch = Number(score());
      launch.click();
      for (let frame = 0; frame < 120 && status.textContent === 'In flight'; frame += 1) {
        window.advanceFrame();
      }
      const secondHit = window.ornamentFrame;
      const secondHitScoreDelta = Number(score()) - scoreBeforeSecondLaunch;
      advance(30);
      const afterSecondHit = window.ornamentFrame;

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
        afterCollision, flightFrames, maxDecorationDrift, canRelaunch, secondHit, secondHitScoreDelta, afterSecondHit, replay,
        flightStatus, flightScore, afterAbortedFlight, hitScore, chainScore, afterRepeatContacts,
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
    assert.equal(result.secondHitScoreDelta, 5_000);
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
    assert.deepEqual([result.hitScore, result.chainScore, result.settledScore],
      ['035000', '038000', '040000']);
    assert.equal(result.afterRepeatContacts, result.settledScore);
    assert.equal(result.restingScore, result.settledScore);
    assert.equal(result.resetScore, '000000');
    assert.equal(result.replayScore, result.settledScore);
    assert.equal(result.finalScore, '000000');
    assert.match(result.finalStatus, /^Ready/);
    assert.deepEqual(result.finalPosition, result.ready.worldPosition);

    assert.equal(result.bindings.length, 8);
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
    await page.goto(url);
    const toggle = page.getByRole('button', { name: 'Enhanced effects' });
    assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
    const { changed, area } = await page.evaluate(() => {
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
      document.querySelector('#effects').click();
      const disabled = sample();

      let changed = 0;
      for (let index = 0; index < enabled.length; index += 4) {
        if (Math.abs(enabled[index] - disabled[index]) > 1 ||
            Math.abs(enabled[index + 1] - disabled[index + 1]) > 1 ||
            Math.abs(enabled[index + 2] - disabled[index + 2]) > 1) changed += 1;
      }
      return { changed, area: canvas.width * canvas.height };
    });
    assert.ok(changed > 0 && changed < area * 0.02);
    assert.equal(await toggle.getAttribute('aria-pressed'), 'false');

    await page.goto(new URL('?without-hdr', url).href);
    assert.equal(await toggle.isVisible(), false);
    await page.getByRole('button', { name: 'Test launch' }).click();
    const result = await page.evaluate(() => {
      const status = document.querySelector('#round-status');
      for (let frame = 0; frame < 120 && status.textContent === 'In flight'; frame += 1) {
        window.advanceFrame(frame * 1000 / 60);
      }
      return { status: status.textContent, score: document.querySelector('#chaos-score-value').textContent };
    });
    assert.deepEqual(result, { status: 'Tree hit', score: '035000' });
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
          // Repeated bounces can emit sparks after the scoring contacts.
          for (let batch = 0; batch < 40; batch += 1) window.advanceFrame(4);
          return { hit, preHitBursts, secondaryBursts, expired: window.ornamentFrame };
        });

        assert.equal(ready.sparkBursts.length, 0);
        assert.equal(ready.celebrating, false);
        assert.equal(preHitBursts, 0);
        assert.equal(hit.sparkBursts.length, 1);
        assert.equal(hit.celebrating, reducedMotion === 'no-preference');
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
          document.querySelector('#launch').click();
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
          const cleared = await reset();
          assert.equal(cleared.celebrating, false);
          assert.equal(cleared.sparkBursts.length, 0);
          assert.equal(cleared.projectionShift, 0);

          assert.equal((await replay()).celebrating, true);
          const toggle = page.getByRole('button', { name: 'Enhanced effects' });
          await toggle.focus();
          await page.keyboard.press('Space');
          assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
          const disabled = await replay();
          assert.equal(disabled.status, 'Tree hit');
          assert.equal(disabled.celebrating, false);
          assert.equal(disabled.sparkBursts.length, 1);
          assert.equal(await page.locator('#chaos-score-value').textContent(), '035000');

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
          assert.equal((await reset()).sparkBursts.length, 0);
        }
      }, [renderProbe]);
    });
  }
});

test('a mouse-fired ornament bursts a gift, lands its toy near the tree, and resets', async () => {
  await withBrowserPage(async (page, url) => {
    await page.addInitScript(() => {
      let callback;
      let frame = 0;
      window.requestAnimationFrame = (next) => { callback = next; };
      window.advanceFrame = () => callback(frame++ * 1000 / 60);
    });
    await page.goto(url);
    const { x, y } = await page.evaluate(async () => {
      await import('/ornament-render-probe.js');
      window.advanceFrame();
      return window.ornamentFrame.readyPoint;
    });
    // A short draw toward the lower-left group of presents.
    await page.mouse.move(Math.round(x), Math.round(y));
    await page.mouse.down();
    await page.mouse.move(Math.round(x) + 6, Math.round(y) + 30);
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
      document.querySelector('#reset').click();
      window.advanceFrame();
      return { burst, groundedAtBurst, airborne, landed, reset: snapshot() };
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
    assert.deepEqual(result.reset, { giftVisible: true, giftToys: [], giftFragments: 0 });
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
      runtime.launch({ velocity: { x: 0, y: 8, z: 0 } });
      const launchScore = score;
      for (let step = 0; step < 30 && state === 'in-flight' && score === hitScore; step += 1) advance();
      const afterReaction = { state, score };
      runtime.dispose();
      return { hitState, hitScore, launchScore, afterReaction };
    });

    assert.equal(result.hitState, 'hit');
    assert.equal(result.hitScore, 35_000);
    assert.equal(result.launchScore, result.hitScore);
    assert.deepEqual(result.afterReaction, { state: 'in-flight', score: 36_000 });
  });
});

test('first snow contact reloads while the missed ornament remains in play', async () => {
  await withBrowserPage(async (page, url) => {
    await page.addInitScript(() => {
      let callback;
      let frame = 0;
      window.requestAnimationFrame = (next) => { callback = next; };
      window.advanceFrame = () => callback(frame++ * 1000 / 60);
    });
    await page.goto(url);
    const ready = await page.evaluate(async () => {
      await import('/ornament-render-probe.js');
      window.advanceFrame();
      return window.ornamentFrame;
    });
    const grab = ready.readyPoint;
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(grab.x, grab.y - ready.fullDrag * 0.75);
    await page.mouse.up();

    const result = await page.evaluate(() => {
      const status = document.querySelector('#round-status');
      const launch = document.querySelector('#launch');
      const grabTarget = document.querySelector('.ornament-grab-target');
      const disabledInFlight = launch.disabled && grabTarget.hidden;
      const shot = window.ornamentShots[0];
      for (let frame = 0; frame < 120 && !shot.grounded; frame += 1) window.advanceFrame();
      const afterContact = window.ornamentFrame;
      const reloadedOnContact = shot.grounded && !launch.disabled && !grabTarget.hidden;
      const contactStatus = status.textContent;
      launch.click();
      window.advanceFrame();
      return {
        disabledInFlight, reloadedOnContact, contactStatus, afterContact,
        secondShotCount: window.ornamentShots.length,
        firedDuringSecond: window.ornamentFrame.firedCount,
      };
    });
    assert.ok(result.disabledInFlight);
    assert.ok(result.reloadedOnContact);
    assert.equal(result.contactStatus, 'Missed');
    assert.equal(result.afterContact.firedCount, 1);
    assert.equal(result.afterContact.attachmentCount, 0);
    assert.deepEqual(result.afterContact.worldPosition, ready.worldPosition);
    assert.notEqual(result.afterContact.models[0].uuid, ready.models[0].uuid);
    assert.equal(result.secondShotCount, 2);
    assert.equal(result.firedDuringSecond, 1);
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
      assert.ok(Math.abs(speed - 90) < 0.01, `${name} launched at ${speed} units/s`);
    }
  }, [renderProbe]);
});

test('an off-center touch aims at 320 × 640 with a clear Draw readout', async () => {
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
    const aimedPull = {
      x: x + (pullPoint.x - readyPoint.x) * 0.2,
      y: readyPoint.y + (pullPoint.y - readyPoint.y) * 0.2,
    };
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [{ x, y: readyPoint.y }],
    });
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [aimedPull],
    });
    const draw = page.locator('.draw-readout').getByText(/^Draw [1-9]\d*%$/);
    await draw.waitFor();
    const drawBounds = await draw.boundingBox();
    const scoreBounds = await page.locator('#chaos-score').boundingBox();
    assert.ok(drawBounds.y >= scoreBounds.y + scoreBounds.height,
      'The Draw readout stays wholly below the score while pulling');
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.locator('#round-status').getByText('Tree hit', { exact: true }).waitFor();
  }, [renderProbe]);
});

test('touch reaches full draw, resets without scrolling, and hits the tree at 320 × 200', async (t) => {
  await withBrowserPage(async (page, url) => {
    await page.setViewportSize({ width: 320, height: 200 });
    await page.goto(url);
    await page.evaluate(() => import('/ornament-render-probe.js'));
    await page.waitForFunction(() => window.ornamentFrame);
    const status = page.locator('#round-status');
    const reset = page.getByRole('button', { name: 'Reset' });
    const launch = page.getByRole('button', { name: 'Test launch' });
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
    assert.equal(await page.locator('h1').count(), 0);
    for (const control of [launch, reset]) {
      const { x, y, width, height } = await control.boundingBox();
      assert.ok(x >= canvas.x && x + width <= canvas.x + canvas.width);
      assert.ok(y >= canvas.y && y + height <= Math.min(canvas.y + canvas.height, 200));
    }
    const touch = await page.context().newCDPSession(page);
    const dispatch = (type, touchPoints = []) =>
      touch.send('Input.dispatchTouchEvent', { type, touchPoints });
    const ready = await page.evaluate(() => window.ornamentFrame);
    const target = await page.locator('.ornament-grab-target').boundingBox();
    assert.ok(target.y + target.height <= canvas.y + canvas.height);
    assert.ok(ready.pullPoint.y - ready.readyPoint.y >= 32,
      'There is room for a full-power pull in the short playfield');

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
    assert.ok(Math.abs(speed - 90) < 0.01);

    await status.getByText('Tree hit', { exact: true }).waitFor();
    await page.waitForFunction(() => window.ornamentFrame.sparkBursts.length === 0);
    await reset.tap();
    await status.getByText(/^Ready/).waitFor();
    assert.equal(await launch.isEnabled(), true);
    assert.equal(await page.evaluate(() => window.scrollY), 0);
    await page.waitForFunction((y) => window.ornamentFrame.readyPoint.y === y, ready.readyPoint.y);

    const lowerPowerTravelY = (fullPull.y - grab.y) * 0.2;
    const lowerPowerPull = { x: grab.x + lowerPowerTravelY * slope, y: grab.y + lowerPowerTravelY };
    await dispatch('touchStart', [grab]);
    await dispatch('touchMove', [lowerPowerPull]);
    await page.getByText(/^Draw (19|2[0-2])%$/).waitFor();
    await dispatch('touchEnd');
    await status.getByText('Tree hit', { exact: true }).waitFor();
  }, [renderProbe]);
});
