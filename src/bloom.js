import { HalfFloatType, NoToneMapping } from 'three';
import {
  BlendFunction, BloomEffect, EffectComposer, EffectPass, KernelSize, RenderPass,
  ToneMappingEffect, ToneMappingMode,
} from 'postprocessing';

export function createBloom(renderer, scene, camera) {
  const { autoClear, toneMapping } = renderer;
  const gl = renderer.getContext();
  const colorSamples = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
  const depthSamples = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, gl.SAMPLES);
  const multisampling = colorSamples.find((count) => count <= 4 && depthSamples.includes(count)) ?? 0;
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
  composer.addPass(new EffectPass(camera, bloom, aces));

  return {
    resize(width, height) {
      bloom.resolution.scale = 0.5 / renderer.getPixelRatio();
      composer.setSize(width, height, false);
    },
    render(renderCamera, elapsed) {
      scenePass.mainCamera = renderCamera;
      composer.render(elapsed);
    },
    dispose() {
      composer.dispose();
      renderer.autoClear = autoClear;
      renderer.toneMapping = toneMapping;
    },
  };
}
