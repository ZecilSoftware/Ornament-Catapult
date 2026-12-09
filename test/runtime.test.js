import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

async function withBrowserPage(run) {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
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

test('mouse and touch aim the loaded ornament and reset draws a fresh round', async () => {
  await withBrowserPage(async (page, url) => {
    await page.goto(url);
    const status = page.locator('#round-status');
    await status.getByText(/^Ready/).waitFor();
    const canvas = await page.locator('canvas').boundingBox();

    // Projected center of the launcher and a straight pull down the lane at this viewport size.
    const grab = { x: canvas.x + canvas.width * 0.276, y: canvas.y + canvas.height * 0.722 };
    const pull = { x: canvas.x + canvas.width * 0.228, y: canvas.y + canvas.height * 0.765 };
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
    await status.getByText('Tree hit', { exact: true }).waitFor();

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
    await reset.click();
    await status.getByText(/^Ready/).waitFor();
    assert.equal(await draws(), 4);

    await page.mouse.click(grab.x, grab.y);
    await status.getByText(/^Ready/).waitFor();
    await page.mouse.down();
    await page.mouse.move(pull.x, pull.y);
    await page.mouse.move(canvas.x - 8, pull.y);
    await page.mouse.up();
    await status.getByText('In flight', { exact: true }).waitFor();
    assert.equal(await draws(), 4);

    await reset.click();
    await page.getByRole('button', { name: 'Test launch' }).press('Enter');
    await status.getByText('In flight', { exact: true }).waitFor();
    assert.equal(await draws(), 5);
  });
});

test('each random draw shows exactly one of six distinct ornament meshes', async () => {
  await withBrowserPage(async (page, url) => {
    await page.goto(new URL('index.html', url).href);
    const variants = await page.evaluate(async () => {
      const { projectile, loadOrnament } = (await import('/src/scene.js')).createScene();
      const ornaments = projectile.children.filter((mesh) => mesh.geometry.type !== 'CylinderGeometry');
      const random = Math.random;
      try {
        return ornaments.map((_, index) => {
          Math.random = () => (index + 0.5) / ornaments.length;
          loadOrnament();
          return ornaments.filter((mesh) => mesh.visible).map((mesh) => mesh.geometry.type);
        });
      } finally {
        Math.random = random;
      }
    });
    assert.equal(variants.length, 6);
    assert.ok(variants.every((visible) => visible.length === 1));
    assert.equal(new Set(variants.flat()).size, 6);
  });
});
