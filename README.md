# The Weather Gage

A small age-of-sail game. Pick a captain and a ship, sail between seven islands and three refitting ports, and collect six treasures. Finding all six wakes the Flying Dutchman. Sail alone, or crew up with friends and fight other crews over one treasure at a time.

## Run it

```
npm install
npm run dev        # http://localhost:5180
```

This runs the online part too, so you can try a race with two browser windows. `npm test` runs the rules in Node, `npm run typecheck` checks types, and `npm run preview` builds and serves exactly what gets deployed.

## Sail with friends

Choose **Sail with friends**, start a game and send the link, or the six-letter code. Up to eight players share up to six ships, at most four to a crew. Friends who open the link first choose: join a crew, or be captain of their own ship. **The race starts when everyone has pressed Ready.** Friends can also join a race that is already under way, in the same two ways.

- **One treasure at a time.** The first is sighted 45 to 60 seconds in, on an island nobody can guess, and everyone is told where. The next comes 30 to 45 seconds after that one is banked, never before. The first crew to bank three wins.
- **A golden beam is always on the treasure**: in its chest, on the ship that has it, or adrift. Whoever has it is ringed in gold on the chart. With it aboard a ship sails 14% slower, so a cutter drops from 14 knots to 12 and an empty brig, at 13, can run her down.
- **Unload at a port with a blue beam**: the two farthest from the island it came from take it, and the crew that has it picks which. Nobody is told which two until the treasure is aboard a ship, and then they are ringed in blue on everyone's chart. Stop alongside the pier and lie there for eight seconds. Leave early and it starts again.
- **You have to run it back.** Press F to open the chest, carry the treasure back to the pier and press B when your ship is alongside. If you swim with treasure, B only works close to your ship. If you are cut down on the way, it goes back to its chest. Until it is aboard, nobody can sail off with it.
- While the whole crew is ashore fetching the chest, the ship cannot be touched, for up to 45 seconds once it is open. A shipmate left aboard can be fought. After that you have six safe seconds from stepping back aboard.
- Everyone starts at Port Meridian. No gun fires for the first 15 seconds, so get clear of the pier.
- **Bank a treasure and you keep its power until the race ends**, even if you lose your ship. While it is only in your hold you can use it too, but it goes if the treasure does. Each power needs time before you can use it again: 30 seconds for powder kegs, the ram and a broadside of chain or heated shot, 42 for the horn and 48 for the Kraken Bell. In between, your guns fire round shot. The same waits apply when you sail alone.
- Board a ship and beat everyone aboard to take her cargo. Sink her and it floats: sail over it. After 90 seconds adrift it goes back to its chest.
- With three minutes left the Flying Dutchman arrives. She is worth one treasure.
- At twenty minutes the crew with the most treasures wins, then the most gold won.
- **Gold**: each ship has one chest, starting at 1,000. Everything the crew wins goes into it, and only the captain spends it, before the race or at any port. The captain is whoever started the crew, and if they leave, the next to have joined takes over. A cutter is free, a brig 350, a frigate 600, a man-o'-war 800. What is left buys upgrades, at 80, 180 and 340 gold for the three levels of each. Nobody can afford them all at the start: a cutter begins with 7 of the 12 levels at most, a man-o'-war with 2. Repairs at a port come out of the same chest. Upgrades last for that race. When it ends, everyone is paid a share into their own purse, which is for the Stores.
- **Bigger ships hit harder.** Each ball from a player's cutter does 10 damage, from a brig 13, from a frigate 16 and from a man-o'-war 20, and tears rigging in the same proportion. A perfect broadside does 30, 65, 128 or 280. They reload in 3.4, 3.9, 4.6 and 5.7 seconds, and round shot carries about 260, 310, 365 and 415 metres. Speeds are 14, 13, 12 and 10 knots, and the big ships sail nearly as close to the wind as a cutter.
- **Wounds take time.** A captain who is hurt starts to recover 20 seconds after the last wound.
- **Beating a ship pays by her size.** Sink another player and she leaves 105 gold (cutter), 195 (brig), 390 (frigate) or 780 (man-o'-war) in floating crates, plus a fifth of what was in her chest. Computer ships leave 140 to 520, and boarding pays 1.6 times as much as sinking. The label over a ship shows what she is worth. Crates are labelled, marked on the chart, and yours if you sail over them within two minutes.
- Lose your ship and you start again 20 seconds later at the edge of the chart, far from the other crews.
- **Players and computer ships**: a player's ship flies long pennants in the crew's colour, with the player's name on a coloured plate. Everything else is the computer's, marked "Computer", and small and grey on the chart. The host picks how many there are. They never go for the treasure and they keep apart from each other. Some run from you, some mind their own business, and some pirates come after you. Only one at a time does, and there is a rest before the next. Attack any of them and she shoots back. Each treasure brings one guard ship, whose captain comes ashore to defend the chest, and the Dutchman hunts everyone.
- If your connection drops, your place is kept for 45 seconds.

**Voice**: turn the microphone on in the crew list or with N. You hear your crew anywhere, and other players within about 150 metres, louder as they get closer. **Chat**: Enter, then Tab to switch between everyone and your crew.

## Ports

Port Meridian is home. Three more ports do the same work on your ship: **Careen Cay** in the west, **Lantern Rock** in the north and **Heron Stilts** in the east. They have a blue anchor on the chart and a blue mark on the compass. Stop near the pier and press H to repair, buy upgrades or change ship. An old ship trades in for the price she cost, less any repairs she needs.

**Damage lasts.** A hull does not mend by itself. Repairs at a port cost one gold for every two points of hull, are done at once, and wait until the guns have been quiet for ten seconds. If you cannot pay for all of it, you get what your gold buys. At sea, the pump mends the hull very slowly, about 12% of it a minute, and only up to three quarters. It is mostly for putting out fires. Rigging mends by itself after ten quiet seconds.

## Stores

Gold and experience open 42 things in the dockyard's Stores: hats, coats, blades, pets, sailcloth, figureheads, gun smoke and lantern light, which are only for show, and small helpers, of which you carry one for yourself and one for the ship. The host can switch the helpers off for a race. Gold, rank and unlocks are kept in your browser, so they are not safe from someone who edits them.

## Controls

| Key | Action |
| --- | --- |
| A / D | Steer |
| W / S | More or less sail |
| Q / E | Haul the yards (manual sailing) |
| T | Switch between assisted and manual sailing |
| F | Take or leave the helm |
| G | Take or leave the guns |
| L | Step onto the deck from any post, including at a pier |
| P | Take or leave the pump to put out fires and mend the hull |
| Mouse, click or Space | Aim and fire (at the guns) |
| Hold Shift at the guns | Follow one ball from your broadside. Release to return to the sight |
| 1 / 2 / 3 | Round shot, or one broadside of chain or heated shot |
| Z / X / C | Horn of Zephyrs, powder keg, Kraken Bell |
| Y | Throw grapnels at a ship alongside |
| B | Drop anchor |
| V | Zoom in, and again to zoom out. Holding the right mouse button works too, at the wheel or the guns |
| M | Open or close the chart |
| H | Harbour office or shipyard, at any port |
| Enter | Chat (with friends) |
| N | Microphone (with friends) |
| Esc | Pause or resume. With friends the sea carries on, and you can mute people here |

Switch directly between posts with F, G and P. Press the same key again or press L to return to the deck. With friends aboard, one steers while others fire. Two can man the guns, one on each side. Alone at the guns, you have both sides. Leave the helm mid-turn and the rudder holds its exact angle while you walk the deck, fire the guns or work the pump.

**At the wheel**, the bow responds quickly and the stern swings out. The camera stays level and keeps the same distance and field of view through turns unless you zoom. You can see the wider white trail on the outside of the turn. Release A or D while still at the helm to centre the wheel.

**At the guns**, the sight names the active side, counts down the reload and tells you which way to aim if you reach the limit. A short tally shows hull and rigging hits. A ball can hit both. Hold Shift while firing or while the ball is in flight to watch where it lands. The battle carries on in real time. The view returns just after impact, with your previous aim intact. If the browser blocks mouse capture, drag to aim and click to fire.

**On the chart**, blue squares mark the ends of piers and the wind arrow points downwind. A teal arrow shows your captain ashore or in the water. Follow the compass back to the pier with treasure. If you swim, get alongside your ship before pressing B to climb aboard with it.

**In the pause menu**, open the controls guide, disable **Camera shake and recoil** to soften gunfire and impacts, or choose **Lower 3D resolution** to ease the load on your computer. The chart and text stay sharp. The game remembers both settings. Leaving the window pauses solo play.

### On foot

Press L to walk the deck. To go ashore, head for the rail and jump onto a pier or swim to the beach. Your cutlass and your gun are out whenever you are on foot, and put away when you take a post. Pick a pistol or a sniper rifle under Character before you sail.

| Key | Action |
| --- | --- |
| W A S D, Shift, Space | Walk, run, jump. In the water: swim, swim faster |
| Click or E | Swing the cutlass |
| R or right mouse | Fire the pistol: one shot, 30 metres, then a 7 second reload |
| V or hold right mouse | Toggle the rifle scope with V or hold right mouse to aim. Click or press R to fire |
| Wheel while aiming | Adjust the rifle scope from 4× to 12×. It starts at 8× |
| F | Open a chest ashore |
| B | Return to your ship from the pier, water or another deck |

- Walk into the wooden ladder on the stern side of the mainmast and keep moving to climb to the **crow’s nest**. Let go to hold a rung. After a pause, W goes up and S goes down. At the top you can move around, look out to sea or shoot with your equipped weapon. Walk through the gap in the rail to descend. You need both hands on the ladder, and other captains can shoot back. For pistol shots to or from the rigging, the 30 m limit is measured horizontally.
- **Jump from the crow’s nest** with Space. Push off in your movement direction or look where you want to go. Hold Shift for extra distance and steer in the air with W A S D. Water landings are safe. Landing on any ship costs 12–35 HP depending on the drop, leaving at least 1 HP.
- **Boarding** works best alongside another ship at a similar speed. Within 10 metres, press Y to throw grapnels. The compass points to the other rail while the lines pull you closer. Hold Shift as you run toward it and press Space near your own rail. A running jump covers about 9 metres and rises about 2. You keep your momentum in the air and can steer the jump. If her deck is higher than yours, you catch her side and climb. Beat her captain and she strikes her colours, and leaves 1.6 times as much gold as if you had sunk her. Merchants run, so slow them with chain shot first.
- **Sniping** from the crow’s nest, deck or shore gives you 250 metres of range along the line of sight, including the drop from the mast. The rifle reloads in 6 seconds, or 4.8 with the Dry Powder Flask. The dot turns red when you have a clear shot at an enemy captain. A white X confirms a body hit (50 damage) and a gold X confirms a headshot (85 damage). Hulls, masts and rocks stop the ball. Sails let it through. If a captain falls with nobody else aboard, the ship is lost. A computer's ship taken this way leaves her usual gold, without the extra for boarding. Computer captains do not snipe.
- **Overboard**: miss, or jump the rail, and you are in the water. B brings you back aboard. With treasure you must swim alongside first. You can also swim to a beach. A ship with nobody left aboard stops and waits. You cannot fight while swimming, and swimmers do not defend the hold.
- **Ashore**: if an island's guard ship is still afloat, her captain guards the chest. Sink the ship first and the chest is free.
- **Losing**: if nobody in your crew is left standing, the ship is lost. You are 15% poorer (8% in a race) and start again in a new ship of the same size at the edge of the chart, with your upgrades. Treasure you were carrying in a race is taken, or left floating. If a shipmate is still standing, you are back on your feet in 10 seconds.

The gold dot at the stern of the sailing dial shows which way you are steering. In manual sailing, turn the yards with Q and E until they lie under the gold marks on the dial. Good trim is faster than the assisted crew. Pointing into the red wedge stops the ship.

## Layout

- `src/shared`: the rules. A fixed 30 Hz simulation with no browser code.
- `src/client`: rendering, input, sound and menus. It sends inputs and draws snapshots.
- `blender`: Python scripts that build every model. `npm run assets` rebuilds them (needs Blender 5); add `-- ships`, `captains`, `props` or `islands` to rebuild one group. Editable scenes are saved in `blender/scenes`.
- `src/shared/room.ts`: one online game: who is in it, chat, crews and the race. It knows nothing about Cloudflare, so the tests run whole games in Node.
- `worker`: the Cloudflare part. Each invite code is one Durable Object holding one room.

## Put it online

It runs on Cloudflare Workers, and the free plan is enough to play with friends.

```
npx cf auth login      # once, opens your browser
npm run deploy:check   # builds and checks, uploads nothing
npm run deploy         # publishes, and prints the address
```

Anyone with the address can open the game and start their own. A race can only be joined with its code. The free plan covers roughly 14 full races a day with eight players, or about 55 with two. After that, online games stop until midnight UTC, and sailing alone still works.

Change `name` in `cloudflare.config.ts` to change the address.

### Voice behind strict firewalls

Voice goes straight from player to player, so players' devices learn each other's internet addresses. Some office, school and mobile networks block that. Everything else in the game still works there. To relay voice instead:

1. In the Cloudflare dashboard, create a TURN key under Realtime.
2. Put it in a file called `.env.production` (already ignored by git): `TURN_KEY_ID=...` and `TURN_KEY_API_TOKEN=...`
3. Set `VOICE_RELAY` to `true` in `cloudflare.config.ts`, then run `npm run typecheck && npx cf deploy --secrets-file .env.production`.

The relay is free up to 1,000 GB a month, then $0.05 per GB.
