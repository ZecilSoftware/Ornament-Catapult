import { MathUtils, Vector2, Vector3 } from 'three';
import { launchOrigin, projectileRadius, testVelocity } from './layout.js';

const maxPull = 1.7;
const minPull = 0.18;
const grabRadius = projectileRadius * 1.4;

export function bindAim({ canvas, camera, getElevation, isReady, setAimPosition, launch }) {
  const bindings = new AbortController();
  const origin = new Vector3(launchOrigin.x, launchOrigin.y, launchOrigin.z);
  const grabTarget = document.createElement('div');
  grabTarget.className = 'ornament-grab-target';
  grabTarget.hidden = true;
  grabTarget.setAttribute('aria-hidden', 'true');
  const drawReadout = document.createElement('span');
  drawReadout.className = 'draw-readout';
  drawReadout.hidden = true;
  canvas.after(grabTarget, drawReadout);
  const anchor = new Vector2();
  const pull = new Vector3();
  const aimPosition = new Vector3();
  let pointerId;
  let pullPerPixel;
  let targetWidth;
  let targetHeight;

  function start(event) {
    if (event.button !== 0 || pointerId !== undefined || !isReady()) return;
    const { bottom, height } = canvas.getBoundingClientRect();
    if (height === 0) return;

    anchor.set(event.clientX, event.clientY);
    const preferredDrag = MathUtils.clamp(height * 0.14, 32, 88);
    const availableDrag = Math.max(1, Math.min(bottom, window.innerHeight) - anchor.y - 3);
    pullPerPixel = maxPull / Math.min(preferredDrag, availableDrag);
    pointerId = event.pointerId;
    canvas.setPointerCapture(pointerId);
    canvas.classList.add('is-aiming');
    drawReadout.textContent = 'Draw 0%';
    drawReadout.hidden = false;
  }

  function updatePull(event) {
    pull.set(
      (event.clientX - anchor.x) * pullPerPixel * 0.45,
      0,
      Math.max(0, event.clientY - anchor.y) * pullPerPixel,
    );
    pull.clampLength(0, maxPull);
    setAimPosition(aimPosition.copy(origin).add(pull));
    drawReadout.textContent = `Draw ${Math.round(pull.length() / maxPull * 100)}%`;
  }

  function move(event) {
    if (event.pointerId === pointerId) updatePull(event);
  }

  function clear() {
    if (pointerId === undefined) return;
    const captured = pointerId;
    pointerId = undefined;
    if (canvas.hasPointerCapture(captured)) canvas.releasePointerCapture(captured);
    canvas.classList.remove('is-aiming');
    drawReadout.hidden = true;
    setAimPosition(origin);
  }

  function release(event) {
    if (event.pointerId !== pointerId) return;
    updatePull(event);
    if (pull.z >= minPull) {
      const velocityScale = testVelocity.z / maxPull;
      const horizontalSpeed = pull.length() * -velocityScale;
      const elevation = MathUtils.degToRad(getElevation());
      const accepted = launch({
        velocity: {
          x: pull.x * velocityScale,
          y: horizontalSpeed * Math.tan(elevation),
          z: pull.z * velocityScale,
        },
        position: aimPosition,
      });
      if (accepted) return;
    }
    clear();
  }

  function cancel(event) {
    if (event.pointerId === pointerId) clear();
  }

  const options = { signal: bindings.signal };
  grabTarget.addEventListener('pointerdown', start, options);
  canvas.addEventListener('pointermove', move, options);
  canvas.addEventListener('pointerup', release, options);
  canvas.addEventListener('pointercancel', cancel, options);
  canvas.addEventListener('lostpointercapture', cancel, options);
  window.addEventListener('blur', clear, options);

  return {
    clear,
    resize(width, height) {
      if (width !== targetWidth || height !== targetHeight) clear();
      targetWidth = width;
      targetHeight = height;
      const center = origin.clone().project(camera);
      const top = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
        .multiplyScalar(grabRadius).add(origin).project(camera);
      grabTarget.style.left = `${(1 + center.x) * width / 2}px`;
      grabTarget.style.top = `${(1 - center.y) * height / 2}px`;
      grabTarget.style.setProperty('--grab-size', `${(top.y - center.y) * height}px`);
    },
    setReady(ready) {
      grabTarget.hidden = !ready;
    },
    dispose() {
      clear();
      bindings.abort();
      grabTarget.remove();
      drawReadout.remove();
    },
  };
}
