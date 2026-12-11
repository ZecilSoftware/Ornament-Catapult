import {
  BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, MathUtils, Points, PointsMaterial,
} from 'three';

const burstCount = 12;
const maxSparks = 64;
const travelScale = 2;
const horizontalSpreadScale = 1.4;
const strongHitSpeed = 10;
const shakeDuration = 0.23;
const celebrationSparkSize = 1.82;
const goldenAngle = Math.PI * (3 - Math.sqrt(5));
// Green, red, blue, gold, and silver. Each burst starts with the full palette.
const sparkColors = [0x24d26b, 0xff365a, 0x3995ff, 0xffc83c, 0xcad7ea].map((color) => new Color(color));
const celebrationColors = [0xffbb49, 0xffdf87, 0xfff3d6].map((color) => new Color(color));
const sparkSizes = [1, 0.25, 0.9, 0.6, 0.95, 0.75, 0.45, 0.85];

export function createImpactEffects(scene, camera, texture) {
  const renderCamera = camera.clone();
  const bursts = Array.from({ length: burstCount + 1 }, (_, burstIndex) => {
    const isCelebration = burstIndex === burstCount;
    const palette = isCelebration ? celebrationColors : sparkColors;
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
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = `attribute float sparkSizeScale;\n${shader.vertexShader.replace(
        'gl_PointSize = size;',
        'gl_PointSize = size * sparkSizeScale;',
      )}`;
    };
    const points = new Points(geometry, material);
    points.name = isCelebration ? 'celebration-sparks' : 'impact-sparks';
    points.visible = false;
    points.frustumCulled = false;
    scene.add(points);
    return { points, positions, velocities: new Float32Array(maxSparks * 3), age: 0, duration: 0, landing: false };
  });
  let nextBurst = 0;
  let shakeTime = 0;
  let shakeStrength = 0;

  const celebration = bursts[burstCount];

  function startBurst(burst, point, strength, { landing = false, accent = false } = {}) {
    const count = accent ? 36 : Math.round(MathUtils.lerp(20, maxSparks, strength));
    const { points, positions, velocities } = burst;
    burst.age = 0;
    burst.duration = accent ? 0.42 : MathUtils.lerp(0.24, 0.52, strength);
    burst.landing = landing;
    points.position.copy(point);
    points.geometry.setDrawRange(0, count);
    points.material.size = accent ? celebrationSparkSize : MathUtils.lerp(landing ? 1.44 : 1.02, 1.72, strength);
    // A falling bauble can land behind the canopy or a present in portrait framing.
    points.material.depthTest = !landing;
    points.renderOrder = landing ? 1 : 0;
    points.material.opacity = 1;
    points.visible = true;

    const initialTravel = 0.06 * travelScale;
    for (let index = 0; index < count; index += 1) {
      const offset = index * 3;
      const angle = index * goldenAngle + nextBurst * 0.7;
      const spread = (0.85 + (index % 7) * 0.28) * (0.65 + strength) * horizontalSpreadScale;
      velocities[offset] = Math.cos(angle) * spread;
      velocities[offset + 1] = (0.45 + (index % 5) * 0.52) * (0.65 + strength) + (accent ? 2.4 : 0);
      velocities[offset + 2] = Math.sin(angle) * spread;
      positions.setXYZ(index, velocities[offset] * initialTravel, velocities[offset + 1] * initialTravel,
        velocities[offset + 2] * initialTravel);
    }
    positions.needsUpdate = true;
  }

  return {
    emit({ point, speed, target }, reducedMotion) {
      const strength = MathUtils.clamp(speed / 17, 0, 1);
      const burst = bursts[nextBurst];
      nextBurst = (nextBurst + 1) % burstCount;
      startBurst(burst, point, strength, { landing: target === 'ground' });

      if (speed >= strongHitSpeed && !reducedMotion) {
        shakeTime = shakeDuration;
        shakeStrength = strength;
      }
    },
    celebrate(point) {
      startBurst(celebration, point, 1, { accent: true });
    },
    setBloomSources(enabled) {
      for (const burst of bursts) {
        const intensity = burst === celebration ? 2.75 : 2.15;
        burst.points.material.color.setScalar(enabled ? intensity : 1);
      }
    },
    clearCelebration() {
      celebration.points.visible = false;
    },
    update(elapsed, reducedMotion) {
      shakeTime = reducedMotion ? 0 : Math.max(0, shakeTime - elapsed);
      if (reducedMotion) celebration.points.visible = false;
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
      nextBurst = 0;
      shakeTime = 0;
      for (const { points } of bursts) points.visible = false;
    },
  };
}
