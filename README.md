# Whirlpool Expedition

A 3D puzzle-adventure game in WebGL 2: walk around three small planets, collect 3 ship parts, climb a volcano and ride its geyser between planets, solve a pipe puzzle, a rune-dial puzzle and a secret lamp puzzle, mine Arterium ore for an alien pet, repair the crashed ship and escape. Your best times go on a speedrun leaderboard.


## Github Link: https://github.com/Huru-102/CMPSC-457-Final-Project-Whirlpool-Expedition
## How to run
ES modules don't load from `file://`, so serve the project root with a local server and open `prototype/index.html`:

```bash
cd CMPSC-457-Final-Project-Whirlpool-Expedition
python -m http.server 8001
```

Then open [http://127.0.0.1:8001/prototype/index.html](http://127.0.0.1:8001/prototype/index.html).

Alternatively, use VS Code's **Live Server** extension and right-click `prototype/index.html` → **Open with Live Server**.

It uses the shared `../initShaders.js.download` and `../MVnew.js.download` from the repo root.

## Controls
| Input | Action |
|---|---|
| W / S | walk forward / back |
| Space | jump |
| A / D | turn (eases in; adjust with the **Turn speed** slider) |
| E, click on canvas, or *Interact* button | install parts / launch (near the ship), mine ore, enter the shop, close popups |
| P or *Camera* button | toggle ortho / perspective |
| Q | put away / take out the pickaxe |
| H | cycle your headwear: top hat → bow → nothing |
| Click an item in the inventory bar | equip / unequip it (pickaxe, hat, bow); equipped items have a gold outline |
| V or *View* button | switch between the follow camera and the 2nd-person **front view** (camera in front of the astronaut, looking back at it) |
| Mouse wheel or Zoom slider | zoom |
| R or *Reset* button | restart |
| **Settings** button (bottom left) | show / hide this controls panel |

Parts are picked up automatically when you walk into them. The Scanner in the HUD shows the distance to the nearest part.

## Files
| File | What it does |
|---|---|
| `index.html` | GLSL ES 3.0 shaders (per-pixel Blinn-Phong, texture, emissive, point mode) + HUD |
| `main.js` | setup, input key map, `requestAnimationFrame` loop, draw order |
| `renderer.js` | uniforms, materials, `draw()`, `MatrixStack`, `surfaceFrame()` (places objects on the sphere) |
| `geometry.js` | our own vertex data: tetrahedron-subdivision sphere, cube, 3D star, starfield points, procedural textures |
| `player.js` | movement on the sphere (direction vector from planet center) + hierarchical astronaut with walk cycle |
| `camera.js` | smoothed `lookAt` follow camera, `ortho` / `perspective` |
| `gameplay.js` | game state, parts, rocks, collision, ship repair + escape sequence, drawing the world |
| `ui.js` | HTML overlay and popups |
| `collision.js` | bounding shapes for obstacles (oval / box footprints, straight / cone / dome profiles) and the tests the player runs against them |
| `quest.js` | side quest: pickaxe, Arterium Mine, quest popup, shop, pet that follows you |
| `items.js` | hierarchical models: pickaxe, ore crystals, alien pet, shop, cave hill, mine cart, lanterns, cloud platforms, ship parts |
| `intro.js` | title screen, opening cutscene (meteor strike + crash), narrator voice, siren and crash sounds |
| `runes.js` | Planet 2 rune-dial puzzle and rune tablets |
| `secret.js` | Planet 3 Glorp Grotto: lamp puzzle, secret-ending cutscene, "Zeep Glorp" sound |
| `signs.js` | travel banners ("TO PLANET 2 ...") near each way to another planet |
| `leaderboard.js` | speedrun leaderboard: top 10 times per ending, saved in the browser |

## Where each requirement shows up
1. **Own 3D vertex data**: `geometry.js` (sphere, cube, star, starfield)
2. **Translate / rotate / scale**: everywhere; e.g. rocks, spinning stars, the ship's crash tilt and lift-off
3. **lookAt + ortho/perspective**: `camera.js`
4. **Interaction**: keyboard, mouse click/wheel, buttons, slider
5. **Animation with requestAnimationFrame**: `main.js` loop; walk cycle, bobbing items, orbiting sun, launch
6. **Lighting**: orbiting sun is a point light; per-fragment Blinn-Phong with materials + emissive

Advanced features already in, at a basic level:
- **Hierarchical modeling**: astronaut (torso → head/arms/legs → boots) and ship (hull → wings/engine → flame) using `MatrixStack`
- **Texture mapping**: image textures wrapped around the planets, the sun and the 3D sky sphere (u, v from longitude and latitude), plus canvas-generated textures (rock, hull panels, shop sign, runes) uploaded with `gl.texImage2D`
- Bonus: **collision detection** with bounding shapes matched to each drawn object (see *Controls & collision polish* below) and **procedural content** (starfield, rock placement, textures)

## Debugging
Open the browser console: `whirlpool.game`, `whirlpool.player`, `whirlpool.camera` show live state.


## Custom texture images
1. Put the image in `prototype/textures/` (png or jpg, any size; e.g. 512x256 or 1024x512 for the planet).
2. In `main.js`, set its path in `TEXTURE_FILES`, e.g. `planet: 'textures/planet.jpg'`.
3. Reload. Leave a value as `null` to keep the generated texture.

Notes:
- The image loads asynchronously (`loadImageTexture` in `geometry.js`). The generated texture shows until it arrives, and stays if the file is missing (a warning appears in the console).
- Run through a local server (Live Server); browsers block images loaded from `file://` into WebGL.
- The planet image wraps around once horizontally (like a world map). Make the left and right edges match to hide the seam.
- The hull image is applied to every face of the ship's boxes and is tinted by the repair color (scorched → gray). The rock image repeats 2x2 and is tinted slightly purple-gray.
- The material's `diffuse` color multiplies the texture: use `[1, 1, 1]` to show an image in its true colors.

## Two planets + volcano parkour
- **Planet 1** (green, where you crash) has the ship, the cave with the pipe puzzle, and a **volcano**.
- **Planet 2** ( purple and teal) has the rune temple, the Arterium Mine and a ship part.
- **Planet 3** (red) has the castle portal, the Alien Pets shop and the hidden Glorp Grotto.
- To get to Kelpra: jump (**Space**) up the 5 floating platforms that spiral around the volcano (blue → orange as they get higher), then jump onto the glowing crust at the top. The geyser erupts and launches you along a curved path to Kelpra.
- To get back: step into the glowing **steam vent** on Kelpra (near where you land). It drops you right next to the ship.

How it works (mostly `gameplay.js` + `player.js`):
- Each planet has its own `center` and `radius` (`PLANETS` in `gameplay.js`). The player stores which planet they're on, a direction `up` from its center, and a height `h` above the ground.
- **Jumping / gravity:** `h` and a vertical speed `vh` are updated every frame; gravity pulls along `-up`. Max jump height is ~1.5; platforms are 0.8 apart vertically.
- **Landing:** each frame we look for the highest platform under the player whose top we were above last frame; if we fall through it, we snap onto it. Otherwise the ground is the floor.
- **Coyote time:** you can still jump for 0.12 s after running off an edge (makes it feel fair).
- **Blob shadow** under the player shows where you'll land; near the volcano the camera drops lower and further back so heights are easier to read.
- **Volcano collision:** a cone obstacle whose radius shrinks with height, so you can't walk through it but can jump over the top.
- **Flight:** a quadratic Bézier curve from the launch point to the landing point, with the player spinning along it and a steam trail.
- **Steam particles:** small puffs that rise, slow down and shrink (procedural content).

Tuning knobs: `GRAVITY`, `JUMP_SPEED`, `COYOTE_TIME` in `player.js`; `VOLCANO`, the `tops` list and `ring` in `makePlatforms()` in `gameplay.js`; planet positions/sizes in `PLANETS`. Custom image for the second planet: `planet2` in `TEXTURE_FILES` (`main.js`).

## Side quest: Arterium Mine + alien pet shop
1. **Pickaxe:** a glowing pickaxe lies on Planet 2, a short walk from where you land. Walk into it to pick it up; the astronaut then carries it in the right hand.
2. **Cave:** the rocky hill with the timber-framed entrance on Planet 2 is the **Arterium Mine**. Walk into the entrance. The first time, a **QUEST!** popup appears: collect 10 Arterium ore and head to the shop on the 3rd planet.
3. **Mining:** stand next to a glowing pink crystal and press **E** to swing the pickaxe (it must be equipped: **Q**). There are 12 crystals; you need 10. All crystals grow back every time you enter the mine. Step on the glowing pad by the entrance to leave.
4. **Shop:** on Planet 3, near where you land, is the **Alien Pets** shop. Press **E** at the door:
   - **Alien Pet** (10 Arterium): Glorp, a one-eyed green blob, then hops along at your right side on every planet, with a Minecraft-style nametag above it. (The nametag is an HTML label; `updatePetNametag` in `main.js` projects the point above the pet with projection × view and divides by w to find its screen position.)
   - **Space Top Hat** and **Pink Bow** (1 Arterium each): worn on the helmet, one at a time. Owned items show **Equip / Unequip** in the shop; you can also press **H** or click them in the inventory bar.

How it works:
- `quest.js` has the quest logic; `items.js` has the hierarchical models (pickaxe, ore crystals, pet, shop, cave hill, mine cart, lanterns, cloud platforms).
- The mine is a 4th entry in `PLANETS`: a huge sphere (radius 40) far below the others, so its floor is almost flat and the normal walking, jumping and collision code works inside it. Going in/out fades the screen and moves the player there.
- In the mine there are no stars and a warm "headlamp" point light follows the player (the second light in the shader).
- While a popup is open the game is paused; **E** or a button closes it.
- The pickaxe is a child of the astronaut's right hand in the matrix stack, so it moves with the arm; mining plays a swing animation and bursts pink ore particles. The hat and bow are children of the head.
- Shop items are listed in `SHOP_ITEMS` in `quest.js` (name, icon, price), so adding another cosmetic is one entry plus a draw function in `items.js`.
- The shop sign text is drawn on a 2D canvas and uploaded as a texture (`makeTextTexture` in `geometry.js`).
- The volcano steps are now puffy clouds: clusters of flattened spheres that slowly swirl, with smoke wisps drifting off them. Collision is unchanged (same landing height and size).

## Inventory bar
How it works:
- html and css to make an inventory box at the center bottom of the canvas, that is linked to existing item collection, that will put the text of the name of the item in an open slot.

## cave puzzle
How it works:
- game phase switched to a new phase called "cavePhase" that is activated when you enter the cave. Upon approaching the cave entrance made by existing rock textures, the screen
- fades out using html and then appears a zoom locked viewing a wall with tiles on it to which I uploaded some pipe textures. Upon entering the cave you cannot leave until the puzzle is complete. When you interact with the the tiles on the wall, only a select few pipe textures are circulated through requiring a bit more effort in completing the puzzle, and it gives the appearence of rotating blocks. The winning puzzle combinations are preset and then matched against so when each of the tiles match a specific winning puzzle combination, the red blocks on the sides turn from red to green symbolizing the completed puzzle. Upon exiting you can pick up the fuel which is needed later on to escape. Upon leaving the cave you cannot re-enter. This is done by adding the position of the cave's entrance to the existing collision. 

## audio
How it works: 
- importing mp3 files using js .play() and putting specific audios to be played at specific points of the game such as at collecting items or escaping the planet.

## Time elapsed stopwatch
How is works:
- tracking time as soon as loading is complete and presented using html and css on the top right of the canvas, and once you escape the ongoing time recording stops and then it outputs how long it took for the user to escape, in seconds. 

## Controls & collision polish (grader feedback: turning too sensitive, hitboxes off)

**Turning:** top turn speed lowered from 2.6 to 1.7 rad/s, and it now eases in and out (`TURN_ACCEL` in `player.js`), so tapping A/D nudges you about 10 degrees instead of snapping. A **Turn speed** slider (0.8 - 2.6) in the controls panel changes it live.

**Hitboxes** (`collision.js`): every obstacle is described in the same frame its draw code uses: a footprint (oval or rectangle, turned the same way as the mesh) plus a height profile (straight walls, cone, or dome). Sizes were measured from the draw code:

| Object | Shape | Before |
|---|---|---|
| Rocks | oval dome, turned with the rock's `spin` | circle 1.0 x size, taller than drawn |
| Ship | box along the hull, widens when the wings go on | circle 1.3 |
| Volcano | cone 1.79 -> 0.87 | cone 1.7 -> 0.8 |
| Planet 1 cave + entrance | domes 3.1 / 2.0 | cone; entrance added again every frame after the puzzle |
| Temple / castle | square pyramids, 3.2 tall | temple a 2.5 tall cone, castle had none |
| Vent pedestals | tapered boxes 0.45 tall (walk up onto them) | circle 1.0 |
| Cave hill, shop, mine walls, cart | dome / box / turned domes / box | circles |

**Standing and jumping:** you stand on an obstacle's real surface height where you are (a rock's top is round, not a flat disc at a guessed height). Things lower than 0.3 are stepped over, gentle slopes walked up, walls block. The body radius is 0.3 for bumping; feet reach 0.12 past a platform's edge so near-edge landings count. The temple-roof platform now sits on the pyramid's tip.

