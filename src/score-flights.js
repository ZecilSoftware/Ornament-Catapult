import { MathUtils, Vector3 } from 'three';

const flightDuration = 0.65;
const awardSpacing = 0.045;
const formatPoints = new Intl.NumberFormat('en-US');

export function createScoreFlights(viewport, scoreTarget) {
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
        label.textContent = `+${formatPoints.format(points)}`;
        layer.append(label);
        flights.push({
          label,
          points,
          point,
          age: -1,
          duration: flightDuration + awardSpacing * Math.min(index, 6),
          drift: (index % 3 - 1) * 30,
        });
      });
    },
    update(elapsed, camera, reducedMotion) {
      if (!flights.length) return 0;
      const { left, top, width, height } = layer.getBoundingClientRect();
      const target = scoreTarget.getBoundingClientRect();
      const targetX = target.left - left + target.width / 2;
      const targetY = target.top - top + target.height / 2;
      const insetX = Math.min(42, width / 2);
      const insetY = Math.min(14, height / 2);
      let arrived = 0;

      flights = flights.filter((flight) => {
        const { label, point, points, duration, drift } = flight;
        // Start at the contact on the frame that creates the label.
        flight.age = flight.age < 0 ? 0 : flight.age + elapsed;
        const progress = flight.age / duration;
        if (progress >= 1) {
          arrived += points;
          label.remove();
          return false;
        }

        projected.copy(point).project(camera);
        const startX = MathUtils.clamp((projected.x + 1) * width / 2, insetX, width - insetX);
        const startY = MathUtils.clamp((1 - projected.y) * height / 2, insetY, height - insetY);
        const travel = reducedMotion ? 0 : progress ** 1.5;
        const arc = reducedMotion ? 0 : Math.sin(Math.PI * progress);
        const x = MathUtils.lerp(startX, targetX, travel) + arc * drift;
        const y = MathUtils.lerp(startY, targetY, travel) - arc * 26;
        label.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(${1 - 0.4 * travel})`;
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
