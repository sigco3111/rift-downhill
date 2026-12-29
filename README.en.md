# Rift Downhill

Downhill racing with contact: eight riders, three mountains, punches, tricks, turbo, shortcuts and a championship. Own WebGPU engine in TypeScript, shaded in WGSL, with every model built by code in Blender.

## Play

Play it at <https://rift.loreandlag.com>.

To run it here: a browser with WebGPU (current Chrome), Node 24, and Python 3 with Pillow 11.3 or later, which makes the lighter pictures at the first start.

```bash
npm install
```

```bash
npm start
```

The game opens at <http://localhost:5240>. A gamepad works too.

| Key | What it does |
| --- | --- |
| W / S | pedal / brake |
| A / D | steer; in the air it leans the bike and hardly changes the line |
| Shift | turbo (spends energy, earned with tricks and blows) |
| Space | hold to crouch, let go to jump (also over trees, rocks and barriers); held in the air it does tricks |
| Q / E | punch left / right; with F, a kick. Two good hits put a rival on the ground, a kick with turbo needs one |
| C | camera: close, helmet, far |
| R | back to the trail |
| Esc | pause |

Holding brake and steering slides the bike; letting go of the brake on the way out gives a push. Arrows at the top warn of a tight bend, red when you come in too fast. Start pedalling just before GO for a perfect start.

Fallen trees, rocks, blocks of ice and barriers lie across a part of the trail: jump them or take the gap, who runs into them falls. In four places on each mountain logs, boulders or snowballs come down from the wall as you approach. Red signs stand before both, and the screen says what is coming and which side is free.

Cheating is allowed: leave the trail and ride straight down through the woods, but the crowd puts its hands on its head and the screen says so. Options also has endless turbo, never fall and strong blows; with any of them on, the time does not count as a record.

## Play on a phone

Open the same address, iPhone with iOS 26 or later, Android with an up-to-date Chrome, and turn the phone on its side. The left thumb steers wherever it lands, pedalling is automatic, the buttons on the right are Jump, Turbo, Brake (drift), Hit and Kick; the last two find the side of the rival by themselves. The first visit asks for the graphics (later: Graphics in the menu); High and Ultra also fetch a sharper ground (`public/assets/m`). What a phone gets less of is in `src/core/lite.ts`; if the phone had to close the page, the next visit makes do with even less. On a computer `?phone` in the address shows the phone edition, `?pc` does the opposite.

## Play online

**Play online** in the menu lists the open rooms with their mountain, difficulty and riders (up to 8) and shows how many people are about. A room is open to everyone or private; both have a five-letter code and a link to send. One can join until the race starts, bots take the free places. Whoever opened the room picks the mountain and starts.

Everybody rides the bike as delivered and the cheats of the options are off. Esc opens a menu but the race goes on. Who loses the connection or hides the page gets a bot in the saddle and the bike back on return.

To try it on one computer, the rooms run beside the game, and guests without a screen fill them:

```bash
npm run rooms
```

```bash
node tools/guests.mjs CODE 3
```

How it works: every computer simulates its own bike 120 times a second and tells the room 20 times a second (`src/net/room.ts`, `src/game/race.ts`); the others carry on with the last orders heard and correct themselves softly. The computer of one player rides the bots, another takes over when that one leaves. The room (`server/worker.ts`, a Cloudflare Durable Object, one for each room and one for the list) holds the clock and passes on starts, blows, falls, gates and finishes, after checking that they can be true.

`node tools/net.mjs 3 40` runs whole rooms without a browser and measures how far the same bike is apart on two screens (`LAG=80`, `DROP=1`, `FULL=1`); `tools/online.mjs` does it with two real browsers.

### Publish

```bash
npx wrangler login
```

```bash
npm run deploy
```

This checks, builds and packs the game (`pipeline/small.py` makes the light edition in `public/assets/s` and the ground for phones in `public/assets/m`, `pipeline/pack.mjs` packs the data, `pipeline/pack.py` turns pictures into AVIF, `pipeline/stamp.mjs` gives every file a stamp so that browsers keep it; all but the first only touch `dist/`; the Python ones need Pillow 11.3 or later) and sends page and rooms to Cloudflare together. The first pack takes some minutes, later ones only do what changed.

Published at <https://rift.loreandlag.com>. The menu stands at once; a first race needs about 25 MB (the light edition). A computer then fetches the full pictures and shapes while one plays, about 75 MB more; a phone never does, but for a sharper ground on High and Ultra. Later visits load from the browser's own store.

## The mountains