**Collecting:** ship parts are picked up when you're within 0.95 of them along the ground and lower than 1.3 (touching the star), instead of a 3D distance that missed when you jumped next to them.


## Secret ending: the Glorp Grotto (Planet 3)

`secret.js`. About 10 units from where you land on Planet 3 there's a dark cave with eyes blinking in its doorway. **Walk into the doorway** to enter the cave room. It's pitch dark except for your helmet lamp and whatever crystal lamps are on, eyes blink all around the walls. Inside stand **4 switches** wired by glowing cables to **4 crystal lamps**. Each switch flips its own lamp and the lamps next to it (a "lights out" puzzle; the cables show the wiring). Two lamps start lit. Light all four (answer: switches 2, 3, 4). The glowing pad by the tunnel takes you back outside.

The room is built on the far side of the mine's big sphere (same trick as the Arterium Mine), so it uses the normal walking, collision (`collision.js` shapes for the walls, lamps and switches) and camera code. The mine's own logic skips itself while you're in the room (`game.secret.inRoom`).

Lighting the last lamp starts a cutscene (about 17 s; **E** skips it):
1. Everything goes dark.
2. Then the crystals flicker on one by one... the cave is **full of Glorps** (rows on rock ledges, plus the Elder Glorp in a top hat). They turn to look at you, hop, and chant; then a tractor beam lifts you up.
   A "Zeep Glorp!" sound loops the whole time you're inside the cave and fades out as the shot cuts outside. It only plays after the puzzle is solved.
