# Ornament Catapult campaign

This is a proposed 30-level campaign in the existing snowy clearing. The first satisfying shot should shake the whole tree. Later levels teach players to aim for the reaction they want, from a toy knocked into a marked patch of snow to a bauble banked into the grove. Author the challenges with the current physics first, then add the few rules that turn those reactions into goals. The whole tree remains hittable throughout.

## Mechanics in the current game

| Mechanic | What the campaign can build on | Code |
| --- | --- | --- |
| Aim, charge, and reload | Drag steers yaw and pitch. Hold sweeps charge up and down on a two-second cycle. The sight predicts first contact. The launcher reloads on tree or snow contact, certain actor hits, exit, or timeout. Older shots and reactions can continue after reload. A snow bounce can still hit the tree after a miss. | `src/aim.js`, `src/runtime.js`, `src/physics.js` |
| Standard and Gold shots | Standard has 20 random appearances with identical shot physics. Gold uses the same aim and speed with a heavier body (1.25 versus 0.5). Both use the same launcher lifecycle. The existing keyboard-operable preset fires one fixed trajectory. | `src/ornaments.js`, `src/runtime.js`, `src/physics.js` |
| Main fir | Three hinged tiers carry 21 starting baubles. The trunk is fixed, and a trunk hit jolts the lower tier. The star counts as an upper-tier hit. Hangers can snap from a direct hit or a hard jolt. A shot can stick, and a later shot can replace it and knock it loose. | `src/layout.js`, `src/physics.js` |
| Grove and ricochets | The 32 side trees can catch shots and replace stuck ornaments. On a fast, shallow main-tree hit, the shot can deflect and stick to a side tree for a ricochet bonus. The current sight previews first contact. | `src/layout.js`, `src/physics.js`, `src/runtime.js` |
| Gifts and toys | 18 starting boxes can move or tip from loose props. A fast-enough launcher shot can open an intact gift before that shot has hit the main tree. Each burst ejects one of 20 random toy models. The toy joins the physics world on landing and can be moved by later impacts. | `src/layout.js`, `src/physics.js`, `src/gift-effects.js`, `src/gift-toys.js` |
| Chaos and combos | First main-tree hit +10,000, detachments +5,000 each, eligible unique secondary contact pairs +1,000 each, direct side-tree attachment +5,000, ricochet attachment +50,000, Santa hit +15,000, and a miss −1,000. A +5,000 combo requires a detachment, a scoring secondary contact, and eligible sideways prop travel from the same main-tree reaction within three seconds. Santa's scripted motion is excluded from scoring. Reindeer hits reload without a point award or miss penalty. | `src/physics.js`, `src/runtime.js`, `src/score-flights.js` |
| Santa and reindeer | A fresh gift disturbance can randomly bring Santa, who straightens boxes, delivers up to three gifts, and throws up to nine hangable baubles. A player hit pauses his visit while he recovers. Reindeer cross on a random delay, side, and gait. A hit ends the hittable part of that crossing. | `src/santa-visit.js`, `src/reindeer-crossing.js`, `src/physics.js` |

## Attempt and medal rules

- Choose a level, read its goal and three pars, then activate **Start**. The attempt clock counts fixed simulation ticks at 60 per second, including idle time, charging, and time in the open game menu. Scheduled encounters and gameplay delays use that same clock. During a slow frame the game can process up to five ticks. Elapsed wall time beyond that limit is discarded, so encounters and the timer slow together. Hidden tabs pause the attempt. Returning cancels any unfinished charge and resumes play. Retry restores the initial setup, schedule, allowance, and clock.
- Finish on the first tick that satisfies the full goal. Apply that tick's earned score and penalties before checking the goal. A forbidden hit on that same tick takes precedence over success. If success and a forbidden hit occur on different ticks within one render frame, the earlier terminal result stands. Flying score labels are presentation. A score threshold in a combined goal must hold when the other conditions are complete.
- Gold, Silver, and Bronze are inclusive maximum times in that order. For a 10/18/30 level, a complete goal on tick 600 earns Gold, on tick 1,080 earns Silver, and on tick 1,800 earns Bronze. Check the goal on the Bronze tick before ending an incomplete attempt. Every medal unlocks the next level. Level 30 records campaign completion. Any unlocked level can be replayed. Keep its highest medal and fastest successful time locally. Level 1 starts unlocked.
- Count a shot only when the game accepts a launch. After the last allowed launch, watch its flight and pending reactions through success or the Bronze deadline. The clock and goals still apply while the launcher is empty. Let players retry immediately.
- Default to Standard ammo and unlimited shots. **Either** enables the Standard/Gold toggle. **Gold** supplies a Gold shot on every reload. A cancelled draw spends nothing. Campaign aiming needs keyboard control for angle, power, and fire, using the same shot path as drag. Keep the fixed Test launch in free play.
- Santa and reindeer are absent from campaign attempts unless specified. Use fixed encounter settings and reproducible toy choice and ejection variation in campaign, with independent random streams for cosmetic draws and gameplay-relevant setups. Keep direction, gait, and introductory cues visible during timed crossings. A hit or miss of one crossing leaves later scheduled crossings available.
- Goals count player-caused events after Start. A starting bauble is one of the original 21 hangers. Distinct counts use entity identity within the attempt. A direct side-tree attachment has neither a prior main-tree deflection nor prior snow contact. A bank is the existing same-shot main-tree-to-side-tree ricochet. Main-tier hits use the qualifying tier, including hits on its ornaments. The trunk counts separately. A toy knock is a direct shot contact with the landed toy above the existing meaningful-contact threshold. For ordered goals, a later step counts only after the previous step has been credited. Show tracked targets, progress, and timing in text as well as through scene markers.
- A parked toy rests on the snow with its full footprint inside the patch for 30 consecutive ticks. For levels 13 and 26, the marked gifts identify required targets. Each gift's own released toy is the one that qualifies. Move the marker from the opened gift to that toy when it lands. Show dwell progress and clear it if a required toy leaves or moves appreciably.

