import { HalfFloatType, NoToneMapping } from 'three';
import {
  BlendFunction, BloomEffect, EffectComposer, EffectPass, KernelSize, NormalPass, RenderPass,
  SSAOEffect, ToneMappingEffect, ToneMappingMode,
} from 'postprocessing';

const overlayLayer = 1;
const maxOcclusionSize = 256;

export function createBloom(renderer, scene, camera, ambientOcclusion) {
  const { autoClear, toneMapping } = renderer;
  const gl = renderer.getContext();
  const colorSamples = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
  // The composer attaches a float depth texture when SSAO reads scene depth.
  const depthFormat = ambientOcclusion ? gl.DEPTH_COMPONENT32F : gl.DEPTH_COMPONENT24;
  const depthSamples = gl.getInternalformatParameter(gl.RENDERBUFFER, depthFormat, gl.SAMPLES);
  const multisampling = colorSamples?.find((count) => count <= 4 && depthSamples?.includes(count)) ?? 0;
  const composer = new EffectComposer(renderer, { frameBufferType: HalfFloatType, multisampling });
  renderer.toneMapping = NoToneMapping;

  const scenePass = new RenderPass(scene, camera);
  const bloom = new BloomEffect({
    blendFunction: BlendFunction.ADD,
    luminanceThreshold: 1.9,
    luminanceSmoothing: 0.4,
    mipmapBlur: false,
    kernelSize: KernelSize.SMALL,
    intensity: 0.3,
  });
  const aces = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
  composer.addPass(scenePass);

  let normals;
  let normalCamera;
  let occlusion;
  if (ambientOcclusion) {
    // Painted shadows, aim marks, glows and particles have no opaque surface normal.
    scene.traverse((object) => {
      if (object.isPoints || object.isSprite || object.material?.transparent) object.layers.set(overlayLayer);
    });
    camera.layers.enable(overlayLayer);
    normalCamera = camera.clone();
    normals = new NormalPass(scene, normalCamera);
    occlusion = new SSAOEffect(camera, normals.texture, {
      samples: 7,
      rings: 3,
      radius: 0.034,
      intensity: 3,
      luminanceInfluence: 0.82,
      worldDistanceThreshold: 48,
      worldDistanceFalloff: 12,
      worldProximityThreshold: 0.36,
      worldProximityFalloff: 0.55,
      depthAwareUpsampling: false,
    });
    occlusion.blendMode.opacity.value = 0.28;
    composer.addPass(normals);
  }
  const effects = occlusion ? [occlusion, bloom, aces] : [bloom, aces];
  composer.addPass(new EffectPass(camera, ...effects));

  return {
    resize(width, height) {
      const dpr = renderer.getPixelRatio();
      bloom.resolution.scale = 0.5 / dpr;
      if (occlusion) {
        const scale = Math.min(0.5, maxOcclusionSize / (Math.max(width, height) * dpr));
        normals.resolution.scale = scale;
        occlusion.resolution.scale = scale;
      }
      composer.setSize(width, height, false);
    },
    render(renderCamera, elapsed) {
      scenePass.mainCamera = renderCamera;
      if (occlusion) {
        normalCamera.copy(renderCamera, false);
        normalCamera.layers.disable(overlayLayer);
        occlusion.mainCamera = renderCamera;
      }
      composer.render(elapsed);
    },
    dispose() {
      composer.dispose();
      renderer.autoClear = autoClear;
      renderer.toneMapping = toneMapping;
    },
  };
}