3. Outside: a Glorp flying saucer (spinning hull, blinking rim lights, a Glorp pilot under a glass dome) beams you aboard and flies off.
4. A **Secret Ending** screen with your time and *Play again*.

How it's built:
- A state machine on `game.secret.t` (seconds since solving) drives the shots, messages and fades.
- `camera.js` accepts scripted shots (`target.eye` / `target.at`, forced perspective).
- The cave interior is drawn on the far side of the mine's big sphere: the same trick as the Arterium Mine.
- The Glorp crowd and the saucer are hierarchical models built with the matrix stack.
- The beams and the glass dome use additive blending (`gl.blendFunc(gl.ONE, gl.ONE)`).
- Lighting: the darkness-to-crystals reveal dims ambient light (`renderer.ambientScale`) and fades the light colors up (`renderer.setLightColor`).
- The lamps also cast real light on the cave through the second point light. Fix: that light (`uLightPos2` / `uLightColor2`) was in the shader, but its uniform locations were never looked up, so it never turned on. Hunter's temple door glow and the mine headlamp now work too.

## Title screen, opening cutscene and narrator

`intro.js`. The game now opens on a **title screen** (the camera slowly orbits Planet 1 behind it): **PLAY**, *Narrator voice: ON/OFF*, *Play without intro* (Enter also plays). A **Leaderboard** button shows the fastest times (see *Speedrun leaderboard*). **PLAY** starts a ~22 s cutscene, with letterbox bars and subtitles. **Esc / E / Space** or the *Skip intro* button skips it.
1. Your ship cruises toward the Whirlpool system (chase camera alongside it).
2. Meteors streak past, one hits: fireball, red alarm, shaking. The **fuel cell, thruster core and wing panel** are torn off and tumble away toward the other planets.
3. Trailing smoke, the ship spirals down; a camera on the ground watches it crash on Planet 1: dust burst, white flash, camera shake. It's now the wreck you play with.
4. You jump out of the cockpit, and the camera glides into the normal game view. The timer starts then.