| Mountain | What is on it |
| --- | --- |
| High Pines | gorges, a trestle bridge, a ledge above the valley, spruce woods and a village of log chalets |
| Red Canyon | slots between banded walls, a gap over a rift, a mine tunnel, rock arches and pillars |
| White Ridge | ice, seracs, a tunnel through the glacier, a crevasse and a village in the snow |

Each is some 3.8 km long with about 650 m of drop, cut into stretches with a shape of their own, with six tight hooks round a spur of rock that ask for the brakes, with five timing gates and shortcuts that leave the trail and come back to it. LoreAndLag.com is the main sponsor: start and finish, inflatable gates, boards, flags, tents, big boards outside the bends, the mouth of the mine and an airship above the crowd.

## Parts

| Folder | What is in it |
| --- | --- |
| `src/game` | physics of the bike (`bike.ts`), race and rivals (`race.ts`), body of the rider (`rig.ts`, `effects.ts`), falls (`limp.ts`), liveries (`kit.ts`), sponsors and signs (`signs.ts`), cameras |
| `src/render` | renderer: G-buffer, cascaded shadows, occlusion, indirect light, volumetric haze, reflections, TAA, motion blur |
| `src/world` | reads the mountains and answers height and kind of ground |
| `src/ui`, `src/audio` | pages, instruments and sound, all computed in real time |
| `pipeline` | makes the mountains, plants, props, rider and crowd in Blender |
| `tools` | pictures and tests in the browser |

### Mountains, trees and props

```bash
sh pipeline/build.sh serra canyon crista
```

`courses.py` describes each mountain (stretches, jumps, hooks), `world.py` carves it (trail, shortcuts, where obstacles lie, ledges and gullies in the walls) and `props.py` puts houses, rocks, boards and people on it. To rebuild the trees, first the pictures of twigs, then the trees:

```bash
sh pipeline/plants.sh
```

### Rider and bike

```bash
PART=jersey /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python pipeline/rider/human.py
```

```bash
PART=pants /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python pipeline/rider/human.py
```

```bash
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python pipeline/rider/build.py
```

The first two drape the cloth over the body (about two and a half minutes, they can run together; they need the MPFB add-on). The third puts everything together: `gear.py` models helmet, goggles and shoes; `wear.py` cuts the clothes into sewn panels and bakes relief, occlusion and gloss into `surface.webp`; the result is three levels of detail in `public/assets/rider`. `NOBAKE=1` skips the maps when only the shape has changed.

The body rides on the bike like a weight on springs (`Effects.hang`): it sinks on landing, stretches in the air and filters the rattle. `Rig.solve` turns that into the 40 bones. In a fall `limp.ts` lets body and bike go as points tied by joints that hit the ground and slide; then the rider runs back beside the bike and jumps on.

### Crowd

```bash
sh pipeline/people.sh
```

Eight people, women and men, from the same MakeHuman body: clothes draped as cloth, hair, caps, beanies and glasses, in four levels of detail. `people.wgsl` works out on the graphics card what each one does (folded arms, clapping, filming, ringing a bell, waving a flag, hands on the head) and `crowd.wgsl` gives each one colours and prints of their own.

## Check

```bash
node tools/shot.mjs tools/touch.mjs 874x402 "http://localhost:5240/?phone&hold=1"
```

plays the phone edition with fingers only, a whole race (`K=1`, `K=2`: the other mountains). `tools/webkit.swift` opens a page in the engine of Safari, runs a script in it and tells memory and errors (`swiftc -O tools/webkit.swift -o build/webkit`).

With the game running:

```bash
node tools/shot.mjs tools/keys.mjs 1280x800 "http://localhost:5240/?hold=1"
```

It plays with real key presses and checks start, turbo, blow, trick, fall, camera and pause. Other scripts of the same kind: `pace.mjs` (frames per second in real time), `end.mjs` (finish and championship), `tour.mjs` (pictures along a mountain), `rider.mjs` (the rider from close by), `poses.mjs` (all poses), `strip.mjs` (one movement frame by frame), `folk.mjs` (the crowd from close by), `cut.mjs` (bends and cuts). Three run without a browser, with `node --experimental-strip-types`: `human.mjs` rides like somebody at a keyboard and prints the place at each level (`WILD=1` never brakes, `DRIFT=1` slides, `FIGHT=1` strikes), `traps.mjs` runs into every obstacle, jumps it and takes its gap, and `cheat.mjs` measures what leaving the trail is worth. Pictures go to `shots/`.

Origins and licences: [CREDITS.md](CREDITS.md).

## Licence

The code is released under the [MIT licence](LICENSE): use it, copy it, modify it and ship it, including in commercial projects. Keep the licence notice in your copy. Third-party material and fonts keep their own licences, listed in [CREDITS.md](CREDITS.md).
