import { Plane, Raycaster, Vector2, Vector3 } from 'three';
import { launchOrigin, projectileRadius, testVelocity } from './layout.js';

const maxPull = 0.85;
const minPull = 0.09;
const grabRadius = projectileRadius * 1.4;

export function bindAim({ canvas, camera, isReady, setAimPosition, launch }) {
  const bindings = new AbortController();
  const origin = new Vector3(launchOrigin.x, launchOrigin.y, launchOrigin.z);
  const grabTarget = document.createElement('div');
  grabTarget.className = 'ornament-grab-target';
  grabTarget.hidden = true;
  grabTarget.setAttribute('aria-hidden', 'true');
  canvas.after(grabTarget);
  const pullPlane = new Plane(new Vector3(0, 1, 0), -origin.y);
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  const anchor = new Vector3();
  const intersection = new Vector3();
  const pull = new Vector3();
  const aimPosition = new Vector3();
  let pointerId;
  let targetWidth;
  let targetHeight;

  function projectPointer(event, position) {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    if (width === 0 || height === 0) return false;
    pointer.set((event.clientX - left) / width * 2 - 1,
      1 - (event.clientY - top) / height * 2);
    raycaster.setFromCamera(pointer, camera);
    return raycaster.ray.intersectPlane(pullPlane, position) !== null;
  }

  function start(event) {
    if (event.button !== 0 || pointerId !== undefined || !isReady()) return;
    if (!projectPointer(event, anchor)) return;

    pointerId = event.pointerId;
    canvas.setPointerCapture(pointerId);
    canvas.classList.add('is-aiming');
  }

  function updatePull(event) {
    if (!projectPointer(event, intersection)) return false;

    pull.subVectors(intersection, anchor);
    pull.y = 0;
    pull.z = Math.max(0, pull.z);
    pull.clampLength(0, maxPull);
    setAimPosition(aimPosition.copy(origin).add(pull));
    return true;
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
    setAimPosition(origin);
  }

  function release(event) {
    if (event.pointerId !== pointerId) return;
    if (updatePull(event) && pull.lengthSq() >= minPull ** 2) {
      const power = pull.length() / maxPull;
      const accepted = launch({
        velocity: {
          x: pull.x * testVelocity.z / maxPull,
          y: testVelocity.y * power,
          z: pull.z * testVelocity.z / maxPull,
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
    },
  };
}
