import { MathUtils, Vector3 } from 'three';

const flightDuration = 0.65;
const awardSpacing = 0.045;
const labelGap = 3;
const formatPoints = new Intl.NumberFormat('en-US');

function separateLabel(x, y, halfWidth, halfHeight, minY, maxY, placed, obstacles) {
  const preferredY = MathUtils.clamp(y, minY, maxY);
  const intersectsColumn = (other) => Math.abs(x - other.x) < halfWidth + other.halfWidth + labelGap;
  const fixed = obstacles.filter(intersectsColumn);
  const neighbors = [...fixed, ...placed.filter(intersectsColumn)];
  const rows = [preferredY, minY, maxY];
  const clears = (row, blocks) => blocks.every((other) =>
    Math.abs(row - other.y) >= halfHeight + other.halfHeight + labelGap - 0.001);
  for (const other of neighbors) {
    const gap = halfHeight + other.halfHeight + labelGap;
    rows.push(other.y + gap, other.y - gap);
  }
  rows.sort((a, b) => Math.abs(a - preferredY) - Math.abs(b - preferredY));
  const visibleRows = rows.filter((row) => row >= minY && row <= maxY && clears(row, fixed));
  // Crowded gold awards can share space. The HUD and penalties stay clear.
  return visibleRows.find((row) => clears(row, neighbors)) ?? visibleRows[0];
}

export function createScoreFlights(viewport, scoreTarget, scoreObstacles = []) {
  const layer = document.createElement('div');
  layer.className = 'score-flights';
  layer.setAttribute('aria-hidden', 'true');
  viewport.append(layer);
  const projected = new Vector3();
  let flights = [];

  function clear() {
    flights = [];
    layer.replaceChildren();
  }

  return {
    add(awards) {
      awards.forEach(({ points, point }, index) => {
        const label = document.createElement('span');
        const isPenalty = points < 0;
        label.textContent = `${isPenalty ? '−' : '+'}${formatPoints.format(Math.abs(points))}`;
        label.classList.toggle('score-penalty', isPenalty);
        layer.append(label);
        flights.push({
          label,
          points,
          point,
          age: -1,
          duration: flightDuration + awardSpacing * Math.min(index, 6),
          offsetY: 0,
        });
      });
    },
    update(elapsed, camera, reducedMotion) {
      if (!flights.length) return 0;
      const { left, top, width, height } = layer.getBoundingClientRect();
      const target = scoreTarget.getBoundingClientRect();
      const targetX = target.left - left + target.width / 2;
      const targetBottom = target.bottom - top;
      const obstacles = [target, ...scoreObstacles.map((element) => element.getBoundingClientRect())]
        .filter((rect) => rect.width > 0 && rect.height > 0)
        .map((rect) => ({
          x: rect.left - left + rect.width / 2,
          y: rect.top - top + rect.height / 2,
          halfWidth: rect.width / 2,
          halfHeight: rect.height / 2,
        }));
      const placed = [];
      let arrived = 0;

      for (const flight of flights) {
        flight.age = flight.age < 0 ? 0 : flight.age + elapsed;
        flight.width = flight.label.offsetWidth;
        flight.height = flight.label.offsetHeight;
      }
      // Place penalties before gold awards. Within each group, keep arrival order
      // for moving labels and preserve the previous placement order for reduced motion.
      flights.sort((a, b) => Number(b.points < 0) - Number(a.points < 0) ||
        (reducedMotion ? 0 : (a.duration - a.age) - (b.duration - b.age)));
      flights = flights.filter((flight) => {
        const { label, point, points, duration } = flight;
        const progress = flight.age / duration;
        if (progress >= 1) {
          arrived += points;
          label.remove();
          return false;
        }

        projected.copy(point).applyMatrix4(camera.matrixWorldInverse);
        if (projected.z < 0) {
          projected.applyMatrix4(camera.projectionMatrix);
        } else {
          // Keep the bearing of a shot behind the camera rather than mirroring it.
          const edge = Math.max(Math.abs(projected.x), Math.abs(projected.y));
          if (edge > 0) projected.divideScalar(edge);
          else projected.y = -1;
        }
        const travel = reducedMotion ? 0 : progress ** 1.5;
        const scale = 1 - 0.4 * travel;
        const halfWidth = flight.width * scale / 2;
        const halfHeight = flight.height * scale / 2;
        const insetX = Math.min(halfWidth + labelGap, width / 2);
        const startX = MathUtils.clamp((projected.x + 1) * width / 2, insetX, width - insetX);
        const arc = reducedMotion ? 0 : Math.sin(Math.PI * progress);
        const x = MathUtils.lerp(startX, targetX, travel);
        const insetY = Math.min(halfHeight + labelGap, height / 2);
        const maxY = height - insetY;
        const startY = MathUtils.clamp((1 - projected.y) * height / 2, insetY, maxY);
        const targetY = targetBottom + halfHeight + labelGap;
        const naturalY = MathUtils.clamp(MathUtils.lerp(startY, targetY, travel) - arc * 26, insetY, maxY);
        const settleTime = Math.min(0.08, duration - flight.age);
        const offset = reducedMotion ? flight.offsetY : flight.offsetY * Math.max(0, 1 - elapsed / settleTime);
        const y = separateLabel(x, naturalY + offset, halfWidth, halfHeight, insetY, maxY, placed, obstacles);
        label.style.visibility = y === undefined ? 'hidden' : '';
        if (y === undefined) return true;

        flight.offsetY = y - naturalY;
        const bounds = { x, y, halfWidth, halfHeight };
        if (points < 0) obstacles.push(bounds);
        else placed.push(bounds);
        label.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(${scale})`;
        return true;
      });

      return arrived;
    },
    clear,
    dispose() {
      clear();
      layer.remove();
    },
  };
}
