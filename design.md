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

1. Grab the loaded ornament with a mouse or touch gesture. Pull back to set the direction and strength, with the slingshot bands showing the pull. Release to fire. Cancellation returns to Ready, and releasing outside the canvas completes an active pull.
2. Hit the tree anywhere. Upper, lower, and side hits should move branches or decorations. A reproducible shot should knock a decoration loose and cause a secondary collision.
3. Show impact particles, brief camera feedback, and a chaos score. Reset restores the scene and score for another try.

Keep a preset launch available to keyboard players through the same launch path as drag input. Keep reset keyboard accessible, communicate state in text, and respect reduced-motion preferences when adding camera effects.

ZEC-337 owns the festive scene, ZEC-338 tree and decoration reactions, ZEC-339 drag input, ZEC-340 scoring and round UI, and ZEC-341 impact effects. The playable slice is ready for demo verification when a player can fire on mouse or touch, cause a visible chain reaction, read the result, and start fresh without reloading.

## ZEC-339 drag controls

Mouse and touch use the same grab region around the loaded ornament. Pull back to build power and pull to either side to aim in the opposite direction. The ornament follows the pull and the bands stretch until they reach their travel limit. A longer pull beyond that point adds no power.

Release anywhere on or off the playfield to fire the loaded ornament from its pulled position. The bands snap back immediately. A tap or short pull leaves the ornament loaded. Losing focus or resizing the playfield during a pull cancels it and restores the ready pose, as does a browser-cancelled gesture.

## ZEC-346 launcher ornaments

The launcher loads one of 20 equally likely ornaments when the playfield starts and whenever the player resets. The original round bauble, faceted globe, diamond, wreath, cube, and drop are joined by a star, snowflake, candy cane, bell, gift, snowman, Christmas tree, gingerbread cookie, peppermint, striped bauble, pinecone, mitten, Santa hat, and heart. Silhouettes and details such as the candy stripes, gift ribbons, and pinecone scales help distinguish them. Consecutive rounds can draw the same ornament. Each design uses the same shot physics so a familiar pull behaves consistently.

Grab the loaded ornament and pull it back. The ornament follows the pull and the bands stretch with it. Release to send that same ornament down the lane from the pulled position. A tap or cancelled drag returns it to the launcher. Reset during aiming or flight cancels the current shot and loads another random ornament. The preset launch button also fires the currently loaded ornament.

## ZEC-337 festive clearing

The playfield is a toy-scale snow clearing framed at a three-quarter angle. The scalloped fir, gold star, glossy baubles, warm string lights, wrapped presents, and loaded slingshot stay in view together. The launch lane leaves 11.6 world units from the loaded ornament to the tree center, giving the shot a clear stretch of snow to cross. The fir is 50% larger than in the first scene pass so it still dominates the clearing from farther downrange. In landscape, the tree sits farther into the left half and the catapult stays near the right edge with a clear margin. A more side-on camera uses the full width of the clearing while keeping both objects visible. Layered snowy evergreens and snowbanks fill the backdrop behind the catapult in the same cool winter palette, leaving an open stretch of snow along the launch lane. Portrait framing stays centered across both subjects. Taller screens open up the view vertically so the tree and launcher stay visible. The entire tree is presented as the target, with no marked zones.

Snow drifts through the scene during play and stays still when reduced motion is enabled. The Test launch and Reset buttons remain available for checking the scene with mouse, touch, or keyboard alongside drag aiming.
