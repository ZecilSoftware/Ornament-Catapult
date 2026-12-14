import assert from 'node:assert/strict';
import { test } from 'node:test';
import { campaignLevels } from '../src/campaign-levels.js';
import { campaignChecklist } from '../src/campaign-checklist.js';
import { createAttempt, discoveredLevels, medalFor, recordResult, ticksPerSecond } from '../src/campaign-progress.js';

test('campaign data has 30 distinct locations and strictly increasing medal limits', () => {
  assert.deepEqual(campaignLevels.map(({ id }) => id), Array.from({ length: 30 }, (_, index) => index + 1));
  assert.equal(new Set(campaignLevels.map(({ goals }) => goals.join(' '))).size, 30);
  for (const { x, y, goals, limits, objectives, aimRoute } of campaignLevels) {
    assert.ok(x > 0 && x < 100 && y > 0 && y < 100);
    assert.ok(goals.every(Boolean));
    assert.ok(goals.length >= objectives.length);
    assert.equal(objectives.at(-1).event, 'aimRoute');
    assert.equal(objectives.at(-1).target, aimRoute.length);
    assert.ok(aimRoute.length >= 2 || objectives.length >= 2);
    assert.ok(0 < limits.gold && limits.gold < limits.silver && limits.silver < limits.bronze);
  }
});

test('all briefings use the live checklist labels and number their aimed shots', () => {
  const parallel = new Set([8, 18, 19, 24, 26, 29, 30]);
  const ordinals = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth'];
  for (const level of campaignLevels) {
    const live = campaignChecklist(level, createAttempt(level).snapshot());
    assert.deepEqual(live.map(({ label }) => label), level.goals);
    const aims = live.slice(-level.aimRoute.length);
    const offset = parallel.has(level.id) ? 0 : live.length - aims.length;
    for (const [index, { label }] of aims.entries()) {
      const aim = level.aimRoute[index];
      const action = aim.kind === 'gift' ? 'open' : 'hit';
      const prerequisite = parallel.has(level.id) && index === 0 ? ' after completing the opening goals' : '';
      assert.equal(label, `${ordinals[offset + index]}, ${action} ${aim.label} with a fresh shot${prerequisite}.`);
    }
  }
  assert.deepEqual(campaignLevels[18].goals.slice(0, 2), [
    "Open 2 gifts from Santa's visit.",
    "Drop a reindeer's bells in the marked lane.",
  ]);
  assert.deepEqual(campaignLevels[28].goals.slice(0, 2), [
    'Bank into the nearest left grove fir.',
    'Bank into the farther left grove fir.',
  ]);
});

test('a clear on the Bronze tick earns a medal and later completions still finish', () => {
  const level = { ...campaignLevels[0], objectives: [{ event: 'treeHit', target: 1 }] };
  for (const [medal, time] of Object.entries(level.limits)) {
    assert.equal(medalFor(level, time * ticksPerSecond), medal);
  }
  const onTime = createAttempt(level);
  const late = createAttempt(level);
  const deadline = level.limits.bronze * ticksPerSecond;
  for (let tick = 1; tick < deadline; tick += 1) {
    assert.equal(onTime.advance({}, 0).result, undefined);
    assert.equal(late.advance({}, 0).result, undefined);
  }
  onTime.addPoints('mainTree', 10_000);
  assert.deepEqual(onTime.advance({ treeHit: 1 }, 10_000).result, {
    medal: 'bronze', ticks: deadline, score: 10_000, abandoned: false, breakdown: { mainTree: 10_000 },
  });
  assert.equal(onTime.advance({ treeHit: 1 }, 20_000), undefined);
  assert.equal(late.advance({}, 0).result, undefined);
  assert.equal(late.advance({}, 0).result, undefined);
  late.addPoints('misses', -1_000);
  late.addPoints('mainTree', 10_000);
  const finished = late.advance({ treeHit: 1 }, 9_000);
  assert.deepEqual(finished.result, {
    medal: undefined, ticks: deadline + 2, score: 9_000, abandoned: false,
    breakdown: { misses: -1_000, mainTree: 10_000 },
  });
  assert.deepEqual(finished.goals, [{ count: 1, target: 1 }]);
  assert.equal(recordResult(undefined, level.id, finished.result), undefined);
});

test('each goal tracks its own progress, and abandoning keeps a snapshot without recording a medal', () => {
  const [level] = campaignLevels;
  const attempt = createAttempt({
    ...level,
    objectives: [{ event: 'treeHit', target: 1 }, { event: 'startingBauble', target: 3 }],
  });
  const partial = attempt.advance({ treeHit: 1, startingBauble: 2 }, 10_000);
  assert.deepEqual(partial.goals, [{ count: 1, target: 1 }, { count: 2, target: 3 }]);
  assert.equal(partial.result, undefined);
  const abandoned = attempt.abandon(10_000);
  assert.deepEqual(abandoned.goals, partial.goals);
  assert.equal(abandoned.result.abandoned, true);
  assert.equal(abandoned.result.medal, undefined);
  assert.equal(recordResult(undefined, level.id, abandoned.result), undefined);
  assert.equal(attempt.advance({ startingBauble: 1 }, 15_000), undefined);
});

test('a successful replay merges independent records and reveals one new location', () => {
  assert.deepEqual(discoveredLevels().map(({ id }) => id), [1]);
  assert.equal(recordResult(undefined, 2, { ticks: 1, score: 10_000 }), undefined);
  const first = recordResult(undefined, 1, { ticks: 480, score: 21_000 });
  const replay = recordResult(first, 1, { ticks: 200, score: 10_000 });
  assert.deepEqual(replay[1], { medal: 'gold', ticks: 200, score: 21_000 });
  assert.deepEqual(discoveredLevels(replay).map(({ id }) => id), [1, 2]);
  assert.equal(recordResult(replay, 1, { ticks: 481, score: 20_000 }), replay);
});

test('each medalled clear unlocks its successor, and the finale records campaign completion', () => {
  let progress;
  for (const level of campaignLevels) {
    assert.equal(discoveredLevels(progress).at(-1).id, level.id);
    progress = recordResult(progress, level.id, { ticks: level.limits.bronze * ticksPerSecond, score: 0 });
    assert.equal(progress[level.id]?.medal, 'bronze');
  }
  assert.equal(discoveredLevels(progress).length, 30);
});

test('a forbidden hit on the completion tick ends the attempt without a medal', () => {
  const level = campaignLevels[24];
  const attempt = createAttempt(level);
  const clear = attempt.advance({ startingBauble: 7 }, 45_000, { aimRoute: 2 }, 'The upper tier was hit.', true);
  assert.equal(clear.goals[0].count, 7);
  assert.equal(clear.result.failure, 'The upper tier was hit.');
  assert.equal(clear.result.medal, undefined);
  const progress = Object.fromEntries(campaignLevels.slice(0, 24).map(({ id }) => [id, { medal: 'bronze' }]));
  assert.equal(recordResult(progress, 25, clear.result), progress);
});

test('a complete final launch wins before launch exhaustion is applied', () => {
  const level = campaignLevels[14];
  const clear = createAttempt(level).advance({}, 10_000, { bellRecovery: 1, aimRoute: 2 }, undefined, true);
  assert.equal(clear.result.medal, 'gold');
  const failed = createAttempt(level).advance({}, 5_000, { bellRecovery: 1, aimRoute: 1 }, undefined, true);
  assert.match(failed.result.failure, /used all your launches/);
  assert.equal(failed.result.medal, undefined);
});
