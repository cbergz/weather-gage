# The Weather Gage playability review

Reviewed against `348f7c1` on `main`. The changes on `playability-and-performance` cover solo voyages and crew races.

## Verdict

The best part of a broadside is the decision to leave the wheel. The rudder keeps its angle, the target keeps moving, and the captain has a few seconds to make the shot count. That decision loses its appeal if a player cannot tell whether the guns are still loading, aimed too far forward, or ignoring a click.

The return from a chest has the same strength. The crew needs to bring a vulnerable runner back to a ship that might have moved. Returning to the wrong end of an island wastes that opportunity. Teleporting the runner aboard skips it altogether.

I would keep both decisions intact. This pass makes the actions more reliable, explains their consequences and closes shortcuts that bypass the rules. The original pass kept the sailing model intact. The handling follow-up below changes acceleration, steering, collisions and how ships carry momentum into a broadside. Treasure timing, weapon damage and victory conditions are unchanged.

## What changed, in priority order

### 1. Keep race outcomes trustworthy

| Before | Change and evidence |
| --- | --- |
| Swim away from the ship with treasure. B refused the return but F brought the runner aboard. | B is the only return key in the water. The prompt appears once the swimmer with treasure is close enough to board. |
| A captain at a port could trade ships while a crewmate held a chest ashore. The refit moved the runner to the new deck. | A refit updates ship membership and leaves an absent runner where they were, carrying the same loot. A race test follows the runner through the trade. |
| An unload still running at time expiry could change the score during the results screen. | Once the race is decided the game clock continues for network delivery while play stops. A race test advances the world past the pending unload and checks the outcome. |
| A background tab could return to the lobby with an unprocessed payout. | Deliver queued rewards once on exit even if there was no last animation frame. A client test drains the queue twice. This covers events received by the tab. A connection lost before receipt still needs a separate recovery mechanism. |

### 2. Make the controls predictable

- A very short fire press could disappear between simulation steps or remain held online. A tap now survives for one step while a release still clears the held control. Local and online tests check for exactly one shot.
- Pause, chat, the harbour and focus changes clear active controls. Losing focus pauses a solo voyage. The shared sea keeps running online. With pointer lock unavailable, a drag aims and a short click fires.
- Releasing push-to-talk while the microphone permission dialog is open now leaves the microphone silent. The test uses a delayed permission response.
- The Sailing tab and pause menu share a control guide. Camera shake and 3D resolution can be set independently and persist across sessions. The initial shake setting follows the system reduced-motion preference. A failed startup offers a retry.

### 3. Explain the next action at the point of play

- **At the guns** the sight names the active side and explains truce, changing posts, reload time and aim limits. The lead marker skips protected and defeated ships. A short report groups confirmed hull and rigging hits. One ball can hit both, so each count refers to impacts on that part of the ship.
- **Ashore** the local chart follows the captain. A teal arrow distinguishes the captain from the ship and blue squares mark the physical ends of piers. The compass leads to the chest, back to the pier, then to the ship if swimming. The full chart shows wind direction. The chest prompt uses the same guard distance as the simulation.
- **On deck** the game calls out a fire and explains when the pump can do no more. The HUD shows nearby actions and the current post without the coaching panel or weapon key reminders. The timer shows how long the crew must stay alongside. End-of-race cards take precedence over weapon and respawn cues.

## Performance evidence

Median time in milliseconds over nine alternating runs per implementation in Node 26.15.1. Both implementations received the same inputs. The baseline was the code at `348f7c1`.

| CPU work | Baseline | Branch | Output check |
| --- | ---: | ---: | --- |
| Produce foam and chart height arrays | 25.4 ms | 3.6 ms | All 1,262,144 values identical |
| Pack and JSON-serialize 1,200 snapshots | 68.8 ms | 38.7 ms | All 1,200 serialized frames identical |

The first measurement covers a 512 × 512 foam grid with four samples per texel and a 1,000 × 1,000 chart. Filling the open sea with its known height avoids most terrain lookups. The second uses a race with seed 55 and eight players on six crews, traffic set to six, and every second simulation step recorded for 80 seconds. The packer compares nested values at wire precision and reuses unchanged fields. This saves CPU time with the same network payload.