The **narrator** is the browser's built-in text-to-speech (`speechSynthesis`, an English voice at a slightly lower pitch), one short line per shot, with matching subtitles. The ship flies along a quadratic **Bezier curve**; its frame is built from the curve's tangent (`frameAt`), and `drawShip` draws the same hierarchical ship model there (`game.intro.ship`), first intact with its engine flame, then without its parts. Meteors, the fireball and the engine fire use additive blending. R and *Play again* skip the title and intro.

## Planet 2 puzzle: the Rune Dials

`runes.js`. The temple door to Planet 3 is now **sealed** (dull stone, no glow) until you solve this.
- Three stone **dials** stand against the temple's left wall, labelled I, II, III. Walk up and press **E** for a **close-up view**: an orthographic camera (`camera.js`: `target.ortho`) looks straight at the dials, so they read like a flat 2D panel. The three are drawn parallel (`frameAt` with the middle dial's up/facing) instead of leaning apart with the planet's curve. **Click** a dial (or press **↑ / E / Space**) to turn it to the next of six runes (Sun, Moon, Star, Wave, Spiral, Eye), **↓** turns it back, **← →** or **1–3** pick a dial, **Esc** / *Step away* leaves. Clicks are matched to dials by projecting each dial's center and rim to the screen every frame (`updateDialScreen` in `main.js`). The wheel spins about its own axis as it turns (`rotateZ` inside the dial's frame).
- Three rune **tablets** are hidden around Planet 2. Walking up to tablet I tells you the rune for dial I, and so on. The dial prompt lists the runes you've found so far.
- The answer is random each game, and no dial starts on its answer. Set all three to match and the runes blaze, the gems on top turn green, and the door starts glowing (its light in `main.js` too). Touch it to go to Planet 3.
- The runes are drawn on 2D canvases and uploaded as textures. Touching the sealed door says what to do, and so does the travel banner near the temple.

## Travel banners, ship parts and the temple door

- **Travel banners** (`signs.js`, shown by `ui.js`): walk up to the volcano, a steam vent or the temple and a banner pops up at the top of the screen: "TO PLANET 2: climb the volcano and ride the geyser", "BACK TO PLANET 1: step on the steam vent", "TO PLANET 3: touch the glowing door of the temple". Each one shows within a set distance (along the ground) of that object, and it moves down below the message box when a message is showing.
- **Ship parts** (`drawShipPart` in `items.js`): the three pickups are now real-looking hardware built from simple meshes instead of glowing stars: a fuel canister with a glowing fuel band, a thruster with cooling fins, a nozzle and a glowing core, and a swept wing panel with a glowing stripe. Each hovers, turns slowly and has a soft glow on the ground under it so it's still easy to spot.
- **Temple door**: it now triggers within 2.1 of the door, measured along the ground. The old check was a 1.5 straight-line distance, and with the temple's hitbox you could only reach it from a narrow spot. A bot walking at the temple from 16 directions now triggers it from the whole front and right side, but not from the back.

## Settings button
- The controls panel is hidden by default. The **Settings** button in the bottom-left corner shows and hides it (`ui.js`). The button gives the keyboard back to the game after a click, so Space still jumps.

## Planet 3 temple portal back to Planet 2
- The castle (temple) on Planet 3 has a glowing portal door. Walk into it and you fly back to Planet 2 along the same kind of Bezier arc the vents use (phase `portalToB` in `gameplay.js`). Only the door wall triggers it, not the other sides. A travel banner near it says "BACK TO PLANET 2".

## 3D sky sphere
The background used to be a flat image behind the canvas, so it didn't move when the camera turned. Now it's part of the 3D scene (`drawSky` in `main.js`):
- The galaxy image is mapped onto the inside of a huge sphere (radius 400) drawn around the camera, with star points in front of it.
- **Rotation-only view matrix:** the sky uses a copy of the camera's view matrix with the translation removed, so it turns with the camera but you can never get closer to it, like real stars. It has its own perspective projection, so it works with both the ortho and perspective game cameras.
- It's drawn first with depth writes off, then the depth buffer is cleared, so the game world always draws in front of it.
- `material({ unlit: true })` turns lighting off for it (`uUnlit` in the shader), so the image shows as it is. It fades to dark near the poles, where an image wrapped on a sphere pinches into streaks, and uses mirrored-repeat wrapping to hide the seam.
- Indoors (the mine and the Glorp room) there's no sky.
- The image is `sky` in `TEXTURE_FILES` (`main.js`). File names are case-sensitive on GitHub Pages, Mac and Linux: the path must match the file exactly (`Galaxy_Background.png`).

## Textured sun
- The sun is texture-mapped with a solar surface image (`textures/sun.png`), pixelated (96x48 blocks, 48 colors) and recolored orange to yellow to match the game's low-poly look. It turns slowly on its axis.
- The light sits at the sun's center, so its surface gets no diffuse light. It gets its color from a full-strength ambient term times the texture, plus a small emissive glow. The sun is still the main point light for everything else.

## Volcano summit
- The crust on top of the volcano is now round (a short cylinder with a flattened-sphere lid) instead of a square slab, matching the volcano's round top and the round area you stand on. Reaching it says "The volcano rumbles... the geyser erupts!"

## Speedrun leaderboard
`leaderboard.js`. Two boards: **Fastest escapes** (the normal ending) and **Fastest secret endings** (the Glorp ending).
- The time is the in-game stopwatch (`game.totalTime`), which starts when you get control after the intro and stops when the run ends.
- At the end of a run, the win screen shows your time. If it makes the top 10, type a name and press Enter or *Save*; the board then shows with your row highlighted ("You're #3"). The title screen's **Leaderboard** button shows both boards.
- Times are saved in the browser's `localStorage`, so each browser has its own board (a shared online board would need a server). Names are escaped before they're shown, and typing a name doesn't trigger game keys (R doesn't reset).

