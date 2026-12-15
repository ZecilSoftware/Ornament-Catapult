import assert from 'node:assert/strict';
import { test } from 'node:test';
import { campaignLevels } from '../src/campaign-levels.js';
import { campaignChecklist } from '../src/campaign-checklist.js';
import { createCampaignObjectives } from '../src/campaign-objectives.js';

const track = (id) => createCampaignObjectives(campaignLevels[id - 1]);
const sample = (tracker, score = 0, toyParked) => tracker.sample(score, { toyParked });

test('a Super objective counts distinct starting hangers within one reaction', () => {
  const tracker = track(9);
  tracker.observe('treeHit', { reactionId: 1, superBauble: true });
  tracker.observe('treeHit', { reactionId: 2, superBauble: true });
  const starting = true;
  for (const body of [1, 2, 3, 3]) tracker.observe('detach', { reactionId: 1, body, starting });
  for (const body of [4, 5]) tracker.observe('detach', { reactionId: 2, body, starting });
  tracker.observe('detach', { reactionId: 1, body: 6, starting: false });
  assert.equal(sample(tracker).superReaction, 3);
  for (const body of [6, 7]) tracker.observe('detach', { reactionId: 1, body, starting });
  assert.equal(sample(tracker).superReaction, 5);
});

test('Santa goals use a fresh delivery instance and match combos to the correct reaction and visit', () => {
  const refill = track(20);
  refill.observe('giftOpened', { slot: 1 });
  assert.equal(refill.firstDeliveryOpened, false);
  refill.observe('delivery', { slot: 18, visit: 1 });
  refill.observe('giftOpened', { slot: 18 });
  refill.observe('delivery', { slot: 19, visit: 2 });
  refill.observe('giftOpened', { slot: 19 });
  assert.equal(sample(refill).santaRefill, undefined);
  refill.observe('delivery', { slot: 18, visit: 2 });
  refill.observe('giftOpened', { slot: 18 });
  assert.equal(sample(refill).santaRefill, 1);

  const combo = track(23);
  combo.observe('delivery', { slot: 18, visit: 1 });
  combo.observe('santaHanger', { body: 1, visit: 1 });
  combo.observe('reactionStarted', { reactionId: 1 });
  combo.observe('giftOpened', { slot: 18 });
  combo.observe('reactionStarted', { reactionId: 2 });
  combo.observe('reactionStarted', { reactionId: 3 });
  combo.observe('detach', { body: 1, reactionId: 1 });
  combo.observe('combo', { reactionId: 1 });
  combo.observe('detach', { body: 1, reactionId: 2 });
  combo.observe('combo', { reactionId: 3 });
  assert.equal(sample(combo).santaCombo, undefined);
  combo.observe('combo', { reactionId: 2 });
  assert.equal(sample(combo).santaCombo, 1);
});

test('parking binds each marked toy and restarts the shared dwell if either leaves', () => {
  const tracker = track(26);
  const parked = new Set([1, 2, 3]);
  const tick = () => sample(tracker, 0, (body) => parked.has(body)).parking;
  tracker.observe('toyLanded', { slot: 14, body: 1 });
  tracker.observe('toyLanded', { slot: 15, body: 2 });
  tracker.observe('toyLanded', { slot: 11, body: 3 });
  tracker.observe('toyKnock', 1);
  tracker.observe('toyKnock', 3);
  for (let i = 0; i < 35; i++) assert.equal(tick(), 1);
  tracker.observe('toyKnock', 2);
  for (let i = 0; i < 29; i++) assert.equal(tick(), 1);
  parked.delete(2);
  assert.equal(tick(), 1);
  parked.add(2);
  for (let i = 0; i < 29; i++) assert.equal(tick(), 1);
  assert.equal(tick(), 2);
});

