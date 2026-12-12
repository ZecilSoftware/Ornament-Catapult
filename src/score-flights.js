import { MathUtils, Vector3 } from 'three';

const flightDuration = 0.65;
const awardSpacing = 0.045;
const labelGap = 3;
const formatPoints = new Intl.NumberFormat('en-US');

function separateLabel(x, y, halfWidth, halfHeight, minY, maxY, placed) {
  const preferredY = MathUtils.clamp(y, minY, maxY);
  const neighbors = placed.filter((other) => Math.abs(x - other.x) < halfWidth + other.halfWidth + labelGap);
  const rows = [preferredY];
  for (const other of neighbors) {
    const gap = halfHeight + other.halfHeight + labelGap;
    rows.push(other.y + gap, other.y - gap);
  }
  rows.sort((a, b) => Math.abs(a - preferredY) - Math.abs(b - preferredY));
  return rows.find((row) => row >= minY && row <= maxY &&
    neighbors.every((other) => Math.abs(row - other.y) >= halfHeight + other.halfHeight + labelGap - 0.001))
    ?? preferredY;
}

export function createScoreFlights(viewport, scoreTarget, scoreNotice) {
  const layer = document.createElement('div');
  layer.className = 'score-flights';
  layer.setAttribute('aria-hidden', 'true');
  const announcement = document.createElement('span');
  announcement.className = 'visually-hidden';
  announcement.setAttribute('role', 'status');
  viewport.append(layer, announcement);
  const projected = new Vector3();
  let flights = [];

  function clear() {
    flights = [];
    layer.replaceChildren();
    announcement.replaceChildren();
  }

  return {
    add(awards) {
      const announcements = [];
      awards.forEach(({ points, point, multiplier = 1, combo = false }, index) => {
        const label = document.createElement('span');
        label.textContent = `+${formatPoints.format(points)}`;
        if (combo) {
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
          age: -1,
          duration: (combo || multiplier > 1 ? 1.25 : flightDuration) + awardSpacing * Math.min(index, 6),
          offsetY: 0,
        });
      });
      if (announcements.length) announcement.replaceChildren(announcements.join(' '));
    },
    update(elapsed, camera, reducedMotion) {
      if (!flights.length) return 0;
      const { left, top, width, height } = layer.getBoundingClientRect();
      const target = scoreTarget.getBoundingClientRect();
      const targetX = target.left - left + target.width / 2;
      const targetY = target.top - top + target.height / 2;
      const notice = scoreNotice && !scoreNotice.hidden ? scoreNotice.getBoundingClientRect() : null;
      const placed = [];
      let arrived = 0;

      for (const flight of flights) {
        flight.age = flight.age < 0 ? 0 : flight.age + elapsed;
        flight.width = flight.label.offsetWidth;
        flight.height = flight.label.offsetHeight;
      }
      // Give the next label to arrive the clearest path to the score.
      if (!reducedMotion) flights.sort((a, b) => (a.duration - a.age) - (b.duration - b.age));
      flights = flights.filter((flight) => {
        const { label, point, points, duration } = flight;
        const progress = flight.age / duration;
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
        const x = MathUtils.lerp(startX, targetX, travel);
        const insetY = Math.min(halfHeight + labelGap, height / 2);
        const maxY = height - insetY;
        let minY = insetY;
        if (notice && x + halfWidth + labelGap > Math.min(notice.left, target.left) - left &&
            x - halfWidth - labelGap < Math.max(notice.right, target.right) - left) {
          // Keep even the closest award below the HUD until the miss notice clears.
          minY = Math.min(maxY, Math.max(notice.bottom, target.bottom) - top + halfHeight + labelGap);
        }
        const naturalY = MathUtils.clamp(MathUtils.lerp(startY, targetY, travel) - arc * 26, insetY, height - insetY);
        const settleTime = Math.min(0.08, duration - flight.age);
        const offset = reducedMotion ? flight.offsetY : flight.offsetY * Math.max(0, 1 - elapsed / settleTime);
        const y = separateLabel(x, naturalY + offset, halfWidth, halfHeight, minY, maxY, placed);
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