## Cleanup and optimization
- Removed unused code (an old starfield helper, unused constants and functions, leftover uniforms) and fixed the fade screen in the secret ending.
- The mine is only drawn when you're inside it (`game.viewPlanet`), which cut draw calls per frame from about 389 to about 267.
- Unused image files are listed for manual deletion instead of deleted automatically.

## favicon icon
- added to browser tab implemented using a simple line of html to make the tab browser look more polished

AI USAGE
-----------------
AI was used in the creation of the readme as well as comments.

---------------------------------------------------------------------------------------------------------
Ozge Ak
CMPSC 457 Final Project: Whirlpool Expedition

Code comments
I used AI to help write the comments in each file at the time I committed it:
main.js: comments written with AI on November 9, November 14 and December 3, 2026
index.html: comments written with AI on November 9, November 14, November 19 and December 3, 2026
camera.js: comments written with AI on November 9, November 14 and December 3, 2026
geometry.js: comments written with AI on November 9, November 14 and December 3, 2026
renderer.js: comments written with AI on November 9 and November 14, 2026
player.js: comments written with AI on November 9, November 14 and December 3, 2026
ui.js: comments written with AI on November 9, November 14 and December 3, 2026
gameplay.js: comments written with AI on November 9, November 14 and December 3, 2026
items.js: comments written with AI on December 3, 2026
quest.js: comments written with AI on December 3, 2026

