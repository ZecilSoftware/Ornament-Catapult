export function addParticleSoftening(material, sizeAttribute, near, far) {
  const strength = { value: 0 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.particleSoftening = strength;
    shader.vertexShader = `
      attribute float ${sizeAttribute};
      uniform float particleSoftening;
      varying float vParticleSoftening;
      ${shader.vertexShader.replace('gl_PointSize = size;', `
        vParticleSoftening = particleSoftening * (1.0 - smoothstep(${near.toFixed(1)}, ${far.toFixed(1)}, -mvPosition.z));
        gl_PointSize = size * ${sizeAttribute};
        gl_PointSize *= 1.0 - 0.24 * vParticleSoftening;
      `)}
    `;
    shader.fragmentShader = `
      varying float vParticleSoftening;
      ${shader.fragmentShader.replace('#include <map_particle_fragment>', `
        #include <map_particle_fragment>
        diffuseColor.a *= 1.0 - vParticleSoftening;
      `)}
    `;
  };
  material.customProgramCacheKey = () => `${sizeAttribute}-${near}-${far}`;
  return strength;
}