test('freeze objectives match returns, and temporary freeze points cannot satisfy After the Thaw', () => {
  const both = track(17);
  both.observe('hatLoss', { loss: 1, main: true, ice: true });
  both.observe('hatLoss', { loss: 2, ice: true, interrupted: 1 });
  both.observe('hatReturned', { loss: 3 });
  assert.equal(sample(both).doubleThaw, undefined);
  both.observe('hatReturned', { loss: 1 });
  assert.equal(sample(both).doubleThaw, 1);
  both.observe('hatReturned', { loss: 2 });
  assert.equal(sample(both).doubleThaw, 2);

  const score = track(24);
  score.observe('hatLoss', { loss: 1, main: true, ice: true });
  score.observe('hatLoss', { loss: 2, ice: true, interrupted: 1 });
  score.observe('combo', { reactionId: 1 });
  assert.equal(sample(score, 110_000).afterThaw, 0);
  score.observe('hatReturned', { loss: 1 });
  assert.equal(sample(score, 90_000).afterThaw, 0);
  score.observe('hatReturned', { loss: 2 });
  assert.equal(sample(score, 64_999).afterThaw, 0);
  assert.equal(sample(score, 65_000).afterThaw, 1);
});

test('Double Jingle rearms after a missed retriever and tracks only the new pair', () => {
  const tracker = track(27);
  const level = campaignLevels[26];
  const steps = () => campaignChecklist(level, {
    goals: [{ count: sample(tracker).doubleBells ?? 0, target: 2 }, { count: 0, target: 2 }],
    milestones: tracker.checklistMilestones(0),
  }).slice(0, 3).map(({ complete, current }) => ({ complete, current }));

  tracker.observe('bellDrop', { body: 1, marked: true });
  assert.deepEqual(steps(), [
    { complete: true, current: false },
    { complete: false, current: true },
    { complete: false, current: false },
  ]);
  tracker.observe('bellExit', 1);
  assert.deepEqual(steps(), [
    { complete: false, current: true },
    { complete: false, current: false },
    { complete: false, current: false },
  ]);
  tracker.observe('bellDrop', { body: 2, fetching: 1, marked: false });
  tracker.observe('bellDrop', { body: 3, marked: true });
  tracker.observe('bellDrop', { body: 4, fetching: 3 });
  tracker.observe('bellExit', 2);
  assert.equal(sample(tracker).doubleBells, 0);
  tracker.observe('bellExit', 4);
  assert.equal(sample(tracker).doubleBells, 1);
  tracker.observe('bellExit', 3);
  assert.equal(sample(tracker).doubleBells, 2);
});

test('parallel checklist goals tick independently of their combined opening objective', () => {
  const level = campaignLevels[18];
  const tracker = track(level.id);
  const rows = () => campaignChecklist(level, {
    goals: [{ count: sample(tracker).sleighTraffic, target: 1 }, { count: 0, target: 2 }],
    milestones: tracker.checklistMilestones(0),
  });
  tracker.observe('bellDrop', { body: 1, marked: true });
  assert.deepEqual(rows().map(({ complete }) => complete), [false, true, false, false]);
  tracker.observe('delivery', { slot: 18, visit: 1 });
  tracker.observe('giftOpened', { slot: 18 });
  assert.equal(rows()[0].count, 1);
  tracker.observe('delivery', { slot: 19, visit: 1 });
  tracker.observe('giftOpened', { slot: 19 });
  assert.deepEqual(rows().map(({ complete }) => complete), [true, true, false, false]);
});

test('Two for the Show requires one bank per grove in either order', () => {
  const level = campaignLevels[28];
  for (const [first, repeat, second, firstCompleted] of [
    [4, 0, 16, [true, false]],
    [16, 1, 4, [false, true]],
  ]) {
    const tracker = track(level.id);
    function readProgress() {
      const counts = sample(tracker);
      const goals = level.objectives.map(({ event, target }) => ({ count: counts[event] ?? 0, target }));
      tracker.syncAimRoute(goals);
      return campaignChecklist(level, { goals, aimTarget: tracker.aimTarget });
    }
    const attach = (targetIndex, ricochet) =>
      tracker.observe('sideAttach', { impact: { targetIndex, ricochet } });

    attach(first, false);
    attach(second, false);
    assert.deepEqual(readProgress().map(({ complete }) => complete), [false, false, false, false]);

    attach(first, true);
    attach(repeat, true);
    const partial = readProgress();
    assert.deepEqual(partial.map(({ complete }) => complete), [...firstCompleted, false, false]);
    assert.ok(partial.slice(0, 2).every(({ ordered, waiting }) => !ordered && !waiting));
    assert.equal(tracker.aimTarget, undefined);

    attach(second, true);
    const unlocked = readProgress();
    assert.deepEqual(unlocked.map(({ complete }) => complete), [true, true, false, false]);
    assert.equal(unlocked[2].current, true);
    assert.equal(unlocked[3].current, false);
  }
});