## Levels

Times are **Gold / Silver / Bronze** in seconds. These are first-pass design targets for playtesting.

| # | Level | Goal | G / S / B | Mechanics and setup |
| ---: | --- | --- | --- | --- |
| 1 | First Flurry | Hit the main fir once, anywhere. | 5 / 10 / 20 | Learn hold, aim, and release. Any tier, trunk, or attached tree decoration qualifies. |
| 2 | Tinsel Drop | Detach 3 distinct starting baubles. | 7 / 13 / 25 | Learn how a firm tier hit turns wobble into falling decorations. Credit direct and reaction-driven breaks. |
| 3 | Rip the Ribbon | Open 2 distinct starting gifts. | 9 / 16 / 28 | Aim low for two gift bursts. A tip or gentle touch gives impact feedback while the burst counter waits for an opening. |
| 4 | Lighting the Grove | Attach direct shots to 2 distinct side trees. | 10 / 18 / 32 | Teach wide aim and aiming by the contact dot. Highlight one reachable front tree on each side as suggestions. |
| 5 | Snow Day Score | Reach 40,000 net chaos. | 9 / 17 / 30 | First open-ended score chase. A fresh upper-tier combo provides a reference route. |
| 6 | Top to Toe | Hit each of the 3 fir tiers with a separate shot, in any order. | 12 / 21 / 36 | Pitch and charge across three heights. Credit only the first tier a shot hits. Show one check per tier. |
| 7 | Same Spot Twice | Knock off a projectile that you previously stuck to the main fir. | 11 / 20 / 35 | Teach repeat aim and replacement. Mark the last eligible stuck projectile as a hint. |
| 8 | Evergreen Echo | Knock off one of your stuck shots from each of 2 distinct side trees. | 18 / 30 / 48 | Repeat the replacement skill across two wide-angle lanes. |
| 9 | Gold Standard | With one Gold shot, detach 5 distinct starting baubles in its reaction. | 10 / 19 / 34 | Gold supplied. Group breaks by initiating reaction ID. Follow-up shots can target untouched tiers. |
| 10 | Holiday Dominoes | Earn 1 chain-reaction combo. | 10 / 20 / 36 | Teach the existing combo with three ticks on the HUD for break, secondary contact, and travel from the same reaction. |
| 11 | Toy Taps | Open a starting gift, then directly knock the toy it released once it lands. | 12 / 23 / 40 | Teach gift-to-toy identity, toy landing delay, and low follow-up aim. |
| 12 | Loose Cargo | Make a loose ornament strike an intact starting gift and move that gift at least 0.20 units horizontally from that contact. | 14 / 25 / 43 | Either ammo. A meaningful push from a different body cancels the pending slide, even if both pushes came from the same reaction. Show the contact and slide separately. |
| 13 | Snow Parking | Wait for the marked gift's toy to land, then directly knock it and park it in the snow patch for 0.5 seconds. | 19 / 33 / 54 | Mark starting gift 11 in `presents`. Give it a fixed toy setup that lands just outside the patch with a clear push lane. |
| 14 | Under the Canopy | Open 4 marked inner starting gifts. | 21 / 36 / 56 | Use sight and charge to find gaps or clear the front row. Start authoring with gift indices 0, 3, 7, and 17, which have individual fresh-round burst paths in the browser regression. |
| 15 | No Spare Shots | Open 3 distinct starting gifts in at most 4 launches. | 14 / 25 / 42 | First shot cap. Lower-power aiming from level 3 with one recovery shot. |
| 16 | Sleigh Delivery | Open 2 of Santa's delivered gifts. | 17 / 27 / 44 | The first starting-gift burst guarantees one visit. Mark delivered boxes as they become hittable. Teach the new lanes without requiring a lucky visit. |
| 17 | Santa's Encore | Detach 3 distinct Santa-delivered baubles. | 19 / 31 / 49 | Santa enters at Start +2 s. Allow his toss to attach. Only player-caused breaks after attachment count. Either ammo. |
| 18 | Reindeer Rodeo | Hit the reindeer during any scheduled walking crossing. | 12 / 24 / 39 | Walks start at +6, +18, and +30 s, alternating entry sides. Teach the moving bullseye with a wide hit window and a cue before each entry. |
| 19 | Ring and Run | Open 2 starting gifts and land 1 reindeer hit, in either order. | 16 / 29 / 46 | A gallop starts at +9 s, with walks at +21 and +34 s. Switch between low static aim and a brief moving-target window. |
| 20 | Sleigh Bell Double | Hit Santa once and open 1 of his delivered gifts. | 17 / 30 / 47 | A visit begins at +2 s. Santa resumes the interrupted delivery timeline after standing. Either order works. |
| 21 | Bank Holiday | Land 1 bank into any side tree. | 15 / 29 / 49 | Standard. Show one tested skim point as a hint. Count the final attachment from the same shot, even after reload. |
| 22 | Around the Grove | Land direct shots on 3 marked side trees. | 18 / 31 / 50 | Use the left and right lanes, then a visible far-grove target. Start with side-tree indices 14, 15, and 18 from the existing landscape shot-path regression. Confirm all three on portrait. |
| 23 | Double Feature | Earn 2 combos from distinct main-tree reactions. | 20 / 35 / 56 | Either ammo. Let the first reaction play out, then choose a tier with fresh hangers and collision partners. |
| 24 | Comeback Score | Reach 95,000 net chaos in at most 6 launches. | 23 / 39 / 60 | Either ammo. A bank plus a strong fir reaction is a route. Scores and penalties are the existing rules. The shot cap rewards choosing a route early. |
| 25 | Keep the Star | Detach 7 distinct starting baubles without a qualifying hit on the upper tier. | 18 / 32 / 52 | Either ammo. Hit below the top tier and use lower/middle wobble. An upper-tier contact ends the attempt immediately, including a star graze or a hit on one of its ornaments. |
| 26 | Aisle Cleanup | Directly knock each marked gift's toy once landed, then keep both parked in the same patch for 0.5 seconds. | 29 / 47 / 70 | Mark starting gifts 14 and 15 in `presents`. Use fixed toy setups and a wider shared patch. Opening either gift first works. The second push must leave room for the first toy. |
| 27 | Dasher's Rush | Hit 2 distinct reindeer crossings. | 26 / 42 / 63 | Gallops at +6 and +18 s, then walks at +32 and +46 s. The earlier pair is the fastest route. The later walks provide recovery. |
| 28 | Signed, Sealed, Delivered | Open a marked starting gift, then knock a shot off a side tree, then detach 3 distinct starting baubles. | 26 / 43 / 64 | Ordered mix of low, wide, and fir shots. Select a front gift and leave all side trees eligible. Show the next action as soon as the current one completes. |
| 29 | Two for the Show | Land banks on 2 distinct side trees in at most 8 launches. | 28 / 48 / 72 | Standard. After the first bank, hint at a route to a different tree. Use the tested physics routes below as starting points. |
| 30 | Holiday Demolition Derby | Open 3 starting gifts, land 1 bank, earn 1 combo, and reach 110,000 net chaos. | 35 / 56 / 80 | Either ammo. Finale in any order. Gift opening establishes lanes, a bank provides the score jump, and a fresh tier drives the combo. Show all four counters throughout. |

