# Ornament Catapult architecture

## Repository baseline

The starting checkout contained only `LICENSE`. ZEC-336 establishes the browser entry point and the integration contracts below.

## Tooling and deployment

Vite serves native JavaScript modules. Three.js owns rendering and cannon-es owns simulation. Use Node 22.12+ and npm. Run `npm ci`, then `npm run dev` and open the URL Vite prints. `npm run build` writes `dist/`, and `npm run preview` serves that build locally. Deploy `dist/` to a static host over HTTP(S), including a project subpath. The app assumes WebGL 2 and has no backend, asset downloads, or client-side routes.

## Runtime and coordinates

`src/main.js` binds the page controls to `createRuntime({ viewport, onRoundState })`. The runtime owns the sole animation frame, resize observer, round transitions, and cleanup. Each frame it advances cannon-es at 1/60 s with bounded catch-up, synchronizes physics transforms into the scene, and renders once. Input and effects use this frame owner.

Both libraries use Y up, X across the launch lane, and negative Z downrange. Distances use the same units in both libraries, and velocity is in units per second. `src/layout.js` contains shared launch and target dimensions so the scene and physics use the same positions. `src/scene.js` builds the visual objects. `src/physics.js` builds a round world with ground, a static tree proxy, and one dynamic projectile.

## Integration contracts

- `runtime.launch({ velocity: { x, y, z } })` accepts a finite, nonzero world-space velocity once per round and returns whether the shot was accepted. Input maps pull direction and strength to that vector. The test button uses the shared preset from `layout.js`.
- `runtime.onImpact(handler)` returns an unsubscribe function. Each impact has `{ source, target, point: { x, y, z }, speed }`, with role strings, a world-space contact point, and the absolute closing speed at the contact in units per second. The scaffold emits the first projectile-to-tree contact per round. The physics factory queues data during stepping, and the runtime dispatches it after stepping so consumers can safely update game state.
- `onRoundState(state)` receives `ready`, `in-flight`, `hit`, or `missed`. A shot that leaves the arena or times out before hitting the tree becomes a miss. The simulation can continue after the first hit.
- `runtime.reset()` replaces the round world and restores the ready projectile and UI. The scene, renderer, and impact subscribers persist. Downstream reset work should clear score, pending aim, and transient effects here, and rebuild bodies and constraints through the physics factory.
- `runtime.dispose()` stops frame and resize work, drops round and subscriber references, and disposes scene and renderer resources. It can run inside an impact subscriber. The active frame exits before rendering or requesting another frame. The page entry point owns and removes the button bindings on module disposal.

## Lifecycle regression check

After `npm ci`, install headless Chromium with `npx playwright-core install chromium --only-shell` and run `npm test`. The test fires the preset shot, disposes the runtime from the impact subscriber, and checks that the canvas was removed and zero animation frames remain pending.

## ZEC-337 scene integration

`layout.js` defines the ground elevation, trunk and branch tier dimensions, ornament centers and hanger anchors, launch origin, and slingshot band anchors. Decoration coordinates are local to the tree root at `(0, 0, treeZ)`, with a branch index matching `treeLayers`. Slingshot anchors are local to `slingshot.origin`. The visible ground and cannon-es ground plane share `groundY`. The existing trunk and tier colliders remain the tree's static proxy.

`createScene()` exposes the ground mesh, tree and slingshot groups, branch groups in `treeLayers` order, ornament groups in `decorations` order, and the projectile group. Each branch group is offset to its tier's base and parents its ornaments. Branch and decoration transforms are available for the physics integration to animate or reparent. Meshes, light sprites, presents, and snow use procedural geometry and a generated radial texture.

`framing.js` fits padded bounds for the tree, presents, slingshot, and loaded projectile. It captures those bounds in the ready pose and reuses them on resize, so a resize in flight keeps the playing area framed. The runtime remains the only animation owner and updates snowfall through the scene on each frame when reduced motion is off. The scene frees its shared geometry, materials, and texture during runtime disposal.
