import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, MathUtils, Points, PointsMaterial,
  Sprite, SpriteMaterial,
} from 'three';
import { addParticleSoftening } from './particle-softening.js';

const burstCount = 12;
const maxSparks = 64;
const travelScale = 2;
const horizontalSpreadScale = 1.4;
const strongHitSpeed = 10;
const shakeDuration = 0.23;
const celebrationSparkSize = 1.82;
const impactBloomIntensity = 2.15;
const superBaubleBloomIntensity = 1.7;
const comboWindow = 2;
const comboCap = 8;
const maxComboBoost = 0.24;
const giftPulseDuration = 0.22;
const goldenAngle = Math.PI * (3 - Math.sqrt(5));
// Green, red, blue, gold, and silver. Each burst starts with the full palette.
const sparkColors = [0x24d26b, 0xff365a, 0x3995ff, 0xffc83c, 0xcad7ea].map((color) => new Color(color));
const celebrationColors = [0xffbb49, 0xffdf87, 0xfff3d6].map((color) => new Color(color));
const sparkSizes = [1, 0.25, 0.9, 0.6, 0.95, 0.75, 0.45, 0.85];

export function createImpactEffects(scene, camera, texture) {
  const renderCamera = camera.clone();
  const bursts = Array.from({ length: burstCount + 3 }, (_, burstIndex) => {
    const isCelebration = burstIndex === burstCount;
    const isSuperBauble = burstIndex > burstCount;
    const palette = isCelebration || isSuperBauble ? celebrationColors : sparkColors;
    const positions = new BufferAttribute(new Float32Array(maxSparks * 3), 3).setUsage(DynamicDrawUsage);
    const colors = new BufferAttribute(new Float32Array(maxSparks * 3), 3);
    const sizeScales = new Float32Array(maxSparks);
    for (let index = 0; index < maxSparks; index += 1) {
      const colorIndex = (index + Math.floor(index / palette.length) + burstIndex) % palette.length;
      const { r, g, b } = palette[colorIndex];
      colors.setXYZ(index, r, g, b);
      sizeScales[index] = sparkSizes[(index + burstIndex) % sparkSizes.length];
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', positions);
    geometry.setAttribute('color', colors);
    geometry.setAttribute('sparkSizeScale', new BufferAttribute(sizeScales, 1));
    const material = new PointsMaterial({
      map: texture, vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, fog: false,
    });
    const softening = addParticleSoftening(material, 'sparkSizeScale', 26, 52);
    const points = new Points(geometry, material);
    points.name = isCelebration ? 'celebration-sparks' : (isSuperBauble ? 'super-bauble-sparks' : 'impact-sparks');
    points.visible = false;
    points.frustumCulled = false;
    scene.add(points);
    return {
      points, softening, positions, velocities: new Float32Array(maxSparks * 3),
      age: 0, duration: 0, landing: false, comboBoost: 0, isSuperBauble,
    };
  });
  const pulseMaterial = new SpriteMaterial({
    map: texture, color: 0xffbc69, blending: AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
  });
  pulseMaterial.color.multiplyScalar(4.3);
  const giftPulse = new Sprite(pulseMaterial);
  giftPulse.name = 'gift-opening-pulse';
  giftPulse.visible = false;
  scene.add(giftPulse);
  let nextBurst = 0;
  let shakeTime = 0;
  let shakeStrength = 0;
  let bloomEnabled = false;
  let particleSoftening = 0;
  let comboAwards = 0;
  let comboTime = 0;
  let pulseAge = 0;

  const celebration = bursts[burstCount];
  const superBaubleBursts = bursts.slice(burstCount + 1);
  let nextSuperBaubleBurst = 0;

  function clearAccents() {
    celebration.points.visible = false;
    for (const { points } of superBaubleBursts) points.visible = false;
    giftPulse.visible = false;
    comboAwards = 0;
    comboTime = 0;
    for (const burst of bursts) {
      if (!burst.comboBoost) continue;
      burst.comboBoost = 0;
      burst.points.material.color.setScalar(bloomEnabled ? impactBloomIntensity : 1);
    }
  }

  function startBurst(burst, point, strength, { landing = false, accent = false } = {}) {
    const count = accent ? 36 : Math.round(MathUtils.lerp(20, maxSparks, strength));
    const { points, positions, velocities } = burst;
    burst.age = 0;
    burst.duration = accent ? 0.42 : MathUtils.lerp(0.24, 0.52, strength);
    burst.landing = landing;
    burst.softening.value = landing ? 0 : particleSoftening;
    points.position.copy(point);
    points.geometry.setDrawRange(0, count);
    points.material.size = accent ? celebrationSparkSize : MathUtils.lerp(landing ? 1.44 : 1.02, 1.72, strength);
    // A falling bauble can land behind the canopy or a present in portrait framing.
    points.material.depthTest = !landing;
    points.renderOrder = landing ? 1 : 0;
    points.material.opacity = 1;
    points.visible = true;

    const initialTravel = 0.06 * travelScale;
    const spreadScale = burst.isSuperBauble ? 0.5 : 1;
    for (let index = 0; index < count; index += 1) {
      const offset = index * 3;
      const angle = index * goldenAngle + nextBurst * 0.7;
      const spread = (0.85 + (index % 7) * 0.28) * (0.65 + strength) * horizontalSpreadScale * spreadScale;
      velocities[offset] = Math.cos(angle) * spread;
      velocities[offset + 1] = (0.45 + (index % 5) * 0.52) * (0.65 + strength) * spreadScale + (accent ? 2.4 : 0);
      velocities[offset + 2] = Math.sin(angle) * spread;
      positions.setXYZ(index, velocities[offset] * initialTravel, velocities[offset + 1] * initialTravel,
        velocities[offset + 2] * initialTravel);
    }
    positions.needsUpdate = true;
  }

  return {
    emit({ point, speed, target }, reducedMotion, comboImpact = false) {
      const strength = MathUtils.clamp(speed / 17, 0, 1);
      const burst = bursts[nextBurst];
      nextBurst = (nextBurst + 1) % burstCount;
      startBurst(burst, point, strength, { landing: target === 'ground' });
      burst.comboBoost = bloomEnabled && !reducedMotion && comboImpact ? maxComboBoost * comboAwards / comboCap : 0;
      burst.points.material.color.setScalar(bloomEnabled ? impactBloomIntensity : 1);

      if (speed >= strongHitSpeed && !reducedMotion) {
        shakeTime = shakeDuration;
        shakeStrength = strength;
      }
    },
    celebrate(point) {
      startBurst(celebration, point, 1, { accent: true });
    },
    flourishSuperBauble(point, reducedMotion, strength = 0.7) {
      if (reducedMotion) return;
      const burst = superBaubleBursts[nextSuperBaubleBurst];
      nextSuperBaubleBurst = (nextSuperBaubleBurst + 1) % superBaubleBursts.length;
      startBurst(burst, point, strength);
      burst.points.material.color.setScalar(bloomEnabled ? superBaubleBloomIntensity : 1);
    },
    addComboAwards(count) {
      if (count === 0) return;
      comboAwards = Math.min(comboCap, comboAwards + count);
      comboTime = comboWindow;
    },
    pulseGift(point, reducedMotion) {
      if (!bloomEnabled || reducedMotion) return;
      pulseAge = 0;
      giftPulse.position.copy(point);
      giftPulse.position.y += 0.08;
      giftPulse.scale.setScalar(0.48);
      pulseMaterial.opacity = 0.9;
      giftPulse.visible = true;
    },
    setBloomSources(enabled) {
      bloomEnabled = enabled;
      if (!enabled) clearAccents();
      for (const burst of bursts) {
        let intensity = impactBloomIntensity;
        if (burst === celebration) intensity = 2.75;
        else if (burst.isSuperBauble) intensity = superBaubleBloomIntensity;
        burst.points.material.color.setScalar(enabled ? intensity : 1);
      }
    },
    setParticleSoftening(enabled) {
      const strength = enabled ? 0.24 : 0;
      if (strength === particleSoftening) return;
      particleSoftening = strength;
      for (const burst of bursts) burst.softening.value = burst.landing ? 0 : strength;
    },
    update(elapsed, reducedMotion) {
      shakeTime = reducedMotion ? 0 : Math.max(0, shakeTime - elapsed);
      if (reducedMotion) clearAccents();
      comboTime = Math.max(0, comboTime - elapsed);
      if (comboTime === 0) comboAwards = 0;
      if (giftPulse.visible) {
        pulseAge += elapsed;
        const progress = Math.min(1, pulseAge / giftPulseDuration);
        giftPulse.visible = progress < 1;
        giftPulse.scale.setScalar(MathUtils.lerp(0.48, 0.9, progress));
        pulseMaterial.opacity = 0.9 * (1 - progress) ** 2;
      }
      for (const burst of bursts) {
        const { points, positions, velocities, duration, landing } = burst;
        if (!points.visible) continue;
        burst.age += elapsed;
        if (burst.age >= duration) {
          points.visible = false;
          continue;
        }
        const travel = (burst.age + 0.06) * travelScale;
        const drop = 3 * burst.age ** 2 * travelScale;
        for (let index = 0; index < points.geometry.drawRange.count; index += 1) {
          const offset = index * 3;
          const height = velocities[offset + 1] * travel - drop;
          positions.setXYZ(index, velocities[offset] * travel, landing ? Math.max(0, height) : height,
            velocities[offset + 2] * travel);
        }
        positions.needsUpdate = true;
        const progress = burst.age / duration;
        if (burst === celebration) {
          points.material.size = celebrationSparkSize * (1 + 0.4 * Math.sin(Math.PI * progress));
        }
        if (burst.comboBoost) {
          points.material.color.setScalar(impactBloomIntensity * (1 + burst.comboBoost * Math.sin(Math.PI * progress)));
        }
        points.material.opacity = 1 - progress ** 1.8;
      }
    },
    getCamera() {
      if (shakeTime === 0) return camera;

      renderCamera.copy(camera);
      const phase = (shakeDuration - shakeTime) * 64;
      const amplitude = 0.014 * shakeStrength * (shakeTime / shakeDuration) ** 2;
      // Shift the rendered image in clip space to bound movement in any viewport.
      const projection = renderCamera.projectionMatrix;
      projection.elements[8] += Math.cos(phase) * amplitude;
      projection.elements[9] += Math.sin(phase * 1.3) * amplitude * 0.6;
      renderCamera.projectionMatrixInverse.copy(projection).invert();
      return renderCamera;
    },
    clear() {
      clearAccents();
      nextBurst = 0;
      nextSuperBaubleBurst = 0;
      shakeTime = 0;
      for (const { points } of bursts) points.visible = false;
    },
  };
}
