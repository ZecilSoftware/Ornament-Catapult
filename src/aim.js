import { MathUtils, Vector2, Vector3 } from 'three';
import { launchOrigin, launchSpeed, maxPull, projectileRadius, treeStar, treeZ } from './layout.js';

const minDraw = 0.54 / maxPull;
const maxSpeed = launchSpeed * 1.25;
const arcLift = 3;
const referencePoint = new Vector3().copy(treeStar.position).add(new Vector3(0, 0, treeZ));
const grabRadius = projectileRadius * 1.4;

export function bindAim({ canvas, camera, isReady, setAimPosition, setAimSight, launch }) {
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
  const direction = new Vector2();
  const towardCamera = new Vector3();
  const screenRight = new Vector3();
  const screenUp = new Vector3();
  const screenPull = new Vector3();
  const aimPosition = new Vector3();
  const viewRay = new Vector3();
  const viewForward = new Vector3();
  const velocity = new Vector3();
  const projectedOrigin = new Vector3();
  const projectedReference = new Vector3();
  let pointerId;
  let fullDrag;
  let pullBounds;
  let targetWidth;
  let targetHeight;

  function availableDrag() {
    const horizontalRoom = direction.x < 0 ? anchor.x - pullBounds.left : pullBounds.right - anchor.x;
    const verticalRoom = direction.y < 0 ? anchor.y - pullBounds.top : pullBounds.bottom - anchor.y;
    return Math.min(
      Math.max(1, horizontalRoom - 3) / Math.max(Math.abs(direction.x), 0.001),
      Math.max(1, verticalRoom - 3) / Math.max(Math.abs(direction.y), 0.001),
    );
  }

  function start(event) {
    if (event.button !== 0 || pointerId !== undefined || !isReady()) return;
    const { left, right, top, bottom, width, height } = canvas.getBoundingClientRect();
    if (height === 0) return;

    anchor.set(event.clientX, event.clientY);
    pullBounds = {
      left: Math.max(left, 0),
      right: Math.min(right, window.innerWidth),
      top: Math.max(top, 0),
      bottom: Math.min(bottom, window.innerHeight),
    };
    const preferredDrag = MathUtils.clamp(height * 0.42, 96, 264);
    // Preserve the longer gesture wherever it fits along the tree-to-launcher line.
    projectedOrigin.copy(origin).project(camera);
    projectedReference.copy(referencePoint).project(camera);
    direction.set(
      (projectedOrigin.x - projectedReference.x) * width,
      (projectedReference.y - projectedOrigin.y) * height,
    ).normalize();
    fullDrag = Math.min(preferredDrag, availableDrag());
    towardCamera.subVectors(camera.position, origin).normalize();
    screenRight.setFromMatrixColumn(camera.matrixWorld, 0);
    screenUp.setFromMatrixColumn(camera.matrixWorld, 1);
    camera.getWorldDirection(viewForward);
    pointerId = event.pointerId;
    canvas.setPointerCapture(pointerId);
    canvas.classList.add('is-aiming');
    drawReadout.textContent = 'Draw 0%';
    drawReadout.hidden = false;
  }

  function updatePull(event) {
    direction.set(event.clientX - anchor.x, event.clientY - anchor.y);
    const distance = direction.length();
    direction.normalize();
    // A steeper pull can hit an edge before the reference diagonal does.
    const draw = Math.min(distance / Math.min(fullDrag, availableDrag()), 1);

    // Moving along the camera ray adds depth without shifting the projected origin.
    screenPull.copy(screenRight).multiplyScalar(direction.x).addScaledVector(screenUp, -direction.y);
    aimPosition.copy(towardCamera)
      .addScaledVector(screenPull, 0.75)
      .setLength(draw * maxPull)
      .add(origin);
    setAimPosition(aimPosition);
    drawReadout.textContent = `Draw ${Math.round(draw * 100)}%`;
    if (draw < minDraw) return false;

    viewRay.subVectors(aimPosition, camera.position).normalize();
    velocity.subVectors(referencePoint, aimPosition);
    // Strong shots spend less time in flight and need less lift to reach the tree.
    velocity.y += arcLift * (1 - MathUtils.smoothstep(draw, 0.25, 0.5));
    const depth = velocity.dot(viewForward) / viewRay.dot(viewForward);
    const spread = velocity.addScaledVector(viewRay, -depth).length();

    // Motion along the view ray changes depth without moving the projectile on screen.
    // The remaining component controls its screen direction and reverses the pull.
    velocity.copy(viewRay)
      .multiplyScalar(depth)
      .addScaledVector(screenPull, -spread)
      .setLength(draw * maxSpeed);
    return true;
  }

  function move(event) {
    if (event.pointerId !== pointerId) return;
    if (updatePull(event)) setAimSight(aimPosition, velocity);
    else setAimSight();
  }

  function clear() {
    if (pointerId === undefined) return;
    const captured = pointerId;
    pointerId = undefined;
    if (canvas.hasPointerCapture(captured)) canvas.releasePointerCapture(captured);
    canvas.classList.remove('is-aiming');
    drawReadout.hidden = true;
    setAimSight();
    setAimPosition(origin);
  }

  function release(event) {
    if (event.pointerId !== pointerId) return;
    if (updatePull(event) && launch({ velocity, position: aimPosition })) return;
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
