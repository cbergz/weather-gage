# The Weather Gage playability review

Reviewed against `348f7c1` on `main`. The changes on `playability-and-performance` cover solo voyages and crew races.

## Verdict

The best part of a broadside is the decision to leave the wheel. The rudder keeps its angle, the target keeps moving, and the captain has a few seconds to make the shot count. That decision loses its appeal if a player cannot tell whether the guns are still loading, aimed too far forward, or ignoring a click.

The return from a chest has the same strength. The crew needs to bring a vulnerable runner back to a ship that might have moved. Returning to the wrong end of an island wastes that opportunity. Teleporting the runner aboard skips it altogether.

I would keep both decisions intact. This pass makes the actions more reliable, explains their consequences and closes shortcuts that bypass the rules. Ship balance, AI, sailing physics, weapon tuning, treasure timing and victory conditions stay as they were.

## What changed, in priority order

### 1. Keep race outcomes trustworthy

| Before | Change and evidence |
| --- | --- |
| Swim away from the ship with treasure. B refused the return but F brought the runner aboard. | Both keys now check the same distance. The swimming hint explains when to close the gap. The hunt test exercises both keys. |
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
- **On deck** the game calls out a fire and explains when the pump can do no more. Approaching a drop-off and waiting for unloading now have distinct instructions. The timer shows how long the crew must stay alongside. End-of-race cards take precedence over weapon and respawn cues.

## Performance evidence

Median time in milliseconds over nine alternating runs per implementation in Node 26.15.1. Both implementations received the same inputs. The baseline was the code at `348f7c1`.

| CPU work | Baseline | Branch | Output check |
| --- | ---: | ---: | --- |
| Produce foam and chart height arrays | 25.4 ms | 3.6 ms | All 1,262,144 values identical |
| Pack and JSON-serialize 1,200 snapshots | 68.8 ms | 38.7 ms | All 1,200 serialized frames identical |

The first measurement covers a 512 × 512 foam grid with four samples per texel and a 1,000 × 1,000 chart. Filling the open sea with its known height avoids most terrain lookups. The second uses a race with seed 55 and eight players on six crews, traffic set to six, and every second simulation step recorded for 80 seconds. The packer compares nested values at wire precision and reuses unchanged fields. This saves CPU time with the same network payload.

The timings describe only those two operations. Startup includes downloading and parsing models, compiling shaders and building the scene. Frame rate also depends on the GPU. Additional changes skip repeated paused solo renders, avoid updating distant hidden ships, upload only live effect data, reuse unchanged dockyard previews and limit chart redraws. The lower-resolution option affects the 3D view while text and controls retain their resolution. Measure those changes on hardware before claiming an FPS gain.

## Verification and remaining work

Both TypeScript checks and 107 automated tests passed, up from 96 tests at baseline. A separate simulated client exercised dockyard changes, launch, sailing, firing, chart, pause, display options, landing, boarding and return. A two-crew simulation covered chat, harbour, missing the final render frames and lobby payout. These checks used browser and renderer substitutes with the game code and models.

The Cloudflare Vite plugin could not open a loopback socket in the review environment on either revision. An offline Vite build of the client and a separate worker bundle passed. All 21 compressed models decompressed to the original files. Chromium could not launch here. Visual layout, actual WebGL performance, live voice and cross-device latency remain unverified.

## Recommended playtest before release

1. **Watch three fresh players sail solo without coaching.** Ask them to leave port, hit a moving target and bring one treasure home. Record the time to the first confirmed hit and each place they stop to ask for help. Ask what stopped a failed shot. If several players miss the same cue, simplify the competing prompts first.
2. **Run two crews on separate machines.** Have two gunners claim opposite rails, release push-to-talk during the permission prompt, then switch tabs during the payout. Verify the correct rail, silence on release and one payout each. Repeat a contested unload near the time limit. Test a real disconnect separately from a background tab.
3. **Check a small laptop and a high-density display.** At 1280 × 720 and a larger size, check the chart, pause panel, reload text, damage feedback and victory card for overlap. Compare frame times in the same harbour and broadside sequence at both resolution settings. Record the median and 95th percentile and look for stalls on the first shot or when a ship comes back into view.
4. **Run the normal Cloudflare build and preview** in an environment that allows local listeners. Confirm fresh and returning saves, invited crews, model loading and retry after a failed request. No deployment was performed.
