import { MathUtils, Vector2, Vector3 } from 'three';
import { launchForward, launchOrigin, launchSpeed, maxPull, projectileRadius } from './layout.js';

const minimumHold = 120;
const fullChargeTime = 1000;
const chargeCycleTime = fullChargeTime * 2;
const maxSpeed = launchSpeed * 1.25;
const grabRadius = projectileRadius * 1.4;
const maxPitch = MathUtils.degToRad(80);

export function bindAim({ canvas, camera, isReady, setAimPosition, setAimSight, launch, onAimStart, keyboardTarget, pointerTicksPerSecond }) {
  const bindings = new AbortController();
  const origin = new Vector3(launchOrigin.x, launchOrigin.y, launchOrigin.z);
  const forward = new Vector3(launchForward.x, 0, launchForward.z);
  const right = new Vector3(-forward.z, 0, forward.x);
  const grabTarget = document.createElement('div');
  grabTarget.className = 'ornament-grab-target';
  grabTarget.title = 'Hold to charge · Drag to aim';
  grabTarget.hidden = true;
  grabTarget.setAttribute('aria-hidden', 'true');

  const drawReadout = document.createElement('div');
  drawReadout.className = 'draw-readout';
  drawReadout.hidden = true;
  const drawText = document.createElement('span');
  const drawMeter = document.createElement('meter');
  drawMeter.max = 100;
  drawMeter.setAttribute('aria-label', 'Draw');
  drawText.setAttribute('aria-hidden', 'true');
  const cancelHint = document.createElement('small');
  drawReadout.append(drawText, drawMeter, cancelHint);
  canvas.after(grabTarget, drawReadout);

  const anchor = new Vector2();
  const heading = new Vector3();
  const position = new Vector3();
  const velocity = new Vector3();
  let pointerId;
  let pointerType;
  let startedAt;
  let heldTicks = 0;
  let releasePending = false;
  let yaw;
  let pitch;
  let aimSensitivity;
  let targetWidth;
  let targetHeight;
  let keyboardDraw;

  function start(event) {
    if (event.button !== 0 || !event.isPrimary || pointerId !== undefined || !isReady()) return;
    clear();
    anchor.set(event.clientX, event.clientY);
    pointerId = event.pointerId;
    pointerType = event.pointerType;
    if (!pointerTicksPerSecond) startedAt = performance.now();
    yaw = 0;
    pitch = 0;
    canvas.setPointerCapture(pointerId);
    canvas.classList.add('is-aiming');
    drawText.textContent = 'Draw 0%';
    drawMeter.value = 0;
    cancelHint.textContent = pointerType === 'touch' ? 'Two fingers cancel' : 'Esc to cancel';
    drawReadout.hidden = false;
    onAimStart?.();
  }

  function steer(event) {
    yaw = (event.clientX - anchor.x) * aimSensitivity;
    pitch = MathUtils.clamp((anchor.y - event.clientY) * aimSensitivity, -maxPitch, maxPitch);
  }

  function sample(elapsed) {
    const phase = (elapsed % chargeCycleTime) / fullChargeTime;
    const draw = Math.min(phase, 2 - phase);
    setTrajectory(draw);
    return draw;
  }

  function setTrajectory(draw) {
    heading.copy(forward).multiplyScalar(Math.cos(yaw))
      .addScaledVector(right, Math.sin(yaw)).multiplyScalar(Math.cos(pitch));
    heading.y = Math.sin(pitch);
    position.copy(origin).addScaledVector(forward, -draw * maxPull);
    velocity.copy(heading).multiplyScalar(draw * maxSpeed);
  }

  function pointerElapsed() {
    return pointerTicksPerSecond ? heldTicks * 1000 / pointerTicksPerSecond : performance.now() - startedAt;
  }

  function update() {
    if (pointerId === undefined) return;
    const elapsed = pointerElapsed();
    const draw = sample(elapsed);
    showDraw(draw);
    setAimSight(origin, heading, elapsed >= minimumHold && draw > 0 ? position : undefined, velocity);
  }

  function showDraw(draw) {
    drawMeter.value = draw * 100;
    const label = `Draw ${Math.round(drawMeter.value)}%`;
    if (drawText.textContent !== label) drawText.textContent = label;
    setAimPosition(position);
  }

  function move(event) {
    if (event.pointerId === pointerId && !releasePending) steer(event);
  }

  function clear() {
    if (pointerId === undefined && keyboardDraw === undefined) return;
    const captured = pointerId;
    pointerId = undefined;
    heldTicks = 0;
    releasePending = false;
    keyboardDraw = undefined;
    if (captured !== undefined && canvas.hasPointerCapture(captured)) canvas.releasePointerCapture(captured);
    canvas.classList.remove('is-aiming');
    drawReadout.hidden = true;
    setAimSight();
    setAimPosition(origin);
  }

  function release(event) {
    if (event.pointerId !== pointerId || releasePending) return;
    steer(event);
    if (pointerTicksPerSecond) {
      releasePending = true;
    } else fireAtCharge(pointerElapsed());
  }

  function fireAtCharge(elapsed) {
    if (elapsed >= minimumHold && sample(elapsed) > 0 && launch({ velocity, position })) return;
    clear();
  }

  function advancePointerTick() {
    if (pointerId === undefined) return;
    if (releasePending) fireAtCharge(pointerElapsed());
    else heldTicks += 1;
  }

  function cancel(event) {
    if (event.pointerId === pointerId) clear();
  }

  function aimWithKeyboard(event) {
    if (event.target !== keyboardTarget || pointerId !== undefined || !isReady()) return;
    const key = event.key;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-', 'Enter'].includes(key)) return;
    event.preventDefault();
    onAimStart?.();
    if (keyboardDraw === undefined) {
      yaw = 0;
      pitch = 0;
      keyboardDraw = 100;
    }
    const angleStep = MathUtils.degToRad(1);
    if (key === 'ArrowLeft') yaw = Math.max(-Math.PI, yaw - angleStep);
    if (key === 'ArrowRight') yaw = Math.min(Math.PI, yaw + angleStep);
    if (key === 'ArrowUp') pitch = Math.min(maxPitch, pitch + angleStep);
    if (key === 'ArrowDown') pitch = Math.max(-maxPitch, pitch - angleStep);
    if (key === '+' || key === '=') keyboardDraw = Math.min(100, keyboardDraw + 5);
    if (key === '-') keyboardDraw = Math.max(5, keyboardDraw - 5);
    const draw = keyboardDraw / 100;
    setTrajectory(draw);
    if (key === 'Enter' && !event.repeat && launch({ velocity, position })) return;
    cancelHint.textContent = 'Arrows aim · +/− draw · Enter fires';
    drawReadout.hidden = false;
    showDraw(draw);
    setAimSight(origin, heading, position, velocity);
  }

  const options = { signal: bindings.signal };
  keyboardTarget?.addEventListener('keydown', aimWithKeyboard, options);
  keyboardTarget?.addEventListener('blur', () => {
    if (keyboardDraw !== undefined) clear();
  }, options);
  grabTarget.addEventListener('pointerdown', start, options);
  canvas.addEventListener('pointermove', move, options);
  canvas.addEventListener('pointerup', release, options);
  canvas.addEventListener('pointercancel', cancel, options);
  canvas.addEventListener('lostpointercapture', (event) => {
    // Pointerup implicitly releases capture before the queued shot reaches its tick.
    if (!releasePending) cancel(event);
  }, options);
  window.addEventListener('blur', clear, options);
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && (pointerId !== undefined || keyboardDraw !== undefined)) {
      event.preventDefault();
      clear();
    }
  }, options);
  window.addEventListener('pointerdown', (event) => {
    if (pointerId !== undefined && pointerType === 'touch' &&
        event.pointerType === 'touch' && event.pointerId !== pointerId) {
      event.preventDefault();
      clear();
    }
  }, { ...options, capture: true });
  canvas.parentElement.addEventListener('contextmenu', (event) => {
    if (pointerId !== undefined && pointerType === 'touch') event.preventDefault();
  }, options);

  return {
    drawReadout,
    update,
    advancePointerTick,
    clear,
    resize(width, height) {
      if (width !== targetWidth || height !== targetHeight) clear();
      targetWidth = width;
      targetHeight = height;
      aimSensitivity = Math.PI / (1.5 * Math.max(200, Math.min(width, height)));
      const center = origin.clone().project(camera);
      const top = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
        .multiplyScalar(grabRadius).add(origin).project(camera);
      const grabCenterX = (1 + center.x) * width / 2;
      const grabSize = Math.max(32, (top.y - center.y) * height);
      grabTarget.style.left = `${grabCenterX}px`;
      grabTarget.style.top = `${(1 - center.y) * height / 2}px`;
      grabTarget.style.width = `${grabSize}px`;
      return grabCenterX - grabSize / 2;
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
