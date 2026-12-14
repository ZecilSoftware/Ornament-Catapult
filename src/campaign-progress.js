import { campaignLevels } from './campaign-levels.js';

export const medals = ['bronze', 'silver', 'gold'];
export const ticksPerSecond = 60;

export function medalFor(level, ticks) {
  return medals.findLast((medal) => ticks <= level.limits[medal] * ticksPerSecond);
}

export function discoveredLevels(progress) {
  const boundary = campaignLevels.findIndex(({ id }) => !medals.includes(progress?.[id]?.medal));
  return boundary < 0 ? campaignLevels : campaignLevels.slice(0, boundary + 1);
}

export function recordResult(progress, levelId, result) {
  const level = discoveredLevels(progress).find(({ id }) => id === levelId);
  if (!level?.objectives || result.abandoned || result.failure || !Number.isSafeInteger(result.ticks) || result.ticks < 1 ||
      !Number.isSafeInteger(result.score)) return progress;
  const medal = medalFor(level, result.ticks);
  if (!medal) return progress;

  const previous = progress?.[levelId];
  const record = {
    medal: medals.indexOf(previous?.medal) > medals.indexOf(medal) ? previous.medal : medal,
    ticks: Math.min(previous?.ticks ?? Infinity, result.ticks),
    score: Math.max(previous?.score ?? -Infinity, result.score),
  };
  if (previous?.medal === record.medal && previous.ticks === record.ticks && previous.score === record.score) return progress;
  return { ...progress, [levelId]: record };
}

export function createAttempt(level) {
  let ticks = 0;
  let result;
  let goals = level.objectives.map(({ target }) => ({ count: 0, target }));
  const pointsByCategory = new Map();

  function finish(score, abandoned, failure) {
    const medal = abandoned || failure ? undefined : medalFor(level, ticks);
    result = { medal, ticks, score, abandoned, breakdown: Object.fromEntries(pointsByCategory), ...(failure && { failure }) };
  }

  function snapshot() {
    return { goals, ticks, result };
  }

  return {
    get finished() { return Boolean(result); },
    snapshot,
    addPoints(category, points) {
      if (points) pointsByCategory.set(category, (pointsByCategory.get(category) ?? 0) + points);
    },
    advance(events, score, totals = {}, failure, exhausted = false) {
      if (result) return;
      ticks += 1;
      goals = goals.map(({ count, target }, index) => ({
        count: Math.min(target, totals[level.objectives[index].event] ?? count + (events[level.objectives[index].event] ?? 0)),
        target,
      }));
      if (failure) finish(score, false, failure);
      else if (goals.every(({ count, target }) => count === target)) finish(score, false);
      else if (exhausted) finish(score, false, 'You used all your launches before completing the goals.');
      return snapshot();
    },
    abandon(score) {
      if (result) return;
      finish(score, true);
      return snapshot();
    },
  };
}
