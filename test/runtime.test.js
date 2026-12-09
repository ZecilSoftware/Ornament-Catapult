import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

test('disposing from an impact subscriber leaves zero pending animation frames', async () => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
  try {
    await server.listen();
    const testUrl = new URL('runtime-test', server.resolvedUrls.local[0]).href;
    const browser = await chromium.launch({
      args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
    });

    try {
      const page = await browser.newPage();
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
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
});
