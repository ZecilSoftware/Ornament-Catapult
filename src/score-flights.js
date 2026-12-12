import { MathUtils, Vector3 } from 'three';
import { fixedStep } from './physics.js';

const flightDuration = 0.65;
const awardSpacing = 0.045;
const labelGap = 3;
const formatPoints = new Intl.NumberFormat('en-US');

function separateLabel(x, y, halfWidth, halfHeight, minY, maxY, placed, protectedAreas) {
  const preferredY = MathUtils.clamp(y, minY, maxY);
  const overlapsHorizontally = (other) => Math.abs(x - other.x) < halfWidth + other.halfWidth + labelGap;
  const clears = (row, other) => Math.abs(row - other.y) >= halfHeight + other.halfHeight + labelGap - 0.001;
  const neighbors = placed.filter(overlapsHorizontally);
  const reserved = protectedAreas.filter(overlapsHorizontally);
  const rows = [preferredY];
  for (const other of [...neighbors, ...reserved]) {
    const gap = halfHeight + other.halfHeight + labelGap;
    rows.push(other.y + gap, other.y - gap);
  }
  rows.sort((a, b) => Math.abs(a - preferredY) - Math.abs(b - preferredY));
  const available = rows.filter((row) => row >= minY && row <= maxY && reserved.every((area) => clears(row, area)));
  // A crowded set of awards can share a row while leaving the HUD readable.
  return available.find((row) => neighbors.every((other) => clears(row, other))) ?? available[0] ?? preferredY;
}

export function createScoreFlights(viewport, scoreTarget, { scoreNotice, superBaubleNotice, drawReadout }) {
  const layer = document.createElement('div');
  layer.className = 'score-flights';
  layer.setAttribute('aria-hidden', 'true');
  const announcement = document.createElement('span');
  announcement.className = 'visually-hidden';
  announcement.setAttribute('role', 'status');
  viewport.append(layer, announcement);
  const projected = new Vector3();
  const compact = window.matchMedia('(max-width: 32rem) and (max-height: 25rem)');
  let flights = [];
  let previousTick = 0;

  function clear() {
    flights = [];
    previousTick = 0;
    layer.replaceChildren();
    announcement.replaceChildren();
  }

  return {
    add(awards) {
      const announcements = [];
      let awardTick;
      let index = 0;
      for (const { points, point, tick, multiplier = 1, combo = false, callout } of awards.sort((a, b) => a.tick - b.tick)) {
        index = tick === awardTick ? index + 1 : 0;
        awardTick = tick;
        const label = document.createElement('span');
        const magnitude = formatPoints.format(Math.abs(points));
        label.textContent = points < 0 ? `−${magnitude}` : `+${magnitude}`;
        if (callout) {
          label.className = 'frosty-award';
          label.textContent = points ? `${callout} ${label.textContent}` : callout;
          const scoreChange = points ? ` ${points < 0 ? 'Minus' : 'Plus'} ${magnitude}.` : '';
          announcements.push(`${callout}.${scoreChange}`);
        } else if (combo) {
          label.className = 'combo-award';
          label.textContent = `Combo ${label.textContent}`;
          announcements.push(`Combo bonus. Plus ${formatPoints.format(points)}.`);
        } else if (multiplier > 1) {
          label.className = 'ricochet-award';
          label.textContent = `${multiplier}x ${label.textContent}`;
          announcements.push(`Ricochet bonus. ${multiplier} times points. Plus ${formatPoints.format(points)}.`);
        }
        layer.append(label);
        flights.push({
          label,
          points,
          point,
          tick,
          durationTicks: Math.ceil(((callout || combo || multiplier > 1 ? 1.25 : flightDuration) +
            awardSpacing * Math.min(index, 6)) / fixedStep),
          offsetY: 0,
        });
      }
      if (announcements.length) announcement.replaceChildren(announcements.join(' '));
    },
    update(tick, camera, reducedMotion) {
      const elapsed = (tick - previousTick) * fixedStep;
      previousTick = tick;
      if (!flights.length) return 0;
      const { left, top, width, height } = layer.getBoundingClientRect();
      const target = scoreTarget.getBoundingClientRect();
      const targetX = target.left - left + target.width / 2;
      const notice = scoreNotice && !scoreNotice.hidden ? scoreNotice.getBoundingClientRect() : null;
      const hudLeft = Math.min(target.left, notice?.left ?? target.left) - left;
      const hudRight = Math.max(target.right, notice?.right ?? target.right) - left;
      const hudBottom = Math.max(target.bottom, notice?.bottom ?? target.bottom) - top;
      const protectedAreas = [superBaubleNotice, compact.matches ? drawReadout : null]
        .filter((element) => element && !element.hidden)
        .map((element) => {
          const bounds = element.getBoundingClientRect();
          return {
            x: bounds.left - left + bounds.width / 2,
            y: bounds.top - top + bounds.height / 2,
            halfWidth: bounds.width / 2,
            halfHeight: bounds.height / 2,
          };
        });
      const placed = [];
      let arrived = 0;

      for (const flight of flights) {
        flight.width = flight.label.offsetWidth;
        flight.height = flight.label.offsetHeight;
      }
      // Give the next label to arrive the clearest path to the score.
      if (!reducedMotion) flights.sort((a, b) => (a.tick + a.durationTicks) - (b.tick + b.durationTicks));
      flights = flights.filter((flight) => {
        const { label, point, points, durationTicks } = flight;
        const ageTicks = tick - flight.tick;
        const progress = ageTicks / durationTicks;
        if (progress >= 1) {
          arrived += points;
          label.remove();
          return false;
        }

        projected.copy(point).project(camera);
        const travel = reducedMotion ? 0 : progress ** 1.5;
        const scale = 1 - 0.4 * travel;
        const halfWidth = flight.width * scale / 2;
        const halfHeight = flight.height * scale / 2;
        const insetX = Math.min(halfWidth + labelGap, width / 2);
        const startX = MathUtils.clamp((projected.x + 1) * width / 2, insetX, width - insetX);
        const startY = (1 - projected.y) * height / 2;
        const arc = reducedMotion ? 0 : Math.sin(Math.PI * progress);
        const x = MathUtils.clamp(MathUtils.lerp(startX, targetX, travel), insetX, width - insetX);
        const insetY = Math.min(halfHeight + labelGap, height / 2);
        const maxY = height - insetY;
        let minY = insetY;
        const arrivalY = hudBottom + halfHeight + labelGap;
        if (x + halfWidth + labelGap > hudLeft && x - halfWidth - labelGap < hudRight) {
          // Leave room for the total and any visible miss notice through arrival.
          minY = Math.min(maxY, arrivalY);
        }
        const naturalY = MathUtils.clamp(MathUtils.lerp(startY, arrivalY, travel) - arc * 26, insetY, maxY);
        const settleTime = Math.min(0.08, (durationTicks - ageTicks) * fixedStep);
        const offset = reducedMotion ? flight.offsetY : flight.offsetY * Math.max(0, 1 - elapsed / settleTime);
        const y = separateLabel(x, naturalY + offset, halfWidth, halfHeight, minY, maxY, placed, protectedAreas);
        flight.offsetY = y - naturalY;
        placed.push({ x, y, halfWidth, halfHeight });
        label.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(${scale})`;
        return true;
      });

      return arrived;
    },
    clear,
    dispose() {
      clear();
      layer.remove();
      announcement.remove();
    },
  };
}