The timings describe only those two operations. Startup includes downloading and parsing models, compiling shaders and building the scene. Frame rate also depends on the GPU. Additional changes skip repeated paused solo renders, avoid updating distant hidden ships, upload only live effect data, reuse unchanged dockyard previews and limit chart redraws. The lower-resolution option affects the 3D view while text and controls retain their resolution. Measure those changes on hardware before claiming an FPS gain.

## Sailing, movement and graphics follow-up

- **Boarding.** A jump could attach to another ship on the way up and abruptly reverse its vertical velocity. Deck jumps now carry momentum when a key is released. Once the captain is descending over the planks, the new deck takes over without a sideways snap. Higher hulls still require a climb. The compass points to the other rail, the prompt accounts for the captain's position and the lines stay attached to both moving ships.
- **Steering.** The gold tip at the stern of the dial moves in the direction of helm input. The captain looks the same way.
- **Canvas.** The triangular bow sails now use the full cloth texture. The jibs gather along their stays, the aft sail gathers along its boom, and square sails lose depth as they roll up. The pennants take the ship's motion into account.
- **Movement.** The camera follows the captain's animated position across decks. Short course changes and small online corrections ease in. Solo rendering uses the time remaining between simulation steps. With a 60 Hz display schedule, the previous clock adjustment varied each simulated frame interval by an average of 0.57 ms. The new clock tracked the intervals within floating-point precision at 60, 90 and 144 Hz and under uneven pacing. Actual GPU frame times still need measurement.

## Handling and broadside follow-up

The same helm response applies with or without Shift. Tests compare heading, speed, position and sideways motion on all four hulls.

The following trials used the same seed (5), assisted sailing, Nelson, a brig at (250, 60) heading north and the same inputs. The launch began at anchor with sails furled. The turn began under full sail at 84% of the hull's nominal speed. The player held D for two seconds, then released the key while staying at the helm. The final heading was sampled two seconds later.

| Measure | Before handling changes | First pass | Final pass |
| --- | ---: | ---: | ---: |
| Speed three seconds after weighing anchor | 3.9 kn | 6.5 kn | 6.9 kn |
| Heading change after half a second | 3.5° | 7.5° | 9.0° |
| Final heading change | 56° | 56° | 54.3° |
| Speed one second after releasing D | 10.8 kn | 10.4 kn | 10.5 kn |

With the player still at the helm, the brig turned another 3.3° after D was released, down from 6.6° in the first pass. **Leaving the helm holds the rudder at its current angle.** Tests steer partway to port or starboard on all four hulls, leave with F or L or switch to G or P, release the controls and check that the ship keeps turning. The maximum steady turn rate for each hull is unchanged.

**What to look for on the water**

- The stern slides out, the hull heels, and bow spray grows as the ship cuts into a swell. A widening trail of foam and the sound of water follow the load on the outside rail. The helm view keeps a level horizon, a fixed distance and a steady field of view through turns. The captain can still zoom manually.
- A pair of bow waves peels away from the hull. The wake follows the stern between fixed samples and fades as the ship slows. Spray and the sound of rushing water rise together as the bow meets a wave. The hull settles after acceleration, turns and gun recoil.
- The wind dial shows the four compass points and the curve of the canvas as it fills. The sky and sea have stronger light and shade, the shallows show moving lines of sunlight, and sunlight filters through the sails.
- A glancing contact lets the ships slide along one another. A direct blow transfers momentum according to mass, with a turn if it lands off centre. Grappled ships stay under the control of the lines.
- The guns, aiming arc and lead marker account for sideways motion. Hold Shift as you fire to ride along with one of your own shots. The camera lingers for a moment after it lands. Release Shift to return earlier. The host continues to run at normal speed.

## Mainmast and crew movement

Each hull has a mainmast ladder with a railed platform above the upper yard. Walk into the rungs from aft and keep moving to climb. Walking through the gap at the top starts the descent. Releasing movement holds the captain in place. F, G and P select the helm, guns and pump. Press the active key again or L to leave. T toggles assisted sailing and Y throws grapnels. Going ashore requires a jump to the pier or a swim. F opens a chest and B returns to a ship waiting at the pier.

Space jumps over the rail. Hold Shift for a longer leap and use the movement keys to steer. The captain can clear a ship and splash down safely beyond it. Landing on a deck costs 12–35 HP based on the drop, capped to leave at least 1 HP. A hard landing plays a thud and shows the health lost. Ordinary jumps and ladder descents cost no health.

