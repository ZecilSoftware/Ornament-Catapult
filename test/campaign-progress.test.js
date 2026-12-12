import assert from 'node:assert/strict';
import { test } from 'node:test';
import { campaignLevels } from '../src/campaign-levels.js';
import { createAttempt, discoveredLevels, medalFor, recordResult, ticksPerSecond } from '../src/campaign-progress.js';

test('campaign data has 30 distinct locations and strictly increasing medal limits', () => {
  assert.deepEqual(campaignLevels.map(({ id }) => id), Array.from({ length: 30 }, (_, index) => index + 1));
  assert.equal(new Set(campaignLevels.map(({ goals }) => goals.join(' '))).size, 30);
  for (const { x, y, goals, limits } of campaignLevels) {
    assert.ok(x > 0 && x < 100 && y > 0 && y < 100);
    assert.ok(goals.every(Boolean));
    assert.ok(0 < limits.gold && limits.gold < limits.silver && limits.silver < limits.bronze);
  }
});

test('medal limits include the finish tick, and a clear on the deadline beats expiry', () => {
  const [level] = campaignLevels;
  for (const [medal, seconds] of Object.entries(level.limits)) {
    assert.equal(medalFor(level, seconds * ticksPerSecond), medal);
  }
  const attempt = createAttempt(level);
  const expired = createAttempt(level);
  const deadline = level.limits.bronze * ticksPerSecond;
  for (let tick = 1; tick < deadline; tick += 1) {
    assert.equal(attempt.advance({}, 0).result, undefined);
    expired.advance({}, 0);
  }
  assert.deepEqual(attempt.advance({ treeHit: 1 }, 10_000).result,
    { medal: 'bronze', ticks: deadline, score: 10_000 });
  assert.equal(attempt.advance({ treeHit: 1 }, 20_000), undefined);
  assert.deepEqual(expired.advance({}, 0).result, { medal: undefined, ticks: deadline, score: 0 });
});

test('a successful replay merges independent records and reveals one new location', () => {
  assert.deepEqual(discoveredLevels().map(({ id }) => id), [1]);
  assert.equal(recordResult(undefined, 2, { ticks: 1, score: 10_000 }), undefined);
  const first = recordResult(undefined, 1, { ticks: 600, score: 21_000 });
  const replay = recordResult(first, 1, { ticks: 200, score: 10_000 });
  assert.deepEqual(replay[1], { medal: 'gold', ticks: 200, score: 21_000 });
  assert.deepEqual(discoveredLevels(replay).map(({ id }) => id), [1, 2]);
});