## Difficulty and timing calibration

Physics-only runs in the existing layout produced these starting routes. The offsets use the aim sensitivity of a playfield with a 780 CSS-pixel short side. Check each route through the campaign input and HUD when implemented.

- **Loose Cargo.** A full-draw Gold shot aimed 10 pixels right and 10 up freed a bauble that moved gift 5 past the 0.20-unit target. The slide has its own goal threshold and leaves the current 0.65-unit combo travel requirement in place.
- **Bank Holiday and Two for the Show.** Half-draw Standard shots banked into side-tree indices 0 and 3 in either order in the same world. Aim 41 pixels left and 11 down for the first route, or 43 left and 11 up for the second.
- **Keep the Star.** A full-draw Gold shot with zero aim offset hit the middle tier and dropped eight starting baubles in a fresh physics world.

| Levels | What gets harder | How the player learns it |
| --- | --- | --- |
| 1–5 | One action becomes a short run of shots. | Whole-tree hits, broad gift and evergreen choices, and a quick score target. |
| 6–10 | Players aim for specific heights, repeat contacts, and cause a full reaction. | Visible tier checks, stuck-shot markers, Gold, and a breakdown of combo events. |
| 11–15 | Players manipulate secondary bodies and budget shots. | Landed-toy follow-up, one wide parking patch, back-row approach lanes, and one spare shot. |
| 16–20 | Targets arrive on a schedule and compete for attention. | Predictable delivery timing and easy walking passes before short gallops. A missed early entry still leaves a Bronze route. |
| 21–25 | Players choose among high-value routes and limit collateral hits. | An authored bank hint, score route freedom, and a protected tier with a readable boundary. |
| 26–30 | Players combine precise placement, moving targets, order, and banks under time pressure. | Reuse each skill with a longer overall budget. Keep the finale's steps order-independent so players can recover from a failed route. |