Both the host and the local client use the same climb path. The host checks movement, cover, weapon cooldowns and damage. The lookout can move around the platform and shoot or take hits. Pistols measure their usual 30 metres horizontally when firing to or from the rigging, so the upper decks of the two largest ships remain within reach from below.

Flags now fly on short extensions above the yards and lookout. Each crew pennant is sized to clear the nearest mast and platform at full flutter. The dockyard camera frames the extra height.

## Rifle and scope

The rifle reaches 250 m and reloads in 6 seconds, or 4.8 seconds with the Dry Powder Flask. Damage stays at 50 for the body and 85 for the head. Use the wheel to scan at 4× or zoom in to 12×. Mouse sensitivity follows magnification, the scope steadies the swell and recoil settles without moving the aim point. The reticle shows range along the shot path and flashes a white or gold X on a confirmed hit.

The rifle now allows 47 cm either side of the body centre, down from 55 cm. Above the shoulders the outline narrows to 36 cm on either side. Headshots require aiming within 27 cm of centre, down from 32 cm. The scope and host use the same outline. In 30 simulated shots at a moving captain, the reticle and damage agreed across both sides of the target at 20, 60 and 144 Hz.

The scope and host check the same geometry for cover. The host saves a short history of ship positions and headings alongside captain positions. A quick click keeps its original aim and the time of the displayed frame, including during a gap in network updates.

## Verification and remaining work

Both TypeScript checks and 150 automated tests passed, up from 96 tests at baseline. A separate simulated client exercised dockyard changes, launch, steering, firing, following a shot through impact, returning early to the guns or helm, chart, pause, display options, landing, boarding and return. A two-crew simulation covered chat, harbour, missing the final render frames and lobby payout. These checks used browser and renderer substitutes with the game code and models. All four hulls were checked for stable helm framing during hard turns, flag clearance, climbing, pausing on a rung, firing from the platform and descending. Tests also land on each of the ten piers from each of the four hulls. Delayed ladder tests cover 20, 60 and 144 Hz. The simulated client also jumped into the sea from each mast and returned aboard. With 100 ms of simulated round-trip delay, jumps onto other decks reached the same ship on client and host at 20, 30, 60, 90 and 144 Hz.

The simulated client fired at stationary and moving captains about 232 m away from a frigate’s crow’s nest at 20, 60 and 144 Hz. Checks covered scope zoom, blocked and out-of-range shots, recoil recovery and releasing aim just after clicking. Host tests cover the range limit, reload timing, moving cover and delayed shots.

The normal production build of the client and Cloudflare worker passed during the follow-up. The movement tests exercise a 100 ms simulated round trip at 20, 60 and 144 Hz. In each case the captain changed decks once and finished within 5 cm of the host's position. Geometry checks cover the 11 jibs and aft sails across all four hulls. Simplified software renders were used to inspect the cloth at different stages of hoisting. A separate offscreen check compiled the expanded sky, water, wake and sail shaders in desktop OpenGL and rendered the water around a simplified brig. Tests compare wake geometry and the hull’s response to a fixed load at 20, 60 and 144 Hz. Audio scheduling was checked with a simulated audio context. Chrome could not launch here. Final visual layout, actual WebGL performance, sound balance, live voice and cross-device latency remain unverified.

## Recommended playtest before release

1. **Watch three fresh players sail solo without coaching.** Ask them to leave port, hit a moving target and bring one treasure home. Record the time to the first confirmed hit and each place they stop to ask for help. Ask what stopped a failed shot. If several players miss the same cue, simplify the competing prompts first.
2. **Run two crews on separate machines.** Have two gunners claim opposite rails, release push-to-talk during the permission prompt, then switch tabs during the payout. Verify the correct rail, silence on release and one payout each. Repeat a contested unload near the time limit. Test a real disconnect separately from a background tab.
3. **Check a small laptop and a high-density display.** At 1280 × 720 and a larger size, check the chart, pause panel, reload text, damage feedback and victory card for overlap. Compare frame times in the same harbour and broadside sequence at both resolution settings. Record the median and 95th percentile and look for stalls on the first shot or when a ship comes back into view.
4. **Play the production preview.** Try boarding in both directions between a cutter and a man-of-war. Release movement keys halfway through the jump. Watch the horizon, rope ends and landing. Then tack under partial canvas and check the rudder against the turn. Confirm fresh and returning saves, invited crews, model loading and retry after a failed request. No deployment was performed.
