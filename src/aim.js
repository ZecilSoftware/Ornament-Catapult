import { Raycaster, Sphere, Vector2, Vector3 } from 'three';
import { launchForward, launchOrigin, launchSpeed, projectileRadius, testVelocity } from './layout.js';

const maxPull = 0.85;
const minPull = 0.09;

export function bindAim({ canvas, camera, isReady, setAimPosition, launch }) {
  const bindings = new AbortController();
  const origin = new Vector3(launchOrigin.x, launchOrigin.y, launchOrigin.z);
  const grabArea = new Sphere(origin, projectileRadius * 1.4);
  const touchTarget = document.createElement('div');
  touchTarget.className = 'ornament-touch-target';
  touchTarget.hidden = true;
  touchTarget.setAttribute('aria-hidden', 'true');
  canvas.after(touchTarget);
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  const anchor = new Vector2();
  const backward = new Vector3(-launchForward.x, 0, -launchForward.z);
  const right = new Vector3(-launchForward.z, 0, launchForward.x);
  const pull = new Vector3();
  const aimPosition = new Vector3();
  let pointerId;
  let pullPerPixel;

  function pointRay(event) {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    pointer.set((event.clientX - left) / width * 2 - 1,
      1 - (event.clientY - top) / height * 2);
    raycaster.setFromCamera(pointer, camera);
  }

  function start(event) {
    if (event.button !== 0 || pointerId !== undefined || !isReady()) return;
    const touch = event.pointerType === 'touch';
    if (touch && event.currentTarget !== touchTarget) return;
    if (!touch) {
      pointRay(event);
      if (!raycaster.ray.intersectsSphere(grabArea)) return;
    }

    anchor.set(event.clientX, event.clientY);
    const fullPowerDrag = Math.min(64, Math.max(32, canvas.clientHeight * 0.12));
    pullPerPixel = maxPull / fullPowerDrag;
    pointerId = event.pointerId;
    pull.set(0, 0, 0);
    canvas.setPointerCapture(pointerId);
  }

  function move(event) {
    if (event.pointerId !== pointerId) return;
    const lateral = (event.clientX - anchor.x) * pullPerPixel * 0.45;
    const draw = Math.max(0, event.clientY - anchor.y) * pullPerPixel;
    pull.copy(backward).multiplyScalar(draw).addScaledVector(right, lateral);
    pull.clampLength(0, maxPull);
    setAimPosition(aimPosition.copy(origin).add(pull));
  }

  function clear() {
    if (pointerId === undefined) return;
    const captured = pointerId;
    pointerId = undefined;
    if (canvas.hasPointerCapture(captured)) canvas.releasePointerCapture(captured);
    setAimPosition(origin);
  }

  function release(event) {
    if (event.pointerId !== pointerId) return;
    move(event);
    const distance = pull.length();
    if (pull.dot(backward) >= minPull) {
      launch({
        x: -pull.x * launchSpeed / maxPull,
        y: testVelocity.y * distance / maxPull,
        z: -pull.z * launchSpeed / maxPull,
      }, aimPosition);
    }
    clear();
  }

  function cancel(event) {
    if (event.pointerId === pointerId) clear();
  }

  const options = { signal: bindings.signal };
  canvas.addEventListener('pointerdown', start, options);
  touchTarget.addEventListener('pointerdown', start, options);
  canvas.addEventListener('pointermove', move, options);
  canvas.addEventListener('pointerup', release, options);
  canvas.addEventListener('pointercancel', cancel, options);
  canvas.addEventListener('lostpointercapture', cancel, options);

  return {
    clear,
    resize(width, height) {
      const center = origin.clone().project(camera);
      const top = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
        .multiplyScalar(grabArea.radius).add(origin).project(camera);
      touchTarget.style.left = `${(1 + center.x) * width / 2}px`;
      touchTarget.style.top = `${(1 - center.y) * height / 2}px`;
      touchTarget.style.setProperty('--grab-size', `${(top.y - center.y) * height}px`);
    },
    setReady(ready) {
      touchTarget.hidden = !ready;
    },
    dispose() {
      clear();
      bindings.abort();
      touchTarget.remove();
    },
  };
}
