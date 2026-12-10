// quest.js
// Side quest:
//   1. Find the pickaxe on Planet 2.
//   2. Enter the cave on Planet 2 -> the Arterium Mine. First visit shows the QUEST popup.
//   3. Mine 10 Arterium ore (press E next to a crystal while holding the pickaxe).
//   4. Go to the shop on Planet 3 and buy an alien pet, which then follows you everywhere.
//
// The mine is its own "planet" (PLANETS[3] in gameplay.js): a huge sphere far away from the others,
// so it feels almost flat and the normal walking / jumping / collision code works inside it.

import { surfaceFrame, tangentFor, material } from './renderer.js';
import { drawPickaxe, drawOreNode, drawPet, drawShop, drawCaveMound, drawLantern, drawMineCart, drawExitPad, ARTERIUM } from './items.js';
import { showPopup, hidePopup } from './ui.js';
import { makeObstacle, offsetDir as obstacleOffset } from './collision.js';

export const ORE_NEEDED = 10;
export const PET_NAME = 'Glorp';

// Shop items. The pet is the quest reward; hat and bow are cosmetics worn on the helmet.
export const SHOP_ITEMS = {
    hat: { name: 'Space Top Hat', icon: '\u{1F3A9}', price: 1, desc: 'A dapper little top hat for your helmet.' },
    bow: { name: 'Pink Bow',      icon: '\u{1F380}', price: 1, desc: 'A cute bow for the top of your helmet.' },
};

const nrm = (x, y, z) => normalize(vec3(x, y, z));

// Positions (directions from the planet's center). Chosen to stay clear of the vents, temple,
// castle, landing spots and ship parts.
export const CAVE_DIR    = nrm(0.287, -0.958, -0.018);   // Planet 2
export const PICKAXE_DIR = nrm(-0.526, -0.71, 0.468);    // Planet 2, ~2.6 units from where you land
export const SHOP_DIR    = nrm(0.841, -0.4166, 0.3453);  // Planet 3, ~4 units from where you land

// keep random rocks away from these (used by createGame in gameplay.js)
export const QUEST_KEEPOUT_B = [{ dir: CAVE_DIR, dist: 3.0 }, { dir: PICKAXE_DIR, dist: 1.5 }];

// ---------------- small vector helpers ----------------
const arc = (a, b, R) => Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) * R;     // surface distance
const wpos = (pl, dir, h) => add(pl.center, mult(pl.radius + h, dir));
function project(v, up) {                       // part of v that is tangent to the surface at `up`
    const t = subtract(v, mult(dot(v, up), up));
    return length(t) < 1e-6 ? tangentFor(up) : normalize(t);
}
// walk `d` units from `dir` toward tangent direction `t` on a planet of radius R
const offsetDir = (dir, t, d, R) => normalize(add(mult(Math.cos(d / R), dir), mult(Math.sin(d / R), t)));