README
I used AI to help write the README:
First version: the week of November 16, 2026 
Updated: November 30, 2026
Updated: December 7, 2026
Updated: December 10, 2026

Diagram
I used AI to make a diagram of our game on December 5, 2026. This is in our final report.

AI was used in bug fixing converting canvas click coordinates to normalized device coordinates
AI was used in the creation of lamps (crystal pylons)

Tool used
All of the AI use above was done with Claude.

-----------------------------------------------------------------------------------------
Hunter Ruch's AI log
CMPSC 457 Final Project: Whirlpool Expedition

note: I try not to directly copy almost any code. I’ll mostly use it for logical assistance much like you’d do with stack overflow.

Code analysis: 
Used Ai to figure out what portions of the code I had to use or interact with in order to implement changes. This was mostly important whenever there was large additions made by my team members that I needed broken down in standard terms.

Vertices and other coordinates:
Often I’d consult ai for placing the vertices for more complicated shapes. From there I’d have a baseline to tweak to my liking. Typical trial and error was far too time consuming a process for steady development.

Sound:
Had it explain how best to implement the background music given the current status of the program (Fairly late into development)

Fade to black and camera transition help:
Used ai to help me understand and implement the process used for the planet 2 to 3 transition, as I was confident in my ability to implement those actions in a timely manner.

Tool used
All of the AI use above was done with gemini 3.1 pro on psuai studio.

---------------------------------------------------------------------------------
Nora Taiel's AI Log
CMPSC 457 Final Project: Whirlpool Expedition

Date- 11/25/2026
Tool - AI Gemeni
What I asked- Get my click coordinate conversion to clip coordinates to more accurately change textures on the selected tile, and not the ones around it.

What I used and how I changed it- I initially simply converted mouse clicks to clip coordinates, but was having trouble accurately giving the correct location of the tiles upon being clicked. I changed it with a method of converting mouse clicks to clip coordinates by then also using the camera’s view and projection matrices to locate that clicked point in 3D space, to then pinpoint which tile is being selected.
—--

Date- 11/27/2026
Tool - AI Gemeni
What I asked - Bug fix my for loop of placing tiles on the wall to get rid of repetitive code.

What I used and how I changed it- I initially used repetitive lines of code to generate the tiles for the wall puzzle, and then tried to switch to a for loop but it was not working. I changed it by bug fixing the indexing for loop generating tiles with equal spacings into a 4x4 grid, instead of writing out 5 lines of code to translate, scale, draw, push, and pop for each of the 16 tiles. 


