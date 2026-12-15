import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { campaignLevels } from '../src/campaign-levels.js';
import { launchForward as forward, launchOrigin as origin, maxPull, launchSpeed } from '../src/layout.js';

const probe = {
  name: 'campaign-route-probe',
  transform(source, id) {
    if (id.endsWith('/src/frosty-crossing.js')) return source.replace('    clear, resize, hit, update,',
      '    clear, resize, hit, update,\n    get routeActors() { return actors.map(({ phase, model }) => ({ phase, point: model.root.position.toArray() })); },');
    if (id.endsWith('/src/reindeer-crossing.js')) return source.replace('    get bellsSettled()', '    get routePhase() { return phase; },\n    get bellsSettled()');
    if (!id.endsWith('/src/runtime.js')) return;
    return ("import { launchForward, launchSpeed, maxPull } from './layout.js';\n" + source).replace('  const playfield = createScene();', '  renderer.render = () => {};\n  const playfield = createScene();')
      .replace('  let nextAmmo = 0;', '  let launches = 0;\n  let nextAmmo = 0;')
      .replace('    nextAmmo = 0;', '    launches = 0;\n    nextAmmo = 0;')
      .replace('    const shot = round.launch(', '    launches += 1;\n    const shot = round.launch(')
      .replace('  function resetRound(startingScore, saved)', `
        window.routeProbe = {
          fire(draw, yawDegrees, pitchDegrees) {
            const yaw = yawDegrees * Math.PI / 180;
            const pitch = pitchDegrees * Math.PI / 180;
            const { x: forwardX, z: forwardZ } = launchForward;
            const speed = launchSpeed * 1.25 * draw;
            return launch({
              velocity: {
                x: (forwardX * Math.cos(yaw) - forwardZ * Math.sin(yaw)) * Math.cos(pitch) * speed,
                y: Math.sin(pitch) * speed,
                z: (forwardZ * Math.cos(yaw) + forwardX * Math.sin(yaw)) * Math.cos(pitch) * speed,
              },
              position: { x: launchOrigin.x - forwardX * maxPull * draw, y: launchOrigin.y, z: launchOrigin.z - forwardZ * maxPull * draw },
            });
          },
          read() {
            return { ...attempt.snapshot(), state, launches, physicsTick: round.tick,
              aimTarget: objectives.aimTarget, frosty: frostyCrossing.routeActors,
              reindeer: { phase: crossing.routePhase, point: reindeer.root.position.toArray() },
              toys: [...landedToys].map(([body, model]) => ({ slot: model.userData.slot, point: body.position.toArray() })),
            };
          },
        };
        function resetRound(startingScore, saved)`);
  },
};
// The probe uses normal launch admission and trajectory math. It reads actor positions
// for deterministic lead and suppresses drawing while fixed simulation ticks run.
test('all 30 campaign levels reject blind shots and have an aimed medal route', async (t) => {
  const server = await createServer({
    plugins: [probe],
    cacheDir: 'node_modules/.vite-campaign-routes',
    server: { host: '127.0.0.1', port: 0 },
  });
  await server.listen();
  let browser;
  try {
    browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
    const url = server.resolvedUrls.local[0];
    // Leave room for the stacked checklist while preserving the camera framing used by the actor routes.
    const page = await browser.newPage({ viewport: { width: 844, height: 646 }, reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      let frame;
      let now = 0;
      window.requestAnimationFrame = (callback) => { frame = callback; };
      window.advance = (ticks) => {
        for (let step = 0; step < ticks; step += 5) frame(now += Math.min(5, ticks - step) * 1000 / 60 + 1e-10);
      };
    });
    const campaign = Object.fromEntries(campaignLevels.slice(0, 29).map(({ id }) => [id, { medal: 'bronze', ticks: 600, score: 0 }]));
    await page.context().addCookies([{ url, name: 'ornament_save_v2_%2F_1',
      value: encodeURIComponent(JSON.stringify({ id: 'difficulty', name: 'Route Tester', score: 0, best: 0, campaign })),
    }]);
    await page.goto(url);
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await page.getByRole('button', { name: 'Slot 1, Route Tester', exact: true }).click();
    const click = (selector) => page.locator(selector).evaluate((element) => element.click());
    const advance = (seconds) => page.evaluate((elapsed) => window.advance(Math.round(elapsed * 60)), seconds);
    const read = () => page.evaluate(() => window.routeProbe.read());
    async function start(id, beginClock = true) {
      await click(`.atlas-pin[data-level="${id}"]`);
      await click('#play-level');
      if (await page.locator('#effects').getAttribute('aria-pressed') === 'true') await click('#effects');
      if (beginClock) await page.locator('#viewport').press('=');
      await advance(1 / 60);
    }
    async function leave() {
      if (!(await read()).result) {
        await click('#game-menu-toggle');
        await click('#exit-to-main-menu');
      }
      await click('#attempt-map');
    }
    async function shoot(draw, yaw, pitch, wait = 0.65) {
      const ready = await read();
      if (ready.state === 'in-flight') await advance(1.2);
      const accepted = await page.evaluate((args) => window.routeProbe.fire(...args), [draw / 100, yaw, pitch]);
      if (!accepted) throw new Error('Launcher unavailable');
      await advance(wait);
    }
    const left = [100, -15, -2];
    const right = [100, 11, -2];
    const middle = [100, 0, 0];
    const gift11 = [30, -8, -3, 2.5];
    const gift12 = [30, 8, -3, 2];
    const gift14 = [30, 0, -5, 4];
    const gift15 = [30, -4, -5, 4];
    const deliveryLeft = [30, -1, -6, 2];
    const deliveryRight = [30, 12, -5, 2];
    const bankLeft = [45, -7, -2, 1];
    const bankRight = [45, 7, -2, 1];
    async function until(predicate, seconds) {
      for (let time = 0; time <= seconds; time += 1 / 12) {
        const snapshot = await read();
        const found = predicate(snapshot);
        if (found) return found;
        if (snapshot.result) throw new Error(`Attempt ended early: ${JSON.stringify(snapshot.result)}`);
        await advance(1 / 12);
      }
      throw new Error('Target window expired');
    }
    function angles(x, y, z, draw = 100) {
      const dx = x - origin.x + forward.x * maxPull * draw / 100;
      const dz = z - origin.z + forward.z * maxPull * draw / 100;
      const distance = Math.hypot(dx, dz);
      const speed = launchSpeed * 1.25 * 4.5 * draw / 100;
      const yaw = Math.atan2(dx, -dz) - Math.atan2(forward.x, -forward.z);
      const pitch = Math.atan2(y - origin.y + 4.91 * (distance / speed) ** 2, distance);
      return [draw, yaw * 180 / Math.PI, pitch * 180 / Math.PI];
    }
    async function deer(phase = 'crossing', min = -3.1) {
      const { point: [x, , z] } = await until(({ reindeer }) =>
        reindeer.phase === phase && reindeer.point[0] > min && reindeer.point[0] < 4 && reindeer, 25);
      await shoot(...angles(x + (phase === 'fetching' ? 0.35 : 0.60), 1.27, z));
    }
    async function frost(phase = 'walking', min = -4.7, head = true) {
      const { point: [x, , z] } = await until(({ frosty }) => frosty.find((actor) =>
        actor.phase === phase && actor.point[0] > min), 28);
      await shoot(...angles(x + 0.35, head ? 1.92 : 1.16, z), 0.45);
    }
    async function runShots(...routes) {
      for (const route of routes) await shoot(...route);
    }
    async function startFinaleFreezeChain() {
      await shoot(30, -8, -5, 2.5);
      await frost('walking', -4.7, false);
      await shoot(...middle);
      await frost('helping', -6.5, false);
    }
    const openingRoutes = {
      2: async () => runShots(middle),
      4: async () => {
        await shoot(30, -8, -5, 2.5);
        await advance(4.5);
        await runShots(deliveryLeft, deliveryRight);
      },
      5: async () => runShots(middle, [100, 0, 12]),
      6: async () => {
        await deer();
        await advance(4);
      },
      7: async () => {
        await frost();
        await advance(15);
      },
      8: async () => runShots(left, left, right, right),
      9: async () => runShots(left, middle),
      10: async () => {
        await shoot(...middle);
        await advance(2);
      },
      11: async () => {
        await shoot(...left);
        await frost('walking', -4.7, false);
        await advance(15);
      },
      12: async () => runShots(left, [100, 20 / 13, 20 / 13, 3.5]),
      13: async () => runShots([30, -8, -5, 4], [20, -5, -4, 4]),
      14: async () => {
        await advance(7.4);
        await runShots(deliveryLeft, deliveryRight);
        const { point: [x, y, z] } = await until(({ toys }) => toys.find(({ slot }) => slot === 18 || slot === 20), 3);
        await shoot(...angles(x, y, z, 30), 1.5);
      },
      15: async () => {
        await deer();
        await advance(20);
      },
      16: async () => {
        await frost();
        await frost('helping', -6.5);
        await advance(18);
      },
      17: async () => {
        await shoot(...left);
        await frost('walking', -4.7, false);
        await frost('helping', -6.5, false);
        await advance(18);
      },
      18: async () => {
        await deer();
        await runShots(left, right);
      },
      19: async () => {
        await deer();
        await runShots(deliveryLeft, deliveryRight);
      },
      20: async () => {
        await advance(7.4);
        await shoot(...deliveryRight);
        await advance(15);
        await shoot(30, -8, -5, 2.5);
        await advance(4.5);
        await shoot(...deliveryRight);
      },
      21: async () => runShots(middle),
      22: async () => {
        await shoot(...left);
        await frost('walking', -4.7, false);
        await shoot(...middle);
        await advance(16);
      },
      23: async () => {
        await advance(7.4);
        await shoot(...deliveryRight);
        await shoot(...middle);
        await advance(3);
      },
      24: async () => {
        await shoot(...left);
        await frost('walking', -4.7, false);
        await shoot(...middle);
        await advance(16);
      },
      25: async () => runShots(left, middle),
      26: async () => runShots(gift15, [20, -4, -3, 4], gift14, [20, 1, -4, 4]),
      27: async () => {
        await deer();
        await deer('fetching', -10);
        await advance(33);
      },
      28: async () => {
        await frost();
        const { point: previous } = await until(({ frosty }) => frosty[0].phase === 'escaping' && frosty[0], 24);
        await advance(5 / 60);
        const { frosty: [{ point: current }] } = await read();
        const [x, , z] = current.map((value, index) => value + (value - previous[index]) * 1.6);
        await shoot(...angles(x, 1.16, z), 0.5);
        await advance(18);
      },
      29: async () => {
        const [leftGoal, rightGoal, directGoal] = campaignLevels[28].goals;
        await shoot(...bankRight);
        await assertLiveRow(leftGoal, false, /^$/);
        await assertLiveRow(rightGoal, true, /^$/);
        await assertLiveRow(directGoal, false, /^Locked$/);
        await shoot(...bankLeft);
        await assertLiveRow(leftGoal, true, /^$/);
        await assertLiveRow(directGoal, false, /^Current$/);
      },
      30: async () => {
        await startFinaleFreezeChain();
        await runShots(deliveryLeft, deliveryRight);
        await deer();
        await advance(25);
      },
    };

    const aimedShots = {
      fir: [[100, 0, -3], middle, [100, 0, 11]],
      gift: { 11: gift11, 12: gift12 },
      grove: [left, right],
    };

    const live = page.locator('#attempt-goals');
    const results = page.locator('#result-goals');
    async function assertGoalCopy(list, level) {
      const rows = await list.locator('li').allTextContents();
      assert.equal(rows.length, level.goals.length, level.name);
      for (const [index, text] of rows.entries()) {
        assert.doesNotMatch(text, /\baim(?:s|ed|ing)?\b|\bstep \d+ of \d+\b/i, `${level.name}, goal ${index + 1}`);
      }
    }

    async function assertLiveRow(label, checked, state) {
      const checkbox = page.getByRole('checkbox', { name: label, exact: true });
      const row = live.locator('li').filter({ has: checkbox });
      assert.equal(await row.getByRole('checkbox').getAttribute('aria-checked'), String(checked), label);
      assert.match(await row.locator('.goal-progress').textContent(), state, label);
    }

    await t.test('long checklists use two columns without moving the playfield', async () => {
      const originalSize = page.viewportSize();
      const playfield = page.locator('#viewport');
      const geometry = () => live.evaluate((list) => {
        const field = document.querySelector('#viewport').getBoundingClientRect();
        const panel = list.closest('section').getBoundingClientRect();
        const rows = [...list.children].map((row) => row.getBoundingClientRect());
        return {
          scroll: window.scrollY,
          top: field.top,
          height: field.height,
          panelTop: panel.top,
          panelBottom: panel.bottom,
          columns: new Set(rows.map((row) => row.left)).size,
          rowsFit: rows.every((row) => row.top >= panel.top && row.bottom <= panel.bottom),
        };
      });
      try {
        for (const id of [24, 26, 27, 28, 30]) {
          await page.setViewportSize({ width: 1440, height: 900 });
          await page.locator(`.atlas-pin[data-level="${id}"]`).click();
          await page.locator('#play-level').click();
          await advance(1 / 60);
          try {
            for (const size of [{ width: 1440, height: 900 }, { width: 667, height: 375 }, { width: 320, height: 200 }]) {
              await page.setViewportSize(size);
              const layout = await geometry();
              const context = `level ${id} at ${size.width} × ${size.height}`;
              assert.equal(layout.columns, 2, context);
              assert.ok(layout.rowsFit, context);
              assert.ok(layout.panelTop >= layout.top + layout.height, context);
              assert.equal(layout.scroll, 0, context);
              if (size.height > 200) assert.ok(layout.panelBottom <= size.height, context);
            }
            const before = await geometry();
            await playfield.press('=');
            await advance(1 / 60);
            await shoot(...middle);
            const after = await geometry();
            assert.equal(after.top, before.top);
            assert.equal(after.height, before.height);
            assert.equal(after.panelTop, before.panelTop);
            assert.equal(after.scroll, 0);
            assert.ok(after.rowsFit);
          } finally {
            await leave();
          }
        }
      } finally {
        await page.setViewportSize(originalSize);
      }
    });

    await t.test('the second marked gift shows only its status in the HUD and results', async () => {
      await start(3);
      const progress = (list) => list.locator('li').nth(1).locator('.goal-progress').textContent();
      const secondGift = 'Second, open the marked red gift on the right with a fresh shot.';
      try {
        assert.equal(await live.locator('li').nth(1).getByRole('checkbox', { name: secondGift, exact: true }).count(), 1);
        assert.equal(await progress(live), 'Locked');
        await shoot(...gift11);
        assert.equal(await live.locator('li').nth(1).getAttribute('aria-current'), 'step');
        assert.equal(await progress(live), 'Current');
        await click('#game-menu-toggle');
        await click('#exit-to-main-menu');
        assert.equal(await results.locator('li').nth(1).getByRole('checkbox', { name: secondGift, exact: true, checked: false }).count(), 1);
        assert.equal(await progress(results), 'Incomplete');
      } finally {
        await leave();
      }
    });

    await t.test('Restart level appears above the expired countdown and resets the active attempt', async () => {
      await start(1, false);
      const restart = page.getByRole('button', { name: 'Restart level', exact: true });
      const clock = page.locator('#attempt-clock');
      const originalSize = page.viewportSize();
      try {
        assert.equal(await restart.isVisible(), false);
        await page.locator('#viewport').press('=');
        await advance(1 / 60);
        await shoot(...middle);
        const { ticks } = await read();
        await advance(29 - ticks / 60);
        assert.equal(await clock.textContent(), '0:01');
        assert.equal(await restart.isVisible(), false);
        await advance(1);
        assert.equal(await clock.textContent(), '0:00');
        assert.ok(await restart.isVisible());

        for (const size of [{ width: 1280, height: 900 }, { width: 320, height: 200 }]) {
          await page.setViewportSize(size);
          const button = await restart.boundingBox();
          const timer = await page.locator('.attempt-timer').boundingBox();
          assert.ok(button.y >= 0 && button.y + button.height <= timer.y);
        }

        await restart.click();
        const reset = await read();
        assert.equal(reset.ticks, 0);
        assert.equal(reset.launches, 0);
        assert.equal(await clock.textContent(), '0:30');
        assert.equal(await page.locator('#attempt-clock-label').textContent(), 'Ready');
        assert.equal(await restart.isVisible(), false);
        assert.equal(await page.locator('#viewport').evaluate((element) => element === document.activeElement), true);
      } finally {
        await page.setViewportSize(originalSize);
        await leave();
      }
    });

    await t.test('the walking reindeer schedule waits for the first aim input', async () => {
      await start(6, false);
      try {
        const { reindeer: { phase } } = await read();
        await advance(60);
        assert.equal((await read()).ticks, 0);
        assert.equal((await read()).reindeer.phase, phase);
        await page.locator('#viewport').press('=');
        await advance(1 / 60);
        await advance(4);
        const live = await read();
        assert.equal(live.ticks, 240);
        assert.equal(live.reindeer.phase, 'crossing');
        assert.equal(live.launches, 0);
      } finally {
        await leave();
      }
    });

    await t.test('a fresh shot that opens the red gift first still fails Rip the Ribbon', async () => {
      await start(3);
      try {
        await shoot(...gift12);
        assert.match((await read()).result?.failure ?? '', /in order/);
        assert.match(await page.locator('#attempt-summary').textContent(), /in order/);
      } finally {
        await leave();
      }
    });

    await t.test('Keep the Star still fails on an upper-tier shot', async () => {
      await start(25);
      try {
        await shoot(...aimedShots.fir[2]);
        assert.equal((await read()).result?.failure, 'The upper tier was hit.');
      } finally {
        await leave();
      }
    });

    await t.test('Loose Cargo can earn a medal after its former ten-launch cap', async () => {
      await start(12);
      try {
        await shoot(...left);
        for (let shot = 0; shot < 9; shot += 1) await shoot(100, 90, -65, 1);
        await shoot(100, 20 / 13, 20 / 13, 3.5);
        const ready = await read();
        assert.equal(ready.launches, 11);
        assert.equal(ready.goals[0].count, 1);
        assert.equal(ready.aimTarget?.label, 'the right grove fir');

        await shoot(...aimedShots.grove[1]);
        const clear = await read();
        assert.equal(clear.launches, 12);
        assert.equal(clear.goals[1].count, 1);
        assert.equal(clear.result?.medal, 'gold');
        assert.equal(clear.result.failure, undefined);
        assert.equal(await page.getByRole('dialog', { name: 'Gold medal' }).isVisible(), true);
      } finally {
        await leave();
      }
    });

    await t.test('every formerly capped level reloads after missing past its old cap', async () => {
      const details = page.locator('#attempt-details');
      const resultDialog = page.getByRole('dialog', { name: 'Level failed' });
      const formerCaps = [10, 10, 10, 12, 12, 12, 13, 12, 13, 14, 10, 14, 14, 14, 10, 14, 15, 14, 8, 22];
      for (const { id, name } of campaignLevels.slice(10)) {
        const shots = formerCaps[id - 11] + 1;
        await click(`.atlas-pin[data-level="${id}"]`);
        assert.doesNotMatch(await page.locator('#briefing-setup').textContent(), /launches/i, name);
        await start(id, false);
        try {
          const spent = await page.evaluate((shots) => {
            const { fire, read } = window.routeProbe;
            for (let fired = 0; fired < shots; fired += 1) {
              if (!fire(1, 90, -65)) break;
              window.advance(60);
            }
            return read();
          }, shots);
          assert.equal(spent.launches, shots, name);
          assert.equal(spent.state, 'missed', name);
          assert.equal(spent.result, undefined, name);
          assert.equal(await resultDialog.isVisible(), false, name);
          assert.doesNotMatch(await details.textContent(), /launch(?:es)? left/i, name);
          assert.equal(await page.locator('.ornament-grab-target').isVisible(), true, name);
        } finally {
          await leave();
        }
      }
    });

    await t.test('Bring Back the Bells can recover a drop on launch twelve and clear with later shots', async () => {
      await start(15);
      try {
        for (let shot = 0; shot < 11; shot += 1) await shoot(100, 90, -65, 1);
        await deer();
        const drop = await read();
        assert.equal(drop.launches, 12);
        assert.equal(drop.state, 'reindeer-hit');
        assert.equal(drop.goals[0].count, 0, 'The dropped bells are still awaiting recovery');
        assert.equal(drop.result, undefined);

        await until(({ aimTarget }) => aimTarget?.kind === 'grove', 25);
        await shoot(...aimedShots.grove[0]);
        await shoot(...aimedShots.grove[1]);
        const clear = await read();
        assert.equal(clear.launches, 14);
        assert.ok(clear.result?.medal);
        assert.equal(clear.result.failure, undefined);
      } finally {
        await leave();
      }
    });

    await t.test('missing the escape makes a later hat return current again', async () => {
      await start(28);
      try {
        await frost();
        await until(({ frosty }) => frosty[0].phase === 'escaping', 24);
        await assertLiveRow('Second, let a helper return that hat.', true, /Complete$/);
        await assertLiveRow('Third, freeze that Frosty during his escape.', false, /Current$/);

        // Spend Ice away from Frosty and wait for the next walk with Standard loaded.
        await shoot(100, 90, -65, 1);
        await frost();
        await assertLiveRow('Second, let a helper return that hat.', false, /Current$/);
        await assertLiveRow('Third, freeze that Frosty during his escape.', false, /Locked$/);
      } finally {
        await leave();
      }
    });

    await t.test('finale tracks the two opening sequences independently and preserves partial results', async () => {
      await start(30);
      const checkedRows = (list) => list.getByRole('checkbox').evaluateAll((boxes) => boxes.map((box) => ({
        label: document.getElementById(box.getAttribute('aria-labelledby')).textContent,
        checked: box.getAttribute('aria-checked'),
      })));

      try {
        assert.equal(await live.getByRole('checkbox').count(), 11);
        await assertLiveRow('First, freeze Frosty.', false, /Current$/);
        await assertLiveRow('Second, freeze his first helper while Frosty is frozen.', false, /Locked$/);
        await assertLiveRow('First, drop a bell set in the marked lane.', false, /Current$/);
        await assertLiveRow('Second, let a later reindeer carry that set off screen.', false, /Locked$/);

        await startFinaleFreezeChain();
        await assertLiveRow('First, freeze Frosty.', true, /Complete$/);
        await assertLiveRow('Second, freeze his first helper while Frosty is frozen.', true, /Complete$/);
        await assertLiveRow('Third, let a replacement thaw both.', false, /Current/);
        await assertLiveRow('First, drop a bell set in the marked lane.', false, /Current$/);

        await runShots(deliveryLeft, deliveryRight);
        await deer();
        await assertLiveRow('First, drop a bell set in the marked lane.', true, /Complete$/);
        await assertLiveRow('Second, let a later reindeer carry that set off screen.', false, /Current$/);

        const partial = await checkedRows(live);
        await click('#game-menu-toggle');
        await click('#exit-to-main-menu');
        assert.equal((await read()).result.abandoned, true);
        assert.deepEqual(await checkedRows(results), partial);
      } finally {
        await leave();
      }
    });

    for (const level of campaignLevels) {
      const { id, limits, name } = level;
      await t.test(`${id} ${name}`, async (caseTest) => {
        await start(id);
        try {
          // Seed each level independently so changes elsewhere cannot alter its sample.
          let seed = id;
          const random = () => {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return seed / 4294967296;
          };
          await advance(5 + random() * 3);
          await shoot(25 + random() * 75, -22 + random() * 44, -12 + random() * 25);
          await advance(limits.bronze + 1);
          const single = await read();
          assert.equal(single.launches, 1);
          assert.ok(!single.result || single.result.failure, 'One random shot cannot clear the attempt');
        } finally {
          await leave();
        }

        await start(id);
        try {
          for (let shot = 0; shot < 3 && !(await read()).result; shot++) {
            await shoot(...middle, 2.5);
          }
          await advance(limits.bronze + 1);
          const unaimed = await read();
          assert.ok(!unaimed.result || unaimed.result.failure, 'Repeated center shots cannot clear the attempt');
        } finally {
          await leave();
        }

        await start(id);
        try {
          await assertGoalCopy(live, level);
          await openingRoutes[id]?.();
          const { goals, aimTarget, result } = await read();
          assert.equal(result, undefined, 'The authored opening must leave the attempt in play');
          assert.ok(aimTarget, `Core goals incomplete: ${JSON.stringify(goals)}`);
          const boxes = live.getByRole('checkbox');
          const openingRows = await boxes.count() - level.aimRoute.length;
          assert.ok(openingRows >= level.objectives.length - 1);
          assert.equal(await live.getByRole('checkbox', { checked: true }).count(), openingRows);
          for (const [step, target] of level.aimRoute.entries()) {
            assert.deepEqual((await read()).aimTarget, target);
            const active = live.locator('[aria-current="step"]');
            assert.match(await active.textContent(), new RegExp(target.label));
            assert.equal(await active.locator('.goal-progress').textContent(), 'Current');
            assert.equal(await boxes.nth(openingRows + step).getAttribute('aria-checked'), 'false');
            const route = aimedShots[target.kind][target.index];
            assert.ok(route, `Missing replay aim for ${target.label}`);
            await shoot(...route);
            assert.equal(await boxes.nth(openingRows + step).getAttribute('aria-checked'), 'true');
            if (step + 1 < level.aimRoute.length) {
              assert.equal((await read()).result, undefined, 'A correct nonfinal shot must leave the attempt in play');
            }
          }
          const finish = await read();
          assert.ok(finish.result?.medal, JSON.stringify(finish));
          assert.equal(await results.getByRole('checkbox', { checked: false }).count(), 0);
          await assertGoalCopy(results, level);
          assert.ok(finish.launches >= 2, 'The clear uses multiple launches');
          caseTest.diagnostic(`${name} · ${finish.result.medal} · ${(finish.result.ticks / 60).toFixed(2)} s · ${finish.launches} launches`);
        } finally {
          await leave();
        }
      });
    }
  } finally {
    await browser?.close();
    await server.close();
  }
});
