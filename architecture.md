# Ornament Catapult architecture

## Repository baseline

The starting checkout contained only `LICENSE`. ZEC-336 establishes the browser entry point and the integration contracts below.

## Tooling and deployment

Vite serves native JavaScript modules. Three.js owns rendering and cannon-es owns simulation. Use Node 22.12+ and npm. Run `npm ci`, then `npm run dev` and open the URL Vite prints. `npm run build` writes `dist/`, and `npm run preview` serves that build locally. Deploy `dist/` to a static host over HTTP(S), including a project subpath. The app assumes WebGL 2 and has no backend, asset downloads, or client-side routes.

## Runtime and coordinates

`src/main.js` binds the page controls to `createRuntime({ viewport, onRoundState })`. The runtime owns the sole animation frame, resize observer, round transitions, and cleanup. Each frame it advances cannon-es at 1/60 s with bounded catch-up, synchronizes physics transforms into the scene, and renders once. Input and effects use this frame owner.

Both libraries use Y up, X across the launch lane, and negative Z downrange. Distances use the same units in both libraries, and velocity is in units per second. `src/layout.js` contains shared launch and target dimensions so the scene and physics use the same positions. `src/scene.js` builds the visual objects. `src/physics.js` builds a round world with ground, a static tree proxy, and one dynamic projectile.

The page uses a flex column sized to at least the dynamic viewport height. The playfield grows above the controls and title and has a 12rem minimum. CSS makes the canvas fill the playfield without contributing intrinsic size to the layout. The resize observer reads the playfield's content dimensions and updates the renderer size and scene framing. Below a 0.68 playfield aspect ratio, the camera retains the narrow portrait pose and reduces zoom to fit the taller canvas without pushing the tree deeper into the fog.

## Integration contracts

- `runtime.launch({ velocity: { x, y, z } })` accepts a finite, nonzero world-space velocity once per round and returns whether the shot was accepted. The test button uses the shared preset from `layout.js` at the launcher origin. Drag input calls the same internal launch function with its computed velocity and pulled starting position.
- `runtime.onImpact(handler)` returns an unsubscribe function. Each impact has `{ source, target, point: { x, y, z }, speed }`, with role strings, a world-space contact point, and the absolute closing speed at the contact in units per second. The scaffold emits the first projectile-to-tree contact per round. The physics factory queues data during stepping, and the runtime dispatches it after stepping so consumers can safely update game state.
- `onRoundState(state)` receives `ready`, `in-flight`, `hit`, or `missed`. A shot that leaves the arena or times out before hitting the tree becomes a miss. The simulation can continue after the first hit.
- `runtime.reset()` cancels active aim, replaces the round world, chooses the loaded ornament, and restores the ready projectile and UI. The scene, renderer, and impact subscribers persist. Downstream reset work should clear score and transient effects here, and rebuild bodies and constraints through the physics factory.
- `runtime.dispose()` stops frame and resize work, drops round and subscriber references, and disposes scene and renderer resources. It can run inside an impact subscriber. The active frame exits before rendering or requesting another frame. The page entry point owns and removes the button bindings on module disposal.

## Launcher ornament lifecycle

`src/ornaments.js` builds the 20 named models and a shared cap under one persistent projectile group. Models are built from Three.js geometry, with dimensions expressed relative to the projectile radius. The runtime calls `loadOrnament()` once per reset, including initialization, to show one model and place the cap. Both aiming and flight move that same group. The models stay attached so the runtime can dispose each geometry and material with the scene, including resources shared by multiple pieces and meshes that use several materials. `src/physics.js` uses the shared radius and mass for all variants.

`src/aim.js` measures the pointer offset from the grab. Its length sets draw strength. Full draw uses 14% of playfield height, normally within 32–88 CSS pixels. The distance shortens when the grab starts near the bottom of a short touch viewport. The in-playfield Draw percentage tracks the capped input length. The same draw moves the ornament and both bands by up to 1.7 world units. The visual offset combines movement along the camera ray toward the viewer with movement in the screen plane along the pointer direction.

Release requires at least 0.18 world units of draw. Shot speed scales with draw, up to the magnitude of the preset velocity (about 17 world units/s). The normalized vertical component of the pull angle maps to a pitch of 15°–39°, with downward pulls giving higher shots. The normalized horizontal component steers opposite the pointer by up to 24° from the launch lane bearing. Centered shots aim down the lane from the displaced origin. Release retracts the bands and starts the same rendered ornament at the pulled position through the shared launch path. Test launch uses the shared preset directly.