test('Second Chance waits for the new hat return after missing the first escape', () => {
  const level = campaignLevels[27];
  const tracker = track(level.id);
  const rows = () => campaignChecklist(level, {
    goals: [{ count: 0, target: 1 }, { count: 0, target: 2 }],
    milestones: tracker.checklistMilestones(0),
  });
  tracker.observe('hatLoss', { loss: 1, main: true, standard: true, crossing: 1 });
  tracker.observe('hatReturned', { loss: 1 });
  assert.equal(rows()[1].complete, true);
  assert.equal(rows()[2].current, true);

  // The first escape went by without an Ice hit. A new crossing supplies a new hat.
  tracker.observe('hatLoss', { loss: 2, main: true, standard: true, crossing: 2 });
  assert.equal(sample(tracker).hatReturn, 1);
  assert.equal(rows()[0].complete, true);
  assert.equal(rows()[1].complete, false);
  assert.equal(rows()[1].current, true);
  assert.equal(rows()[2].current, false);

  tracker.observe('hatReturned', { loss: 2 });
  assert.equal(rows()[1].complete, true);
  assert.equal(rows()[2].current, true);
});

test('the finale rearms its double-freeze checklist after a solo thaw', () => {
  const level = campaignLevels[29];
  const tracker = track(level.id);
  const rows = () => campaignChecklist(level, {
    goals: level.objectives.map(({ target }) => ({ count: 0, target })),
    milestones: tracker.checklistMilestones(0),
  });
  tracker.observe('hatLoss', { loss: 1, main: true, ice: true });
  tracker.observe('treeHit', { reactionId: 1, superBauble: true });
  for (const body of [1, 2, 3, 4, 5]) tracker.observe('detach', { reactionId: 1, body, starting: true });
  assert.equal(rows()[2].complete, true);
  assert.equal(rows()[3].current, true);

  tracker.observe('hatReturned', { loss: 1 });
  assert.equal(sample(tracker).coldSnap, 1);
  assert.equal(rows()[2].complete, false);
  assert.equal(rows()[2].current, true);
  assert.equal(rows()[3].current, false);
  assert.equal(rows()[5].current, true, 'The parallel bell sequence remains available');
});

test('an earlier shot cannot steal credit after the opening goal or advance two targets', () => {
  const level = campaignLevels[1];
  const tracker = createCampaignObjectives(level);
  const [lowerTier, rightGrove] = level.aimRoute;
  const contact = (shot, target) => tracker.observe('aimContact', { ...target, shot });

  tracker.syncAimRoute([{ count: 0, target: 4 }, { count: 0, target: 2 }]);
  const early = {};
  tracker.trackLaunch(early);
  assert.equal(tracker.aimTarget, undefined);

  tracker.syncAimRoute([{ count: 4, target: 4 }, { count: 0, target: 2 }]);
  contact(early, lowerTier);
  assert.equal(tracker.aimTarget, lowerTier);

  const first = {};
  tracker.trackLaunch(first);
  contact(first, rightGrove);
  assert.equal(tracker.aimTarget, lowerTier);
  contact(first, lowerTier);
  contact(first, rightGrove);
  assert.equal(tracker.aimTarget, rightGrove);
  assert.equal(sample(tracker).aimRoute, 1);

  const second = {};
  tracker.trackLaunch(second);
  contact(second, rightGrove);
  assert.equal(sample(tracker).aimRoute, 2);
  assert.equal(tracker.aimTarget, undefined);
});

test('opening the second marked gift early ends the attempt and retry starts with the first gift', () => {
  const level = campaignLevels[2];
  const attempt = createCampaignObjectives(level);
  const [first, second] = level.aimRoute;
  attempt.syncAimRoute([{ count: 0, target: 2 }]);
  const shot = {};
  attempt.trackLaunch(shot);
  attempt.observe('aimContact', { ...second, shot });
  assert.match(attempt.failure, /in order/);

  const retry = createCampaignObjectives(level);
  retry.syncAimRoute([{ count: 0, target: 2 }]);
  assert.equal(retry.failure, undefined);
  assert.equal(retry.aimTarget, first);
  assert.equal(sample(retry).aimRoute, undefined);
});