During implementation, record finish times from first attempts and practiced replays on mouse, touch, and keyboard. Use the same pars across inputs after verifying that each can execute the required aim. Base Gold on a practiced successful route, Silver on a competent retry with room for one or two corrections, and Bronze on a learnable clear with recovery. Time rounds from Start through the final qualifying event, including actor and toy delays. Before shipping, verify a Bronze route and a practiced Gold route for every level in portrait and landscape. Verify both bank routes on level 29, viable post-burst lanes in level 14, the collision-to-slide attribution on level 12, toy placement in levels 13 and 26, and all timed encounter windows at compact sizes. Widen a patch, change an authored setup, adjust a target, or extend a par if those routes prove too sensitive.

### Implementation acceptance checks

- **Slow frames.** Replay the same setup and tick-indexed inputs with one tick per render frame and with batches of up to five ticks. Require the same encounter and toy landing ticks, goal result, and medal, including after a foreground stall beyond the cap. Verify that success on the Bronze tick earns Bronze, a forbidden hit on the success tick causes failure, and a forbidden hit on the next tick in the same render batch leaves the earlier success intact.
- **Loose Cargo.** Let the original ornament push the gift at least 0.20 units with only ordinary snow contact and require success. Replay with a different prop from the same tree reaction pushing the gift at 0.10 units. Even if the gift then passes 0.20 units from the first contact, require zero credit from the interrupted slide. A later eligible ornament hit may start a fresh slide from the gift's new position.
- **Snow Parking and Aisle Cleanup.** Knock and park a toy from an unmarked gift and verify it gives no parking credit. In level 26, try substituting that toy for either required toy. Credit the goal only when both required toys have been knocked after landing and share the same 30-tick dwell in the patch.

## Proposed mechanics and effort

Effort is in engineering days for one developer, including focused verification. The ranges are rough planning estimates and exclude campaign-wide timing playtests.

| Proposal | Rough effort | Dependencies and payoff |
| --- | --- | --- |
| Data-driven goals, rules, and timestamped gameplay events | 4–6 days | Foundation for all levels. Reuse physics and score event queues, and add stable identities, attribution, and same-shot or same-reaction conditions. Include ordered steps, shot caps, and fail conditions. |
| Attempt clock, medal evaluation, local progression, and campaign UI | 3–5 days | Uses goal results and the existing page and Reset lifecycle. Briefing, objective HUD, results, retry, unlocked level selection, and offline replay. |
| Campaign keyboard aim and power | 2–3 days | Route adjustable angle, charge, and firing into the shared launcher. Needed for the varied target paths across the campaign. |
| Authored setup and encounter schedules | 2–4 days | Level parameters for ammo, target markers and approach hints, toy setup, and fixed Santa and reindeer activations. Reuse the current actor timelines and physics filters. Supports 13–14, 16–22, 26–27, and 29. |
| Toy parking and ornament-to-gift slide goals | 2–4 days | Add a marked snow region, per-tick toy footprint and dwell checks, and source-aware gift displacement tracking. Reuse existing motion data where it matches the goal. Supports 12, 13, and 26. |

Start with levels 1–10 to prove start, retry, timing, and progression. Prototype the bank lanes, toy parking, and compact moving-target windows before tuning the other 20 levels. The plan uses the two current ammo types and one clearing.

## Open design questions

- Should Bronze expiry end the attempt as proposed, or should the player be able to finish for practice after the medal window? Only a medal would unlock progress in either case.
- Should Santa and reindeer hit goals stay as campaign milestones (18–20 and 27), or should those characters mainly create opportunities for gifts, baubles, and timing challenges?
- Should starting a new game offer **Campaign** and **Free Play** side by side, or should the existing **Play** button default to the campaign with Free Play available from level selection?