function mulberry32(seed) {
    return function () {
        seed |= 0; seed = seed + 0x6D2B79F5 | 0;
        let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}

// ---------------- setup ----------------
export function setupQuest(game, planets) {
    const B = planets[1], C = planets[2], M = planets[3];
    game.planets = planets;

    game.quest = {
        started: false, ore: 0, petBought: false, oreAnnounced: false,
        pickaxe: false, pickaxeEquipped: false,       // found / currently in hand
        owned: { hat: false, bow: false },            // cosmetics bought at the shop
        headwear: null,                               // 'hat' | 'bow' | null (what's worn now)
    };
    game.pet = null;
    game.prompt = null;

    // cave on Planet 2: the entrance faces the pickaxe / landing side
    const caveFwd = project(PICKAXE_DIR, CAVE_DIR);
    // shop on Planet 3: the door faces where you land (toward Planet 2)
    const shopFwd = project(normalize(subtract(B.center, C.center)), SHOP_DIR);

    // mine layout, in flat x/z coordinates around the top of the mine "planet"
    const mineDir = (x, z) => normalize(vec3(x, M.radius, z));
    const rand = mulberry32(2026);

    const walls = [];
    const N = 26;
    for (let i = 0; i < N; i++) {
        const a = (i / N) * 2 * Math.PI;
        const r = 7.3 + rand() * 0.6;
        walls.push({ dir: mineDir(r * Math.cos(a), r * Math.sin(a)), size: 0.9 + rand() * 0.7, spin: rand() * 360 });
    }

    // ore nodes: spread around the cave, not too close to each other or the exit
    const nodes = [];
    let tries = 0;
    while (nodes.length < 12 && tries++ < 3000) {
        const a = rand() * 2 * Math.PI, r = 1.8 + rand() * 4.2;
        const x = r * Math.cos(a), z = r * Math.sin(a);
        if (z < -3.2 && Math.abs(x) < 2.2) continue;                       // keep the exit area clear
        if (Math.abs(x - 3.6) < 1.2 && Math.abs(z + 2.2) < 2.2) continue;  // and the mine cart
        if (nodes.some(n => Math.hypot(n.x - x, n.z - z) < 1.6)) continue;
        nodes.push({ x, z, dir: mineDir(x, z), size: 0.85 + rand() * 0.3, alive: true, shrink: 1, seed: nodes.length });
    }

    const lanterns = [45, 135, 225, 315].map(deg => {
        const a = radians(deg);
        return { dir: mineDir(5.9 * Math.cos(a), 5.9 * Math.sin(a)), seed: deg };
    });

    game.questWorld = {
        caveFwd,
        caveEntrance: offsetDir(CAVE_DIR, caveFwd, 1.3, B.radius),
        caveReturn:   offsetDir(CAVE_DIR, caveFwd, 2.7, B.radius),
        shopFwd,
        shopDoor:     offsetDir(SHOP_DIR, shopFwd, 1.5, C.radius),
        mineSpawn:    mineDir(0, -3.8),
        mineFwd:      vec3(0, 0, 1),
        exitPad:      mineDir(0, -5.4),
        exitArmed:    false,
        cart:         { dir: mineDir(3.6, -2.2) },
        walls, nodes, lanterns,
    };

    // collision (see planetWorld in gameplay.js)
    // Shapes match items.js: the hill is a rock scaled 1.3 x 1.15 sunk 0.15 into the ground, plus two side boulders.
    const hill = makeObstacle(CAVE_DIR, { name: 'cave hill', fwd: caveFwd, r: 1.3, height: 1.0, profile: 'dome' });
    game.obstacles[1].push(hill,
        makeObstacle(obstacleOffset(hill, -0.9, -0.5, B.radius), { name: 'boulder', fwd: caveFwd, r: 0.6, height: 0.55, profile: 'dome' }),
        makeObstacle(obstacleOffset(hill, 0.85, -0.6, B.radius), { name: 'boulder', fwd: caveFwd, r: 0.55, height: 0.7, profile: 'dome' }));
    // Shop: walls 2.2 x 1.8 on a 2.5 x 2.2 foundation; you can't jump onto the roof (1.55 high walls)
    game.obstacles[2].push(makeObstacle(SHOP_DIR, { name: 'shop', fwd: shopFwd, rx: 1.25, rz: 1.1, height: 1.6, footprint: 'rect' }));
    game.obstacles[3] = [
        // mine walls: rocks scaled (s, 1.7s, 1.1s) turned by `spin`, sunk 0.2 into the floor
        ...walls.map(w => makeObstacle(w.dir, { name: 'mine wall', fwd: tangentFor(w.dir), spin: w.spin,
                                                rx: w.size, rz: 1.1 * w.size, height: 1.7 * w.size - 0.2, profile: 'dome' })),
        ...lanterns.map(l => makeObstacle(l.dir, { name: 'lantern', r: 0.12, height: 1.5 })),
        // the cart body (the rails are flat, so you walk over them)
        makeObstacle(game.questWorld.cart.dir, { name: 'mine cart', fwd: vec3(0, 0, 1), rx: 0.32, rz: 0.42, height: 0.75, footprint: 'rect' }),
    ];
}

// ---------------- popups ----------------
// While a popup is open the game is paused (see updateGame). E or a button closes it.
export function openPopup(game, title, html, buttons = [{ label: 'OK' }]) {
    game.popupOpen = true;
    showPopup(title, html, buttons.map(b => ({
        ...b,
        onClick: () => { closePopup(game); if (b.onClick) b.onClick(); },
    })));
}
export function closePopup(game) {
    game.popupOpen = false;
    hidePopup();
}

function say(game, text, seconds = 3) { game.message = text; game.messageTime = seconds; }
function playCollect() {
    const a = document.getElementById('collectItemAudio');
    if (a) { a.currentTime = 0; a.play().catch(() => {}); }
}

// fade to black, move the player, fade back in
export function fadeTeleport(game, player, planet, dir, fwd, after) {
    const fade = document.getElementById('fadingScreen');
    game.phase = 'questTransition';
    if (fade) fade.style.opacity = 1;
    setTimeout(() => {
        player.placeOn(planet, dir, fwd);
        if (game.pet) placePetBeside(game.pet, player);
        game.snapCamera = true;              // main.js snaps the camera so it doesn't swoop across space
        game.phase = 'explore';
        if (fade) fade.style.opacity = 0;
        if (after) after();
    }, 600);
}

// ---------------- update (called every frame while exploring) ----------------
// Returns nothing; if this code used the E press it sets input.interact = false
// so gameplay.js doesn't also show its "nothing to interact with" message.
export function updateQuest(game, player, dt, input) {
    const q = game.quest, W = game.questWorld, P = game.planets;
    const pl = player.planet, R = pl.radius;
    game.prompt = null;
    player.tool = q.pickaxe && q.pickaxeEquipped ? 'pickaxe' : null;
    player.headwear = q.headwear;

    updatePet(game, player, dt);

    // ---- Planet 2: pickaxe + cave entrance ----
    if (pl.id === 1) {
        if (!q.pickaxe && player.h < 1 && arc(player.up, PICKAXE_DIR, R) < 1.0) {
            q.pickaxe = true;
            q.pickaxeEquipped = true;
            playCollect();
            say(game, q.started ? 'Picked up: Pickaxe! Now you can mine Arterium.'
                                : 'Picked up: Pickaxe! Might be useful for mining...', 4);
        }
        if (player.h < 0.5 && arc(player.up, W.caveEntrance, R) < 0.8) {
            enterMine(game, player);
            return;
        }
        if (arc(player.up, CAVE_DIR, R) < 3.0) game.prompt = 'Arterium Mine: walk into the entrance';
    }

    // ---- inside the mine ----
    // (the Glorp Grotto room from secret.js is also on this big sphere, far from the mine: skip the mine there)
    if (pl.id === 3 && !(game.secret && game.secret.inRoom)) {
        const dPad = arc(player.up, W.exitPad, R);
        if (dPad > 1.2) W.exitArmed = true;                 // must step off the pad once before it works
        if (W.exitArmed && dPad < 0.6 && player.onGround) {
            fadeTeleport(game, player, P[1], W.caveReturn, W.caveFwd, () => say(game, 'Back on ' + P[1].name, 2));
            return;
        }

        let near = null, best = 1.4;
        for (const n of W.nodes) {
            if (!n.alive) continue;
            const d = arc(player.up, n.dir, R);
            if (d < best) { best = d; near = n; }
        }
        if (near) game.prompt = !q.pickaxe ? 'You need a <b>pickaxe</b> to mine this'
                              : !q.pickaxeEquipped ? 'Equip your pickaxe (<b>Q</b>) to mine'
                              : 'Press <b>E</b> to mine Arterium';
        else if (dPad < 1.6) game.prompt = 'Exit: step on the glowing pad';

        if (input.interact) {
            input.interact = false;
            if (!near) say(game, 'Walk up to a glowing crystal to mine it.', 2);
            else if (!q.pickaxe) say(game, 'You need a pickaxe! Look around on ' + P[1].name + '.', 3);
            else if (!q.pickaxeEquipped) say(game, 'Equip your pickaxe first: press Q or click it in your inventory.', 3);
            else if (player.toolSwing <= 0) mine(game, player, near);
        }
    }

    // ---- Planet 3: shop ----
    if (pl.id === 2 && arc(player.up, W.shopDoor, R) < 1.3) {
        game.prompt = 'Press <b>E</b> to enter the Alien Pet Shop';
        if (input.interact) { input.interact = false; openShop(game, player); }
    }
}

function enterMine(game, player) {
    const q = game.quest, W = game.questWorld, M = game.planets[3];
    W.exitArmed = false;
    for (const n of W.nodes) { n.alive = true; n.shrink = 1; }     // all the ore grows back every visit
    fadeTeleport(game, player, M, W.mineSpawn, W.mineFwd, () => {
        if (!q.started) {
            q.started = true;
            openPopup(game, 'QUEST!',
                `Collect <b>${ORE_NEEDED} Arterium ore</b> and head over to the <b>3rd planet</b> to the shop.` +
                (q.pickaxe ? '' : `<p class="hint">You'll need a pickaxe to mine. There's one lying around on ${game.planets[1].name}!</p>`),
                [{ label: 'Got it!' }]);
        } else {
            say(game, 'Welcome back to the Arterium Mine', 2);
        }
    });
}

function mine(game, player, node) {
    const q = game.quest, M = game.planets[3];
    player.toolSwing = 1;                       // starts the swing animation in player.js
    node.alive = false;
    node.shrink = 1;
    q.ore++;
    playCollect();

    // burst of ore shards (colored particles; drawn in gameplay.js with the steam puffs)
    const base = wpos(M, node.dir, 0.4);
    for (let i = 0; i < 14; i++) {
        if (game.puffs.length > 160) break;
        const v = vec3(Math.random() - 0.5, Math.random() * 0.8 + 0.4, Math.random() - 0.5);
        game.puffs.push({ pos: base, vel: mult(4, v), size: 0.07 + Math.random() * 0.06, life: 0.6, maxLife: 0.6, color: ARTERIUM });
    }

    if (q.ore >= ORE_NEEDED && !q.oreAnnounced) {
        q.oreAnnounced = true;
        say(game, `You have ${ORE_NEEDED} Arterium! Head to the shop on ${game.planets[2].name}.`, 5);
    } else {
        say(game, `+1 Arterium (${q.ore}/${ORE_NEEDED})`, 1.5);
    }
}

// The shop popup lists every item. Each row gets its own button (placed with `slot`),
// and after buying / equipping the shop re-opens so the list updates.
function openShop(game, player) {
    const q = game.quest;
    const row = (icon, name, desc, price, slot) =>
        `<div class="shop-item">${icon}
            <div class="shop-text"><b>${name}</b><br><span>${desc}</span><br>Price: <b>${price} Arterium</b></div>
            <div id="${slot}" class="shop-btn"></div>
         </div>`;

    let html = row('<img src="textures/alien_pet.png" alt="Alien pet">', 'Alien Pet',
                   'A friendly one-eyed blob that follows you everywhere.', ORE_NEEDED, 'shop-pet');
    for (const [id, it] of Object.entries(SHOP_ITEMS)) {
        html += row(`<div class="shop-icon">${it.icon}</div>`, it.name, it.desc, it.price, 'shop-' + id);
    }
    html += `<p>You have <b>${q.ore}</b> Arterium.${q.ore < ORE_NEEDED && !q.petBought ? ` Mine more in the cave on ${game.planets[1].name}.` : ''}</p>`;

    const reopen = (fn) => () => { fn(); openShop(game, player); };
    const buttons = [];
    buttons.push(q.petBought
        ? { label: 'Adopted \u2713', disabled: true, slot: 'shop-pet' }
        : { label: `Buy`, disabled: q.ore < ORE_NEEDED, slot: 'shop-pet', onClick: reopen(() => buyPet(game, player)) });
    for (const [id, it] of Object.entries(SHOP_ITEMS)) {
        if (!q.owned[id]) {
            buttons.push({ label: 'Buy', disabled: q.ore < it.price, slot: 'shop-' + id, onClick: reopen(() => buyItem(game, player, id)) });
        } else {
            const worn = q.headwear === id;
            buttons.push({ label: worn ? 'Unequip' : 'Equip', slot: 'shop-' + id, onClick: reopen(() => toggleHeadwear(game, player, id)) });
        }
    }
    buttons.push({ label: 'Leave' });
    openPopup(game, 'Alien Pet Shop', html, buttons);
}

function buyPet(game, player) {
    const q = game.quest;
    if (q.ore < ORE_NEEDED || q.petBought) return;
    q.ore -= ORE_NEEDED;
    q.petBought = true;
    game.pet = { planet: player.planet, up: player.up, forward: player.forward, hop: 0, moving: false };
    placePetBeside(game.pet, player);
    playCollect();
    say(game, `You adopted ${PET_NAME}! It will follow you everywhere.`, 5);
}

function buyItem(game, player, id) {
    const q = game.quest, it = SHOP_ITEMS[id];
    if (q.owned[id] || q.ore < it.price) return;
    q.ore -= it.price;
    q.owned[id] = true;
    q.headwear = id;                 // wear it right away
    player.headwear = id;
    playCollect();
    say(game, `Bought: ${it.name}! Press H (or click it in your inventory) to take it off.`, 4);
}

// ---------------- equipping (also used by main.js: Q / H keys and inventory clicks) ----------------
export function togglePickaxe(game, player) {
    const q = game.quest;
    if (!q.pickaxe) return;
    q.pickaxeEquipped = !q.pickaxeEquipped;
    player.tool = q.pickaxeEquipped ? 'pickaxe' : null;
    say(game, q.pickaxeEquipped ? 'Pickaxe equipped' : 'Pickaxe put away', 1.5);
}

export function toggleHeadwear(game, player, id) {
    const q = game.quest;
    if (!q.owned[id]) return;
    q.headwear = q.headwear === id ? null : id;      // only one thing on the helmet at a time
    player.headwear = q.headwear;
    say(game, q.headwear ? `Wearing: ${SHOP_ITEMS[id].name}` : `Took off: ${SHOP_ITEMS[id].name}`, 1.5);
}

// H key: cycle through owned headwear -> nothing
export function cycleHeadwear(game, player) {
    const q = game.quest;
    const options = [...Object.keys(SHOP_ITEMS).filter(id => q.owned[id]), null];
    if (options.length === 1) { say(game, 'You have no hats yet. Visit the shop on ' + game.planets[2].name + '!', 2.5); return; }
    const next = options[(options.indexOf(q.headwear) + 1) % options.length];
    q.headwear = next;
    player.headwear = next;
    say(game, next ? `Wearing: ${SHOP_ITEMS[next].name}` : 'Took off your headwear', 1.5);
}

// ---------------- pet ----------------
// The pet walks at the player's RIGHT side, slightly behind (like walking a dog).
// cross(up, forward) is the player's left, so we go the other way.
function sideSpot(player, dist) {
    const left = cross(player.up, player.forward);
    const dir = normalize(add(mult(-1.0, left), mult(-0.3, player.forward)));
    return offsetDir(player.up, dir, dist, player.planet.radius);
}

function placePetBeside(pet, player) {
    pet.planet = player.planet;
    pet.up = sideSpot(player, 1.0);
    pet.forward = project(player.forward, pet.up);
}

function updatePet(game, player, dt) {
    const pet = game.pet;
    if (!pet) return;
    if (pet.planet !== player.planet) placePetBeside(pet, player);     // after flying / teleporting
    const R = pet.planet.radius;

    // aim for a spot at the player's side
    const target = sideSpot(player, 1.0);
    const d = arc(pet.up, target, R);
    if (d > 10) { placePetBeside(pet, player); return; }

    pet.moving = d > 0.3;
    if (pet.moving) {
        const t = project(target, pet.up);
        const step = Math.min(d, Math.min(4.5, 1.5 + 2 * d) * dt);
        pet.up = offsetDir(pet.up, t, step, R);
        pet.forward = project(t, pet.up);
        pet.hop += dt * 10;
    } else {
        pet.forward = project(player.forward, pet.up);             // face the same way as the player while waiting
        const k = (pet.hop / Math.PI) % 1;                           // finish the current hop
        if (k > 0.05) pet.hop += dt * 10;
    }
}

// ---------------- drawing ----------------
export function drawQuest(renderer, meshes, textures, stack, game, time) {
    const q = game.quest, W = game.questWorld, P = game.planets;
    const B = P[1], C = P[2], M = P[3];

    // Planet 2: cave + pickaxe
    stack.load(surfaceFrame(CAVE_DIR, W.caveFwd, B.radius - 0.15, B.center));
    drawCaveMound(renderer, meshes, textures, stack, time);

    if (!q.pickaxe) {
        stack.load(surfaceFrame(PICKAXE_DIR, tangentFor(PICKAXE_DIR), B.radius, B.center));
        stack.push();
            stack.mul(scale(0.6, 0.02, 0.6));             // glowing spot so it's easy to see
            renderer.draw(meshes.sphere, stack.top, material({ diffuse: [1, 1, 0.8], emissive: [0.5, 0.45, 0.2] }));
        stack.pop();
        stack.mul(translate(0, 0.35 + 0.12 * Math.sin(time * 2.5), 0));
        stack.mul(rotateY(time * 90));
        stack.mul(rotateZ(35));
        stack.mul(translate(0, -0.35, 0));
        drawPickaxe(renderer, meshes, stack, 0.6 + 0.3 * Math.sin(time * 4));
    }

    // Planet 3: shop
    stack.load(surfaceFrame(SHOP_DIR, W.shopFwd, C.radius - 0.05, C.center));
    drawShop(renderer, meshes, textures, stack, time);

    // the mine: only drawn while you're in it. It's far below everything else, past the camera's view
    // distance, so drawing it from the planets was wasted work (dozens of draw calls every frame).
    // (The Glorp Grotto room in secret.js is on the same big sphere, on the far side: no mine there either.)
    if (game.viewPlanet === M.id && !(game.secret && game.secret.inRoom)) drawMine(renderer, meshes, textures, stack, game, time);

    // the pet (hidden while flying between planets)
    drawQuestPet(renderer, meshes, stack, game, time);
}

function drawMine(renderer, meshes, textures, stack, game, time) {
    const W = game.questWorld, M = game.planets[3];
    const rockMat = material({ diffuse: [0.42, 0.33, 0.36], texture: textures.rock, texScale: [2, 2], specular: [0.05, 0.05, 0.05] });
    for (const w of W.walls) {
        stack.load(surfaceFrame(w.dir, tangentFor(w.dir), M.radius - 0.2, M.center));
        stack.mul(rotateY(w.spin));
        stack.mul(scale(w.size, w.size * 1.7, w.size * 1.1));
        renderer.draw(meshes.rock, stack.top, rockMat);
    }
    for (const n of W.nodes) {
        if (!n.alive) {
            n.shrink = Math.max(0, n.shrink - 0.08);        // shrink away after being mined
            if (n.shrink <= 0) continue;
        }
        stack.load(surfaceFrame(n.dir, tangentFor(n.dir), M.radius, M.center));
        drawOreNode(renderer, meshes, stack, time, n.size * n.shrink, n.seed);
    }
    for (const l of W.lanterns) {
        stack.load(surfaceFrame(l.dir, project(negate(l.dir), l.dir), M.radius, M.center));
        drawLantern(renderer, meshes, stack, time, l.seed);
    }
    stack.load(surfaceFrame(W.cart.dir, vec3(0, 0, 1), M.radius, M.center));
    drawMineCart(renderer, meshes, stack, time);
    stack.load(surfaceFrame(W.exitPad, vec3(1, 0, 0), M.radius, M.center));
    drawExitPad(renderer, meshes, stack, time);
}

function drawQuestPet(renderer, meshes, stack, game, time) {
    const pet = game.pet;
    if (pet && game.phase !== 'flight' && game.phase !== 'questTransition' && game.phase !== 'dials') {
        const s = Math.sin(pet.hop);
        const h = 0.3 * Math.abs(s);
        const squash = (Math.abs(s) < 0.25 && pet.moving) ? 0.6 : -0.3 * Math.abs(s);
        stack.load(surfaceFrame(pet.up, pet.forward, pet.planet.radius + h, pet.planet.center));
        stack.mul(scale(0.85, 0.85, 0.85));
        drawPet(renderer, meshes, stack, time, squash);
    }
}

// Where the pet's nametag should float (world position), or null when the pet isn't visible.
// main.js projects this point to the screen every frame and moves the HTML label there.
export function petNametagPos(game, player) {
    const pet = game.pet;
    if (!pet || pet.planet !== player.planet) return null;
    if (game.phase !== 'explore' && game.phase !== 'geyser') return null;   // hidden while flying / teleporting / in the cave puzzle
    const hop = 0.3 * Math.abs(Math.sin(pet.hop));
    return add(pet.planet.center, mult(pet.planet.radius + hop + 0.92, pet.up));   // just above the sprout
}

// light near the player while in the mine (a "headlamp"), used by main.js
export function mineLightPos(player) {
    return add(player.position, mult(2.5, player.up));
}
