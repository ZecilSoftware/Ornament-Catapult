import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';

async function createTestFile(page) {
  await page.getByRole('button', { name: 'Slot 1, New game' }).click();
  await page.getByLabel('Player name').fill('Tester');
  await page.getByRole('button', { name: 'Start game' }).click();
  await page.getByRole('button', { name: 'Free Play', exact: true }).click();
}

test('a subpath build offers installation in the compact menu and plays offline', async (t) => {
  const outDir = await mkdtemp(join(tmpdir(), 'ornament-pwa-'));
  t.after(() => rm(outDir, { recursive: true, force: true }));
  await build({ base: './', build: { outDir }, logLevel: 'silent' });
  const server = await preview({
    base: '/ornaments/', build: { outDir }, preview: { host: '127.0.0.1', port: 0 },
  });
  t.after(() => new Promise((resolve) => server.httpServer.close(resolve)));
  const url = server.resolvedUrls.local[0];
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 280, height: 200 } });
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.chargeTime = 0;
    performance.now = () => window.chargeTime;
    window.promptsShown = 0;
    addEventListener('beforeinstallprompt', (event) => {
      if (event.isTrusted) event.stopImmediatePropagation();
    });
    window.offerInstall = () => {
      const event = new Event('beforeinstallprompt', { cancelable: true });
      event.prompt = async () => { window.promptsShown += 1; };
      return !dispatchEvent(event);
    };
  });
  await page.goto(url);
  await page.waitForFunction(() => navigator.serviceWorker.controller);

  const cdp = await context.newCDPSession(page);
  const appManifest = await cdp.send('Page.getAppManifest');
  assert.deepEqual(appManifest.errors, []);
  assert.equal(appManifest.manifest.startUrl, url);
  assert.deepEqual((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors, []);

  assert.equal(await page.evaluate(() => window.offerInstall()), true);
  const play = page.getByRole('button', { name: 'Play', exact: true });
  const menu = page.getByRole('button', { name: 'Game menu' });
  const install = page.getByRole('button', { name: 'Install app' });
  await play.click();
  await createTestFile(page);
  await menu.click();
  const installBounds = await install.boundingBox();
  const scoreBounds = await page.locator('#chaos-score').boundingBox();
  const panelBounds = await page.locator('#game-menu-panel').boundingBox();
  const grabBounds = await page.locator('.ornament-grab-target').boundingBox();
  assert.ok(installBounds.x + installBounds.width < scoreBounds.x);
  assert.ok(panelBounds.y + panelBounds.height < grabBounds.y);

  await install.press('Enter');
  assert.equal(await page.evaluate(() => window.promptsShown), 1);
  assert.equal(await menu.getAttribute('aria-expanded'), 'false');
  assert.ok(await menu.evaluate((element) => element === document.activeElement));
  await menu.click();
  assert.equal(await install.count(), 0);
  assert.equal(await page.evaluate(() => window.offerInstall()), true);
  await page.evaluate(() => dispatchEvent(new Event('appinstalled')));
  assert.equal(await install.count(), 0);

  await context.setOffline(true);
  await page.reload();
  const titleMusic = await page.evaluate(async () => {
    const response = await fetch('audio/music/mickeyscat-jazz-christmas-theme-background-music-no-copyright-644339.mp3');
    const bytes = await response.arrayBuffer();
    const audio = new OfflineAudioContext(1, 1, 44100);
    return { status: response.status, duration: (await audio.decodeAudioData(bytes)).duration };
  });
  assert.equal(titleMusic.status, 200);
  assert.ok(titleMusic.duration > 18);
  await play.click();
  await page.getByRole('button', { name: 'Slot 1, Tester', exact: true }).click();
  await page.getByRole('button', { name: 'Free Play', exact: true }).click();
  await menu.click();
  const grab = await page.locator('.ornament-grab-target').boundingBox();
  await page.mouse.move(grab.x + grab.width / 2, grab.y + grab.height / 2);
  await page.mouse.down();
  await page.evaluate(() => { window.chargeTime = 1000; });
  await page.mouse.up();
  assert.equal(await menu.getAttribute('aria-expanded'), 'false');
  await page.waitForFunction(() => document.querySelector('#round-status').textContent.startsWith('Tree hit'));

  const ipad = await browser.newPage({ viewport: { width: 280, height: 200 }, hasTouch: true });
  await ipad.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)' });
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 5 });
    Object.defineProperty(navigator, 'standalone', { value: location.search === '?standalone' });
    addEventListener('beforeinstallprompt', (event) => event.stopImmediatePropagation());
  });
  await ipad.goto(url);
  const ipadPlay = ipad.getByRole('button', { name: 'Play', exact: true });
  const ipadMenu = ipad.getByRole('button', { name: 'Game menu' });
  const hint = ipad.getByText('Share → Add to Home Screen');
  await ipadPlay.click();
  await createTestFile(ipad);
  await ipadMenu.click();
  const hintBounds = await hint.boundingBox();
  assert.ok(hintBounds.x + hintBounds.width < (await ipad.locator('#chaos-score').boundingBox()).x);
  assert.ok(hintBounds.y >= 0);
  await ipad.goto(`${url}?standalone`);
  await ipadPlay.click();
  await ipad.getByRole('button', { name: 'Slot 1, Tester', exact: true }).click();
  await ipad.getByRole('button', { name: 'Free Play', exact: true }).click();
  await ipadMenu.click();
  assert.equal(await hint.isVisible(), false);
});