Release uses the final pointer coordinates even beyond the canvas. Pointer cancellation, capture loss, window blur, playfield resize, reset, or disposal clears the active pull.

On resize, the runtime updates the scene framing and camera matrices before the aim binding repositions the circular grab target. Its diameter is at least 32 CSS pixels. CSS applies `touch-action: none` to that region so touches elsewhere on the playfield retain native scrolling. The canvas captures the accepted mouse or touch pointer through release. The scene bands follow the active ornament using the shared slingshot anchors.

## Browser regression checks

After `npm ci`, install headless Chromium with `npx playwright-core install chromium --only-shell` and run `npm test`. The browser checks use the live camera projection to find the launcher. They exercise all 20 random selection intervals in a portrait playfield and follow each rendered model through drag and launch. They cover preset launch, reset, cancellation, one shot per release beyond the canvas, and the cannon-es launch speeds for gentle, strong, and beyond-cap pulls. Desktop mouse and emulated portrait phone touch each repeat lower- and upper-tree hits with equal-length pulls at different angles. The checks compare launch speed and confirm that both bands follow the pulled ornament. A 320 × 200 touch test reaches full draw without leaving the canvas and scrolls to Reset with a swipe elsewhere on the playfield. The lifecycle check disposes the runtime from an impact subscriber and confirms the canvas was removed and zero animation frames remain pending.

## ZEC-337 scene integration

`layout.js` defines the ground elevation, trunk and branch tier dimensions, ornament centers and hanger anchors, launch origin, and slingshot band anchors. Decoration coordinates are local to the tree root at `(0, 0, treeZ)`, with a branch index matching `treeLayers`. Slingshot anchors are local to `slingshot.origin`. The visible ground and cannon-es ground plane share `groundY`. The tree root sits at Z = −11 and the loaded ornament stays at Z = 4.6. The 1.5× tree scale in `layout.js` expands the trunk, branch tiers, topper, and decoration coordinates. The cannon-es proxy reads the scaled trunk and tier dimensions directly. Presents follow scaled offsets around the tree while keeping their individual sizes. The preset provides a reference speed for the deeper tree.

`createScene()` exposes the ground mesh, tree and slingshot groups, branch groups in `treeLayers` order, ornament groups in `decorations` order, and the projectile group. Each branch group is offset to its tier's base and parents its ornaments. Branch and decoration transforms are available for the physics integration to animate or reparent. Meshes, light sprites, presents, and snow use procedural geometry and a generated radial texture. The right-side evergreen rows and drifts reuse the clearing’s geometry and materials on the far side of the launch lane. They sit outside the approved portrait view and have no physics bodies.

`framing.js` fits padded bounds for the tree, presents, slingshot, and the launcher ornament group, which contains all 20 models. A 31° vertical field of view reduces the apparent size difference between near and far objects. The camera looks down the length of the lane from a higher angle. Above a playfield aspect ratio of 1.35, it blends toward an offset view to keep the tree and catapult apart on screen. The landscape fit blends from whole-subject bounds to ready-pose mesh bounds for the vertical limits. This avoids fitting the wide base of the tree at the height of the narrow star and makes more of the canvas available while preserving the shared world transforms and the 15.6-unit launch distance. The projection offset holds the catapult near the right edge. From 1.75 onward, the rightmost ready-pose bound reaches the padded edge, which leaves at least 7% of the canvas width clear on the right. The centered fit applies at narrower ratios. Fog starts farther from the camera so the clearing stays legible at the new framing distance. The camera captures the bounds in the ready pose and reuses them on resize, so a resize in flight keeps the playing area framed. The runtime remains the only animation owner and updates snowfall through the scene on each frame when reduced motion is off. The scene frees its shared geometry, materials, and texture during runtime disposal.

## ZEC-349 tree attachments

The first projectile-to-tree impact adds a `branchIndex` to the impact event. It identifies the contacted collider's tier in `treeLayers`, with `null` for the trunk. The physics world captures the projectile pose at contact and removes its body after the current physics step. The runtime synchronizes that pose, then reparents the render group to the matching tier or tree root while preserving its world transform. The existing impact notification still goes out once per shot with the point and speed from the collision.

The runtime applies a damped visual rotation to the struck group using the contact point and speed. The ornament follows that group through its local transform. The physics proxy stays static since the round allows one projectile and its simulation ends on attachment. Reset reparents the projectile to the scene, clears the rotation and reaction state, then restores the ready pose from a fresh physics world.
