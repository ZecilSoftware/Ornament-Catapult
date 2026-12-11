import { AdditiveBlending, HalfFloatType, NormalBlending, ShaderMaterial, Vector2, WebGLRenderTarget } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const vertexShader = `
  varying vec2 sampleUv;

  void main() {
    sampleUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

function blurMaterial(extractHighlights) {
  return new ShaderMaterial({
    name: extractHighlights ? 'Bloom highlight extraction' : 'Bloom composite',
    uniforms: { image: { value: null }, stepUv: { value: new Vector2() } },
    defines: extractHighlights ? { EXTRACT_HIGHLIGHTS: 1 } : {},
    vertexShader,
    fragmentShader: `
      uniform sampler2D image;
      uniform vec2 stepUv;
      varying vec2 sampleUv;

      vec3 sampleColor(vec2 offset) {
        vec3 color = texture2D(image, sampleUv + offset).rgb;
        #ifdef EXTRACT_HIGHLIGHTS
          float luminance = dot(color, vec3(0.2126, 0.7152, 0.0722));
          color *= smoothstep(1.45, 2.15, luminance);
        #endif
        return color;
      }

      void main() {
        vec3 blur = sampleColor(vec2(0.0)) * 0.227;
        blur += (sampleColor(stepUv) + sampleColor(-stepUv)) * 0.1946;
        blur += (sampleColor(2.0 * stepUv) + sampleColor(-2.0 * stepUv)) * 0.1216;
        blur += (sampleColor(3.0 * stepUv) + sampleColor(-3.0 * stepUv)) * 0.054;
        blur += (sampleColor(4.0 * stepUv) + sampleColor(-4.0 * stepUv)) * 0.0163;

        #ifndef EXTRACT_HIGHLIGHTS
          blur = min(blur * 0.20, vec3(0.14));
        #endif
        gl_FragColor = vec4(blur, 1.0);
      }
    `,
    blending: extractHighlights ? NormalBlending : AdditiveBlending,
    transparent: !extractHighlights,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
}

export function createBloom(renderer, scene, setBloomSources) {
  const highlights = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
  const horizontal = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  const extract = blurMaterial(true);
  const composite = blurMaterial(false);
  extract.uniforms.image.value = highlights.texture;
  composite.uniforms.image.value = horizontal.texture;
  const quad = new FullScreenQuad(extract);

  return {
    resize(width, height) {
      const w = Math.max(1, Math.round(width * 0.5));
      const h = Math.max(1, Math.round(height * 0.5));
      highlights.setSize(w, h);
      horizontal.setSize(w, h);
      extract.uniforms.stepUv.value.set(1 / w, 0);
      composite.uniforms.stepUv.value.set(0, 1 / h);
    },
    render(camera) {
      // Extract HDR highlights at half resolution with scene depth for occlusion.
      setBloomSources(true);
      renderer.setRenderTarget(highlights);
      renderer.render(scene, camera);
      setBloomSources(false);

      renderer.setRenderTarget(horizontal);
      quad.material = extract;
      quad.render(renderer);

      // Render the same crisp base image in both modes, then add the soft halos.
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      quad.material = composite;
      quad.render(renderer);
      renderer.autoClear = autoClear;
    },
    dispose() {
      highlights.dispose();
      horizontal.dispose();
      extract.dispose();
      composite.dispose();
      quad.dispose();
    },
  };
}
