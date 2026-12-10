# Ornament Catapult design

## Repository baseline

Before ZEC-336, the default branch tracked only `LICENSE`. There was no browser entry point, gameplay code, or build tooling.

## ZEC-336 scaffold

The page opens with a small winter scene and a loaded ornament. **Test launch** fires a preset shot so the squad can verify flight and a tree collision. The round status reads Ready, In flight, Tree hit, or Missed. **Reset** restores the loaded shot immediately, including mid-flight.

Both actions use native buttons and work with mouse, touch, or keyboard. A polite status region announces round changes. The viewport resizes with the page, and a visible message explains if WebGL 2 is unavailable.

Acceptance for this scaffold is a clean local startup, a visible Three.js scene, a test shot that moves under cannon-es gravity and registers a tree hit, a repeatable reset, and a successful production build.

## Playfield layout

The playfield fills the space above the controls, and the game title sits centered below them at the same text size as the round status. The status and buttons stay in normal page flow so they can wrap on narrow screens. In short touch windows, swipe anywhere outside the loaded ornament’s grab region to scroll the page and reach Reset. A touch that starts on the ornament aims the shot.

## Playable slice

1. Grab the loaded ornament with a mouse or touch gesture. Pull down toward yourself to build power. Add a sideways pull to aim across the tree. The bands stretch as you pull. Release to fire. Cancellation returns to Ready, and releasing outside the canvas completes an active pull.
2. Hit the tree anywhere. Upper, lower, and side hits should move branches or decorations. A reproducible shot should knock a decoration loose and cause a secondary collision.
3. Show impact particles, brief camera feedback, and a chaos score. Reset restores the scene and score for another try.

Keep a preset launch available to keyboard players through the same launch path as drag input. Keep reset keyboard accessible, communicate state in text, and respect reduced-motion preferences when adding camera effects.

ZEC-337 owns the festive scene, ZEC-338 tree and decoration reactions, ZEC-339 drag input, ZEC-340 scoring and round UI, and ZEC-341 impact effects. The playable slice is ready for demo verification when a player can fire on mouse or touch, cause a visible chain reaction, read the result, and start fresh without reloading.

## ZEC-346 launcher ornaments

The launcher loads one of 20 equally likely ornaments when the playfield starts and whenever the player resets. The original round bauble, faceted globe, diamond, wreath, cube, and drop are joined by a star, snowflake, candy cane, bell, gift, snowman, Christmas tree, gingerbread cookie, peppermint, striped bauble, pinecone, mitten, Santa hat, and heart. Silhouettes and details such as the candy stripes, gift ribbons, and pinecone scales help distinguish them. Consecutive rounds can draw the same ornament. Each design uses the same shot physics so a familiar pull behaves consistently.

Grab the loaded ornament and pull it back. The ornament moves toward the foreground and the bands stretch with it. Release to send that same ornament down the lane from the pulled position. A tap or cancelled drag returns it to the launcher. Reset during aiming or flight cancels the current shot and loads another random ornament. The preset launch button also fires the currently loaded ornament.

## ZEC-337 festive clearing

The playfield is a toy-scale snow clearing framed at a three-quarter angle. The scalloped fir, gold star, glossy baubles, warm string lights, wrapped presents, and loaded slingshot stay in view together. The fir is 50% larger than in the first scene pass so it still dominates the clearing from farther downrange. Snowy evergreens and snowbanks leave an open stretch of snow along the launch lane. The entire tree is the target.

The loaded ornament sits about 15 percentage points of the playfield width farther left than the earlier PR #8 layout and slightly lower. Its center and touch target leave room for a full downward pull on narrow and short screens. The slingshot faces the tree across the clearing. A straight pull toward the bottom of the screen draws the ornament back along that lane and sends it toward the tree. A sideways pull adjusts aim. A full straight pull reaches the upper tier. Shorter pulls can reach the middle and lower tiers.

Snow drifts through the scene during play and stays still when reduced motion is enabled. Flake sizes vary randomly from the original size up to four times that size. The Test launch and Reset buttons remain available for checking the scene with mouse, touch, or keyboard alongside drag aiming.

## ZEC-349 tree attachments

On the first tree contact, the launched ornament sticks where it hits. A branch hit makes that tier, its lights, and the new ornament wobble. The fixed trunk transfers a jolt to the lowest tier when struck. The ornament stays on the tree when the motion settles. Ground contact before a tree hit still allows the ornament to bounce.

Reset clears the attached shot and tree motion and loads an ornament at the slingshot for the next round.

## ZEC-338 decoration chain reaction

The tree, baubles, and presents hold their ready poses until the shot first hits the tree, including a direct hit on a hanging bauble. Each bauble hangs vertically from a short branch tip beyond the foliage so its full shape is visible at rest. A missed shot leaves the decorations in place. After contact, the tiers can rock independently, and their baubles can swing through the foliage before settling below their hangers. A hard jolt or a direct hit can snap a hanger. A falling bauble can bounce off the snow, strike another decoration, or tip a present. The shot sticks to the struck tier, including when it first hits a bauble on that tier or grazes the star on the upper tier. The rest of the scene keeps moving after the status changes to Tree hit.

To reproduce the chain reaction, click **Test launch**. The shot sticks to the middle tier just under a second after launch. A blue bauble on that tier drops, hits the snow, and tips the red present on landing about 1.5 seconds after launch. Click **Reset** and **Test launch** again to repeat it. The launcher can draw a different model on reset, and each model uses the same physics. The preset fires straight along the launcher’s forward axis at a tuned speed and lift.
