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
  if (!level?.objective || !Number.isSafeInteger(result.ticks) || result.ticks < 1 ||
      !Number.isSafeInteger(result.score)) return progress;
  const medal = medalFor(level, result.ticks);
  if (!medal) return progress;

  const previous = progress?.[levelId];
  return {
    ...progress,
    [levelId]: {
      medal: medals.indexOf(previous?.medal) > medals.indexOf(medal) ? previous.medal : medal,
      ticks: Math.min(previous?.ticks ?? Infinity, result.ticks),
      score: Math.max(previous?.score ?? -Infinity, result.score),
    },
  };
}

export function createAttempt(level) {
  let count = 0;
  let ticks = 0;
  let result;
  const goal = level.objective.count;
  return {
    get finished() { return Boolean(result); },
    advance(events, score) {
      if (result) return;
      ticks += 1;
      count = Math.min(goal, count + (events[level.objective.event] ?? 0));
      const medal = count === goal ? medalFor(level, ticks) : undefined;
      if (medal || ticks >= level.limits.bronze * ticksPerSecond) result = { medal, score, ticks };
      return { count, goal, ticks, result };
    },
  };
}
