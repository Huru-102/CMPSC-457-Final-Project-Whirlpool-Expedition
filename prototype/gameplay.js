// gameplay.js
// Game state: two planets, ship parts to collect, rocks (obstacles), the crashed ship,
// the volcano parkour climb + geyser launch to the second planet, and the repair + escape sequence.

import { surfaceFrame, frameAt, tangentFor, material } from './renderer.js';
import { setupQuest, updateQuest, drawQuest, closePopup, QUEST_KEEPOUT_B } from './quest.js';
import { drawCloud, drawShipPart } from './items.js';
import { makeTravelHint, currentTravelHint } from './signs.js';
import { setupRunes, updateRunes, drawRunes, runeKeepOut, SEALED_MESSAGE, updateDialView, dialCamera } from './runes.js';
import { setupIntro, updateIntro, introCamera, drawIntro } from './intro.js';
import { makeObstacle, offsetDir } from './collision.js';
import { setupSecret, updateSecret, updateSecretCutscene, secretCamera, drawSecret } from './secret.js';

// ---------------- planets ----------------
export const PLANETS = [
    //Spread it out for the sake of a screenshot on the slides - H
    // texRotX: rotates the planet mesh so the texture's pole "pinch" isn't where the player walks first
    { id: 0, name: 'Planet 1', center: vec3(0, 0, 0), 
        radius: 7.5, texture: 'planet',  
        tint: [0.75, 0.62, 0.8], texRotX: 90 },
    { id: 1, name: 'Planet 2',  center: vec3(26, 7, -14),
        radius: 5.6, texture: 'planet2', 
        tint: [0.45, 0.8, 0.72], texRotX: 0 },
    { id: 2, name: 'Planet 3',  center: vec3(-12, 30, -122), 
        radius: 9.4, texture: 'planet3', 
        tint: [0.95, 0.5, 0.62], texRotX: 45 },
    // The Arterium Mine (cave interior, see quest.js): a huge, far-away sphere so its floor is almost flat
    // and the normal walking code works inside it. `interior` = no starfield, cave lighting (main.js).
    { id: 3, name: 'Arterium Mine', center: vec3(0, -500, 0), 
        radius: 40, texture: 'mine', tint: [0.36, 0.27, 0.28], 
        texScale: [40, 20], texRotX: 90, interior: true },
];
const A = PLANETS[0], B = PLANETS[1], C = PLANETS[2];
const dirOf = (x, y, z) => normalize(vec3(x, y, z));
// kept for older code that still expects a single radius

// ---------------- layout ----------------
export const SHIP_DIR = dirOf(0.35, 1, 0.45);          // on planet A
const SHIP_FWD = tangentFor(SHIP_DIR);

// Volcano on planet A, on the side that faces planet B
const VOLCANO = {
    dir: dirOf(0.8, 0.45, -0.4),
    height: 4.6,          // crater rim height above the ground
    baseR: 1.7,           // radius at the bottom
    topR: 0.8,            // radius at the crater
};

//cave 1 on planet A
const CAVE1 = {
    dir: dirOf(0, -0.1, 0),
    height : 2.5,
    width: 1.7,
    depth: 0.8,
    baseR: 3.0,
}

const CAVE1Entrance= {
    dir: dirOf(0, -0.1, 0.024),
    height: 2.0,
    width: 1.0,
    depth: 0.7,
    baseR: 1.9,
}


const puzzleTextureNumbers = [
    [1, 2, 6],
    [1, 2, 3, 4],
    [2, 4],
    [1, 2, 3, 4, 5],

    [1, 6],
    [1, 3, 4],
    [2, 4, 5],
    [1, 2, 3],

    [1, 4, 5],
    [2, 3, 5],
    [1, 2, 3],
    [3, 4, 5],

    [1, 2, 3, 6],
    [2, 4, 6],
    [1, 5],
    [1, 2, 3, 4, 5]
]; 

const V_T1 = tangentFor(VOLCANO.dir);
const V_T2 = cross(VOLCANO.dir, V_T1);
const C_T1 = tangentFor(CAVE1.dir);
const CE_T1 = tangentFor(CAVE1Entrance.dir);

// Return vent on planet B (step on it to fly back), and where you land on each planet
// Yo oz, modified this so that there can be a vent from C to A as well -H
const TOWARD_A_FROM_B = normalize(subtract(A.center, B.center));
const TOWARD_A_FROM_C = normalize(subtract(A.center, C.center));


const B_LANDING = normalize(add(TOWARD_A_FROM_B, mult(0.35, tangentFor(TOWARD_A_FROM_B))));
const VENT_DIR = normalize(add(TOWARD_A_FROM_B, mult(-0.35, tangentFor(TOWARD_A_FROM_B))));


//Planet B to C stuff
const TOWARD_C = normalize(subtract(C.center, B.center))
const C_TOWARD_B = normalize(subtract(B.center, C.center)); // I was going through the planet when launching. So that was rough

const C_LANDING = normalize(add(C_TOWARD_B, mult(0.35, tangentFor(C_TOWARD_B))));

// Travel hints (signs.js): walk up to something that takes you to another planet and a banner at the top
// of the screen says where it goes. Ranges are measured along the ground from the object's center.
const TRAVEL_HINTS = [
    makeTravelHint(A, VOLCANO.dir, 5.0, 'TO PLANET 2', 'Climb the volcano and ride the geyser'),
    makeTravelHint(B, VENT_DIR, 2.8, 'BACK TO PLANET 1', 'Step on the steam vent'),
    makeTravelHint(B, TOWARD_C, 4.2, 'TO PLANET 3', (g) => g.runes && g.runes.solved
        ? 'Touch the glowing door of the temple'
        : 'The door is sealed: set the 3 rune dials to match the rune tablets hidden on this planet'),
    makeTravelHint(C, TOWARD_A_FROM_C, 2.8, 'BACK TO PLANET 1', 'Step on the steam vent'),
];

const temple = {
    dir: TOWARD_C,
    height: 3.2,      // tip of the temple as drawn (pyramid scaled 1.5 tall, raised 0.2): you land on the tip -H/collision pass
    width: 3.5,
    depth: 3.5,
    baseR: 3.5,
}

const castle = {
    dir: dirOf(11.5, -13.5, -4),
    height: 1.5,
    width: 3.5,
    depth: 3.5,
    baseR: 3.5,

}

// Portal door in the Planet 3 temple (the castle) that takes you back to Planet 2.
// It's set into whichever of the castle's four walls faces the Planet 3 landing spot, so you see it on arrival.
// CASTLE_DOOR_YAW turns the door (rotateY, same convention as the draw code); CASTLE_DOOR_DIR is the spot on
// the ground in front of it that you walk into.
const CASTLE_BASE = makeObstacle(castle.dir, { fwd: tangentFor(castle.dir), r: 1, height: 1 });
const CASTLE_DOOR_YAW = (() => {
    const t = subtract(C_LANDING, mult(dot(C_LANDING, castle.dir), castle.dir));
    const faces = [[0, CASTLE_BASE.az], [90, CASTLE_BASE.ax], [180, negate(CASTLE_BASE.az)], [270, negate(CASTLE_BASE.ax)]];
    return faces.reduce((best, f) => dot(f[1], t) > dot(best[1], t) ? f : best)[0];
})();
const CASTLE_DOOR_DIR = offsetDir(CASTLE_BASE, 1.5 * Math.sin(radians(CASTLE_DOOR_YAW)), 1.5 * Math.cos(radians(CASTLE_DOOR_YAW)), C.radius);
TRAVEL_HINTS.push(makeTravelHint(C, castle.dir, 4.2, 'BACK TO PLANET 2', 'Walk into the glowing door of the temple'));

// land ~2 units from the ship (inside its "press E" range, outside its collision radius)
const TO_SPAWN = normalize(subtract(vec3(0, 1, 0), mult(dot(vec3(0, 1, 0), SHIP_DIR), SHIP_DIR)));
const A_LANDING = normalize(add(mult(Math.cos(2.0 / A.radius), SHIP_DIR), mult(Math.sin(2.0 / A.radius), TO_SPAWN)));

const PART_DEFS = [ //changed fuel cell dir to be in front of the cave for when cave puzzle is finished - N
    { id: 'fuel',   name: 'Fuel Cell',     planet: 0, dir: [0, -0.1, 0.2], color: [0.3, 1.0, 0.4], caveWon: true }, //We might have to configure for more parts? 
                                                                                        //One should Go at the end of nora's dungeon. 
                                                                                        //One on planet b or in that dungeon.
                                                                                        //Then one after completing the planet C dungeon. Right?
                                                                                        // But the issue is we need a default one so people know what to look for -H
    { id: 'engine', name: 'Thruster Core', planet: 1, dir: null,              color: [0.3, 0.6, 1.0] },  // far side of B
    { id: 'wing',   name: 'Wing Panel',    planet: 2, dir: [-1.0, 0.2, -0.4], color: [1.0, 0.55, 0.2 ]}, //I need to reposition this one once the final castle is organized

];

// Platform spiral around the volcano. Each step is a bit higher than the last one
// (max jump height is ~1.5, so steps of 0.8 are comfortable).
function makePlatforms() {
    // start the spiral on the side facing the spawn point
    const spawn = vec3(0, 1, 0);
    const s = subtract(spawn, mult(dot(spawn, VOLCANO.dir), VOLCANO.dir));
    const theta0 = Math.atan2(dot(s, V_T2), dot(s, V_T1));

    const ring = 2.5;                         // distance from the volcano's axis
    const tops = [0.9, 1.7, 2.5, 3.3, 4.1];
    const platforms = tops.map((top, i) => {
        const th = theta0 + i * radians(70);
        const offset = add(mult(Math.cos(th), V_T1), mult(Math.sin(th), V_T2));
        // tilt away from the volcano's axis by an ANGLE, chosen so the real distance at this
        // platform's height (R + top) is `ring` (higher up, the same angle covers more distance)
        const ang = ring / (A.radius + top);
        const dir = normalize(add(mult(Math.cos(ang), VOLCANO.dir), mult(Math.sin(ang), offset)));
        return { planet: 0, dir, top, size: 0.7, kind: 'step', index: i };
    });
    // the summit: a crust of rock over the crater. Standing on it triggers the geyser.
    platforms.push({ planet: 0, dir: VOLCANO.dir, top: VOLCANO.height + 0.2, size: 0.85, kind: 'summit' });
    return platforms;
}

// small seeded RNG so the rock layout is the same every run
function mulberry32(seed) {
    return function () {
        seed |= 0; seed = seed + 0x6D2B79F5 | 0;
        let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}

function randomDir(rand) {
    const z = rand() * 2 - 1, t = rand() * Math.PI * 2, s = Math.sqrt(1 - z * z);
    return vec3(s * Math.cos(t), z, s * Math.sin(t));
}

// angle-based surface distance between two directions on a planet of radius R
const arc = (a, b, R) => Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) * R;

function makeRocks(planet, count, keepOut, seed) {
    const rand = mulberry32(seed);
    const rocks = [];
    let tries = 0;
    while (rocks.length < count && tries++ < 2000) {
        const dir = randomDir(rand);
        if (keepOut.some(k => arc(k.dir, dir, planet.radius) < k.dist)) continue;
        const size = 0.3 + rand() * 0.45;
        rocks.push({ planet: planet.id, dir, size, fwd: tangentFor(dir), spin: rand() * 360 });
    }
    return rocks;
}

export function createGame() {


    // the part on planet B sits on the far side from where you land
    const parts = PART_DEFS.map(d => ({
        ...d,
        dir: d.dir ? dirOf(...d.dir) : normalize(add(negate(TOWARD_A_FROM_B), mult(0.5, tangentFor(TOWARD_A_FROM_B)))),
        collected: false,
        installed: false,
    }));

    const platforms = makePlatforms();
    
    //Platform for top of the temple
    platforms.push({ 
        planet: 1,               // Planet B
        dir: TOWARD_C,           // The direction you calculated
        top: temple.height,      // How high off the ground it is
        size: 0.5,               // the pyramid's tip (it was 1.5: you stood on air next to the slope)
        kind: 'templePeak'       // The custom name for your trigger!
    });

    const keepA = [
        { dir: vec3(0, 1, 0), dist: 2 }, { dir: SHIP_DIR, dist: 2.5 }, { dir: A_LANDING, dist: 1.5 },
        { dir: VOLCANO.dir, dist: 4.2 },
        ...parts.filter(p => p.planet === 0).map(p => ({ dir: p.dir, dist: 2 })),
    ];
    const keepB = [
        { dir: B_LANDING, dist: 2 }, { dir: VENT_DIR, dist: 2 },
        ...QUEST_KEEPOUT_B,                       // cave + pickaxe (quest.js)
        ...parts.filter(p => p.planet === 1).map(p => ({ dir: p.dir, dist: 2 })),
        { dir: TOWARD_C, dist: 4.6 },             // temple + rune dials (runes.js)
        ...runeKeepOut().map(dir => ({ dir, dist: 1.6 })),   // rune tablets
    ];
    const rocks = [...makeRocks(A, 18, keepA, 457), ...makeRocks(B, 12, keepB, 458)];   // planets 25% bigger -> a few more rocks

    // obstacles: bounding shapes that match each drawn object (footprint + height profile, see collision.js)
    const obstacles = [[], [], [], []]; //These obstacles are actually about creating the collision for the things you've draw. -H
                                //second note. I made these have top collision now. They didn't before, and I didn't know why. 
                                //THIRD AND MOST IMPORTANTLY. Each index represents a planet. 0 is A. 1 is B
    // Each shape below is measured from its draw code (see collision.js for what the fields mean).
    // Ship: a box along the hull, nose to engine (z -1.55 .. +1.9); widened in updateGame once the wings are on.
    const shipObstacle = makeObstacle(SHIP_DIR, { name: 'ship', fwd: SHIP_FWD, rx: 0.85, rz: 1.75, height: 0.85, footprint: 'rect' });
    obstacles[0].push(shipObstacle);
    // Volcano: the frustum is drawn 1.85 wide at its base, sunk 0.3 into the ground -> 1.79 at the ground, 0.87 at the rim.
    obstacles[0].push(makeObstacle(VOLCANO.dir, { name: 'volcano', r: 1.79, height: VOLCANO.height, profile: 'cone', topScale: 0.49 }));
    // Planet 1 cave: a rock dome drawn 3.15 wide and 2.83 tall, 0.3 below ground -> 3.1 wide, 2.5 tall above it.
    obstacles[0].push(makeObstacle(CAVE1.dir, { name: 'cave', fwd: C_T1, r: 3.1, height: 2.5, profile: 'dome' }));
    // Cave entrance (the dark red dome): solid too; walking into it enters the cave (see nearCave)
    obstacles[0].push(makeObstacle(CAVE1Entrance.dir, { name: 'cave entrance', fwd: CE_T1, r: 2.0, height: 2.0, profile: 'dome' }));
    // Vent pedestals: tapered boxes, 2.0 x 2.05 at the base, half that on top, 0.45 tall (you can walk up the sides)
    obstacles[1].push(makeObstacle(VENT_DIR, { name: 'vent B', fwd: tangentFor(VENT_DIR), rx: 1.0, rz: 1.025, height: 0.45, footprint: 'rect', profile: 'cone', topScale: 0.5 }));
    obstacles[2].push(makeObstacle(TOWARD_A_FROM_C, { name: 'vent C', fwd: tangentFor(TOWARD_A_FROM_C), rx: 1.0, rz: 1.025, height: 0.45, footprint: 'rect', profile: 'cone', topScale: 0.5 }));
    // Temple: a square pyramid 3.1 wide at the ground with pillars at the corners, 3.2 tall
    obstacles[1].push(makeObstacle(TOWARD_C, { name: 'temple', fwd: tangentFor(TOWARD_C), r: 1.75, height: temple.height, footprint: 'rect', profile: 'cone', topScale: 0.12 }));
    // Castle on Planet 3 (had no collision before): same pyramid without pillars
    obstacles[2].push(makeObstacle(castle.dir, { name: 'castle', fwd: tangentFor(castle.dir), r: 1.6, height: 3.2, footprint: 'rect', profile: 'cone', topScale: 0.12 }));

    // Rocks: drawn as a lumpy sphere scaled (s, 0.7s, 1.2s) and turned by `spin` -> an oval dome turned the same way
    for (const r of rocks) obstacles[r.planet].push(makeObstacle(r.dir, {
        name: 'rock', fwd: r.fwd, spin: r.spin, rx: 0.92 * r.size, rz: 1.1 * r.size, height: 0.66 * r.size, profile: 'dome',
    }));

    const game = {
        parts, rocks, platforms, obstacles, shipObstacle,
        inventory: [],
        installed: 0,
        phase: 'explore',          // 'explore' | 'geyser' | 'flight' | 'escaping' | 'won'
        geyserTime: 0,
        flight: null,
        puffs: [],                 // steam particles
        puffTimer: 0,
        bestStep: -1,              // highest parkour step reached (for messages)
        escapeTime: 0,
        totalTime: 0, // added for stopwatch total time taken to escape
        shipLift: 0,
        shipVel: 0,
        nearShip: false,
        nearVolcano: false,
        nearCave: false,
        message: 'Your ship crashed! Find the 3 missing ship parts and bring them back.',
        messageTime: 5,
    };
    setupQuest(game, PLANETS);      // pickaxe, mine, shop, pet (quest.js)
    setupSecret(game, PLANETS);     // Planet 3 switch puzzle + secret ending (secret.js)
    setupRunes(game, PLANETS, obstacles[1].find(o => o.name === 'temple'));   // Planet 2 rune dials (runes.js)
    return game;
}

// Title screen + opening cutscene (intro.js). main.js calls this once, when the page loads.
export function beginTitle(game) {
    setupIntro(game, { A, B, C, shipDir: SHIP_DIR, shipFwd: SHIP_FWD, landingDir: A_LANDING, awayDir: TO_SPAWN });
}

// obstacles + platforms for the planet the player is on
// (Obstacle tops are still standable: player.js now stands on each obstacle's real surface, so a rock's
//  top is where the rock is drawn instead of a flat disc at a guessed height.)
export function planetWorld(game, planet) {
    return {
        obstacles: game.obstacles[planet.id],
        platforms: game.platforms.filter(p => p.planet === planet.id),
    };
}

function say(game, text, seconds = 3) { game.message = text; game.messageTime = seconds; }

const worldPos = (planet, dir, h) => add(planet.center, mult(planet.radius + h, dir));

// ---------------- steam particles (procedural) ----------------
function spawnPuff(game, pos, vel, size, life) {
    if (game.puffs.length > 120) return;
    game.puffs.push({ pos, vel, size, life, maxLife: life });
}

function geyserPuff(game, planet, dir, h, strength) {
    const jitter = vec3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5);
    const side = subtract(jitter, mult(dot(jitter, dir), dir));
    const vel = add(mult(strength * (0.8 + 0.4 * Math.random()), dir), mult(0.8, side));
    spawnPuff(game, worldPos(planet, dir, h), vel, 0.15 + 0.15 * Math.random(), 0.8 + 0.6 * Math.random());
}

function updatePuffs(game, dt) {
    for (const p of game.puffs) {
        p.pos = add(p.pos, mult(dt, p.vel));
        p.vel = mult(1 - 1.5 * dt, p.vel);     // drag
        p.life -= dt;
    }
    game.puffs = game.puffs.filter(p => p.life > 0);
}



// ---------------- flight between planets ----------------
// A quadratic Bezier curve from the launch point to the landing point, lifted "up" in the middle.
function startFlight(game, player, toPlanet, toDir, duration) {
    const p0 = player.position;
    const p2 = worldPos(toPlanet, toDir, 0);
    const mid = mult(0.5, add(p0, p2));
    const p1 = add(mid, vec3(0, 9, 0));
    game.flight = { t: 0, duration, p0, p1, p2, toPlanet, toDir, spin: 0 };
    game.phase = 'flight';
}

function bezier(f, t) {
    const a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
    return add(add(mult(a, f.p0), mult(b, f.p1)), mult(c, f.p2));
}
function bezierTangent(f, t) {
    return normalize(add(mult(2 * (1 - t), subtract(f.p1, f.p0)), mult(2 * t, subtract(f.p2, f.p1))));
}

function updateFlight(game, player, dt) {
    const f = game.flight;
    f.t = Math.min(1, f.t + dt / f.duration);
    f.spin += dt * 540;
    const pos = bezier(f, f.t);
    const dir = bezierTangent(f, f.t);
    // fly head-first along the curve, spinning around the direction of travel
    let fwd = tangentFor(dir);
    const spun = mult(rotate(f.spin, dir), vec4(fwd[0], fwd[1], fwd[2], 0));
    fwd = normalize(vec3(spun[0], spun[1], spun[2]));
    player.flightMatrix = frameAt(pos, dir, fwd);
    f.pos = pos;
    if (Math.random() < 0.6) spawnPuff(game, pos, vec3(0, 0, 0), 0.12, 0.6);   // vapor trail

    if (f.t >= 1) {
        player.flightMatrix = null;
        player.placeOn(f.toPlanet, f.toDir, tangentFor(f.toDir));
        player.vh = 3;                        // little bounce on landing
        player.onGround = false;
        game.flight = null;
        game.phase = 'explore';
        say(game, `Welcome to ${f.toPlanet.name}!`, 3);
    }
}

function cavePhase(game, player, dt, input) {

    if (!game || !input) return;


    if (input.clickedTile !== null) {
        const hitIndex = input.clickedTile;

        if (hitIndex >= 0 && hitIndex < 16) {
            game.pathPuzzle = game.pathPuzzle || {};
            game.pathPuzzle.tileIndices = game.pathPuzzle.tileIndices || [];

            const current = game.pathPuzzle.tileIndices[hitIndex];

            let nextTex;

            if (current === undefined) {
                nextTex = 0;
            } else {
                nextTex = (current + 1) % puzzleTextureNumbers[hitIndex].length;            }

            game.pathPuzzle.tileIndices[hitIndex] = nextTex;


            say(game, `Selected Block ${hitIndex+1}. Click again to rotate`, 2);
        }

        input.clickedTile = null;
    }

    game.pathPuzzle = game.pathPuzzle || {};
    game.pathPuzzle.tileIndices = game.pathPuzzle.tileIndices || [];


    const winPuz1 = [
        2, 4, 4, 4,
        6, 4, 5, -1,
        5, -1, 3, -1,
        6, 4, 1, -1
    ];
    const winPuz2 = [
        2, 4, 4, 4,
        6, 4, 5, -1,
        4, 5, 3, -1,
        -1, 6, 1, -1
    ];
     const winPuz3 = [
        -1, -1, -1, 2,
        -1, -1, 2, 1,
        5, -1, 3, -1,
        6, 4, 1, -1
    ];
     const winPuz4 = [
        -1, -1, -1, 2,
        -1, -1, 2, 1,
        4, 5, 3, -1,
        -1, 6, 1, -1
    ];
    
    
    let puzChose1 = 0;
    let puzChose2 = 0;
    let puzChose3 = 0;
    let puzChose4 = 0;
    let isSolved = false;

    for (let i = 0; i < 16; i++) {
        const current = game.pathPuzzle.tileIndices[i] ?? 0;
        const currentPNG = puzzleTextureNumbers[i][current];

        if (winPuz1[i] === -1 || currentPNG === winPuz1[i]) {
            puzChose1++;
        }
        if (winPuz2[i] === -1 || currentPNG === winPuz2[i]) {
            puzChose2++;
        }
        if (winPuz3[i] === -1 || currentPNG === winPuz3[i]) {
            puzChose3++;
        }
        if (winPuz4[i] === -1 || currentPNG === winPuz4[i]) {
            puzChose4++;
        }
    }

    if (puzChose1 === 16 || puzChose2 === 16 || puzChose3 === 16 || puzChose4 === 16)
        isSolved = true;

    if (isSolved && game.puzStatus  !== true) {
        game.puzStatus = true;
        say(game, "Puzzle Completed! Exiting Cave...");

        setTimeout(function() {
            fade.style.opacity = 1;

            setTimeout(function() {
                game.phase = "explore";
                game.nearCave = false;
                fade.style.opacity = 0;
            }, 1000);

        }, 2500);
        say(game, "Good work! Collect the fuel cell!", 2);


    }
}
   

//audio
let collectAudio = document.getElementById("collectItemAudio");
let standardMusic = document.getElementById("audiopapkin-ambient-soundscapes-003-space-atmosphere-303242")
let liftOFFAudio = document.getElementById("liftOffAudio");

let fade = document.getElementById("fadingScreen");


standardMusic.volume = 0.1;
collectAudio.volume = 0.8;

// ---------------- main update ----------------
export function updateGame(game, player, dt, input) {
    game.viewPlanet = player.planet.id;    // which planet you're on (quest.js only draws the mine when you're in it)
    // a popup (quest / shop) pauses the game; E closes it
    if (game.popupOpen) {
        if (input.interact) closePopup(game);
        return;
    }
    game.messageTime = Math.max(0, game.messageTime - dt);
    updatePuffs(game, dt);


    // idle steam from the volcano crater and the return vent
    game.puffTimer -= dt;
    if (game.puffTimer <= 0) {
        game.puffTimer = 0.25;
        geyserPuff(game, A, VOLCANO.dir, VOLCANO.height + 0.3, 2.5);
        geyserPuff(game, B, VENT_DIR, 0.1, 2.0);
        // smoke drifting off a random cloud step on the volcano
        const steps = game.platforms.filter(p => p.kind === 'step');
        const s = steps[Math.floor(Math.random() * steps.length)];
        if (s) geyserPuff(game, A, s.dir, s.top - 0.1, 0.5);
    }

    if (game.phase === 'title' || game.phase === 'intro') { updateIntro(game, player, dt, input); return; }   // intro.js
    if (game.phase !== "won" && game.phase !== 'secret' && game.phase !== 'secretWon') game.totalTime += dt; // while game still going time being tracked
    if (game.phase === 'explore') {
        const planet = player.planet;
        const pPos = player.position;
        if (standardMusic.paused) {
            standardMusic.play().catch(() => {});   // browsers block audio until the first click/key press
        }

        if (game.puzStatus!== true) {
            if (game.nearCave){

                game.phase = "cave";
                say(game, 'You entered a cave! Solve the puzzle to get a fuel cell!', 4);
                fade.style.opacity = 1;

                setTimeout(function() {
                    if (fade)
                        fade.style.opacity = 0;
                    }, 1000);
                
            }
                
        }
        else if (game.puzStatus === true) {
            // (the entrance is a solid obstacle from the start now; it used to be pushed here again every frame)
            if (game.nearCave && game.messageTime <= 0) say(game, "Puzzle completed. Cannot re-enter cave.", 2);

                }

        // pick up parts on this planet by walking into them
        for (const p of game.parts) {  //cant pick up fuel till cave puzzle completed
            if (p.collected || p.planet !== planet.id || (p.id === "fuel" && game.puzStatus !==true)) continue;
            // fair pickup: our body (radius 0.35) touches the star (radius 0.55) along the ground,
            // and we're not jumping clear over it (star floats 0.55 - 0.85 up)
            if (arc(player.up, p.dir, planet.radius) < 0.95 && player.h < 1.3) {
                collectAudio.play();
                p.collected = true;
                game.inventory.push(p);
                say(game, `Picked up: ${p.name}`);
                
            }
        }

        game.nearShip = planet === A && length(subtract(pPos, worldPos(A, SHIP_DIR, 0))) < 2.4;
        game.nearVolcano = planet === A && arc(player.up, VOLCANO.dir, A.radius) < 4.5;
        // touching the red entrance dome (its radius 2.0 + body 0.3 + a little reach) enters the cave
        game.nearCave = planet === A && player.h < 1 && arc(player.up, CAVE1Entrance.dir, A.radius) < 2.55;

        // the ship's hitbox widens once the wings are installed (they stick out 1.75 to each side)
        const wingsOn = game.parts.some(p => p.id === 'wing' && p.installed);
        game.shipObstacle.rx = wingsOn ? 1.75 : 0.85;

        // parkour progress messages
        const on = player.standingOn;
        if (on && on.kind === 'step' && on.index > game.bestStep) {
            game.bestStep = on.index;
            if (on.index > 0) say(game, `Platform ${on.index + 1} / 5`, 1.5);
        }

        // reached the summit -> geyser erupts
        if (on && on.kind === 'summit') {
            game.phase = 'geyser';
            game.geyserTime = 0;
            say(game, 'The volcano rumbles... the geyser erupts!', 2);
        }

        // stepped on the return vent on planet B -> fly back to the ship
        if (planet === B && player.onGround && arc(player.up, VENT_DIR, B.radius) < 0.6) {
            game.phase = 'ventHome'; 
            game.geyserTime = 0;
          
            
        } 
        if (planet === C && player.onGround && arc(player.up, TOWARD_A_FROM_C, C.radius) < 0.6) {
            game.phase = 'ventHome'; 
            game.geyserTime = 0;
          
        }
        // walked into the portal door of the Planet 3 temple -> fly back to Planet 2
        if (planet === C && player.h < 1.0 && arc(player.up, CASTLE_DOOR_DIR, C.radius) < 0.9) {
            game.phase = 'portalToB';
            game.geyserTime = 0;
        }
        

        if (planet === B && game.doorLightPos) {
            const doorPos = vec3(game.doorLightPos[0], game.doorLightPos[1], game.doorLightPos[2])
            // Touching the door: measured along the ground (so height doesn't matter) with a wider reach.
            // The temple's hitbox keeps you about 1.3 from the door point, so the old 1.5 (straight-line)
            // only worked from a narrow spot. h < 1 so landing on the roof doesn't send you straight back.
            const doorDir = normalize(subtract(doorPos, B.center));
            if (player.h < 1.0 && arc(player.up, doorDir, B.radius) < 2.1) {
                // sealed until the rune dials are solved (runes.js)
                if (game.runes.solved) transportToTempleRoof(game, player);
                else if (game.messageTime <= 0) say(game, SEALED_MESSAGE, 4);
            }
        }

        if (on && on.kind === 'templePeak') {
            game.phase = 'ventToPlanet3';
            game.geyserTime = 0;
            say(game, 'The geyser is rumbling...', 2);
        }

        // banner at the top when you're near a way to another planet (shown by ui.js)
        const hint = currentTravelHint(TRAVEL_HINTS, player);
        game.travelHint = hint && { title: hint.title, detail: typeof hint.detail === 'function' ? hint.detail(game) : hint.detail };

        // side quest: pickaxe, mine, shop, pet (may use up the E press)
        updateQuest(game, player, dt, input);
        // Planet 3 secret: switches + lamps in front of the Glorp Grotto (secret.js)
        updateSecret(game, player, dt, input);
        // Planet 2 puzzle: rune dials that unlock the temple door (runes.js)
        updateRunes(game, player, dt, input);

        if (input.interact && game.phase === 'explore') {
            if (!game.nearShip) {
                say(game, planet === A ? 'Nothing to interact with here. Head back to the ship.'
                                       : 'Nothing to interact with here. Find the steam vent to fly back.');
            } else if (game.inventory.length > 0) {
                const names = game.inventory.map(p => p.name).join(', ');
                for (const p of game.inventory) { p.installed = true; game.installed++; }
                game.inventory = [];
                say(game, `Installed: ${names}`);

            } else if (game.installed === game.parts.length) {
                game.phase = 'escaping';
                player.visible = false;
                say(game, 'Engines online... LIFT OFF!', 4);
                

            } else {
                say(game, `The ship still needs ${game.parts.length - game.installed} more part(s).`);
            }
        }
    } else if (game.phase === 'geyser') {
        // build-up: steam gets stronger, then launch toward planet B
        game.geyserTime += dt;
        for (let i = 0; i < 3; i++) geyserPuff(game, A, VOLCANO.dir, VOLCANO.height + 0.3, 3 + 5 * game.geyserTime);
        player.h = VOLCANO.height + 0.2 + 0.05 * Math.abs(Math.sin(game.geyserTime * 40));   // rattle
        if (game.geyserTime > 1.3) {
            for (let i = 0; i < 25; i++) geyserPuff(game, A, VOLCANO.dir, VOLCANO.height + 0.3, 10);
            say(game, 'LAUNCH!', 2);
            startFlight(game, player, B, B_LANDING, 3.0);
        }
    } else if (game.phase == 'ventHome') {

        game.geyserTime += dt;
        say(game, 'WHOOSH!', 2); 
        if (game.geyserTime > 1.3) {

            startFlight(game, player, A, A_LANDING, 2.5);
        }
    } else if (game.phase == 'ventToPlanet3') {

        game.geyserTime += dt;
        say(game, 'WHOOSH!', 2); 
        if (game.geyserTime > 1.3) {
            startFlight(game, player, C, C_LANDING, 2.5);

        }
    } else if (game.phase === 'portalToB') {
        // the Planet 3 temple's portal door: a short whoosh, then the same flight arc the vents use
        game.geyserTime += dt;
        say(game, 'WHOOSH! Back to Planet 2!', 2);
        if (game.geyserTime > 1.0) startFlight(game, player, B, B_LANDING, 3.0);
    } else if (game.phase === 'dials') {
        updateDialView(game, player, dt, input);             // close-up of the Planet 2 rune dials (runes.js)
    } else if (game.phase === 'secret' || game.phase === 'secretWon') {
        updateSecretCutscene(game, player, dt, input);      // secret ending cutscene (secret.js)
    } else if (game.phase === 'flight') {
        updateFlight(game, player, dt);
    } 
    else if (game.phase === "cave") {
        cavePhase(game, player, dt, input);
     

    }
        else if (game.phase === 'questTransition') {
            // fading in/out of the mine (quest.js)
        }
        else if (game.phase === 'templeTransition') {
            //This needs to stay empty, else the transition might impact the final sequence.
            // Add other fade to black stuff here if there's an issue.

        }
    else {
        // escape sequence: rumble for a second, then accelerate away from the planet
        game.escapeTime += dt;
        if (game.escapeTime > 1.0) {
            game.shipVel += 7 * dt;
            game.shipLift += game.shipVel * dt;
        }
        if (game.phase === 'escaping' && game.escapeTime > 5) {
            liftOFFAudio.play();
            say(game, `Escaped in ${game.totalTime.toFixed(1)}s!`, 10);
            game.phase = 'won';
        }

    }
}

// what the camera should follow
export function cameraTarget(game, player) {
    const introShot = introCamera(game);            // title screen orbit + opening cutscene (intro.js)
    if (introShot) return introShot;
    const secretShot = secretCamera(game, player);          // scripted shots during the secret ending
    if (secretShot) return secretShot;
    const dialShot = dialCamera(game);                       // straight-on close-up of the rune dials
    if (dialShot) return dialShot;
    if (game.phase === 'flight') {
        const up = vec3(0, 1, 0);
        const d = subtract(game.flight.p2, game.flight.p0);
        const fwd = normalize(subtract(d, mult(dot(d, up), up)));
        return { pos: game.flight.pos || player.position, up, forward: fwd, zoomScale: 2.0 };
    }
    if (game.phase === 'escaping' || game.phase === 'won') {
        const pos = worldPos(A, SHIP_DIR, game.shipLift);
        return { pos, up: SHIP_DIR, forward: SHIP_FWD, zoomScale: 1 + game.escapeTime * 0.4 };
    }

    if (game.phase === 'cave') { 
        return {
            pos: vec3(0, 4, -1.5),
            up: vec3(0, 1.5, 0),
            forward: vec3(0, 0, -1),
            zoomScale: 0.8,
            upOffset: 1.5,
            backOffset: 9,
        };
           
        }
    // lower, more side-on camera near the volcano / in the air so jump heights are readable
    const parkour = game.nearVolcano || player.h > 0.3 || game.phase === 'geyser';
    return {
        pos: player.position, up: player.up, forward: player.forward,
        playerView: true,                     // the 2nd-person (front) camera may be used here (camera.js)
        zoomScale: parkour ? 1.15 : 1,
        upOffset: parkour ? 4.5 : 10,
        backOffset: parkour ? 9 : 7,
    };
}

// ---------------- drawing ----------------
const ROCK  = (tex) => material({ diffuse: [0.55, 0.45, 0.5], texture: tex, texScale: [2, 2], specular: [0.1, 0.1, 0.1] });
const GLASS = material({ diffuse: [0.3, 0.7, 0.9], specular: [1, 1, 1], shininess: 90, emissive: [0.05, 0.12, 0.18] });
const DARK  = material({ diffuse: [0.25, 0.25, 0.3] });
const STEAM = material({ diffuse: [0.8, 0.8, 0.85], emissive: [0.35, 0.35, 0.4], specular: [0, 0, 0] });

// planetMaterials[i] = material for PLANETS[i] (built in main.js so it can use custom texture images)
export function drawWorld(renderer, meshes, textures, stack, game, time, planetMaterials) {
    if (game.phase === "cave") {
        drawCaveInterior(renderer, meshes, textures, stack, game);

        return;
    }


    // planets: translate to the center, scale to the radius, rotate the texture out of the way
    for (const p of PLANETS) {
        const model = mult(translate(p.center[0], p.center[1], p.center[2]),
                      mult(scale(p.radius, p.radius, p.radius), rotateX(p.texRotX)));
        renderer.draw(meshes.planet, model, planetMaterials[p.id]);


    }

    // rocks: translate + rotate + (non-uniform) scale
    for (const r of game.rocks) {
        const pl = PLANETS[r.planet];
        stack.load(surfaceFrame(r.dir, r.fwd, pl.radius, pl.center));
        stack.mul(rotateY(r.spin));
        stack.mul(scale(r.size, r.size * 0.7, r.size * 1.2));
        let rockMat;  
        if (r.planet === 0) {
            rockMat = ROCK(textures.rock);
        } else if (r.planet === 1) {
            rockMat = ROCK(textures.planet2Rocks); // Make sure PlanetB_rocks is in your textures object!
        }
        renderer.draw(meshes.rock, stack.top, rockMat); 

    }

    // collectible parts: real ship hardware (items.js: fuel canister, thruster, wing panel) that hovers
    // and turns slowly, with a faint glow on the ground under it so you can still spot it
    for (const p of game.parts) {
        // hid visisbility of fuel cell till the cave puzzle completed - N
        if (p.collected || (p.id === "fuel" && game.puzStatus !== true)) continue;
        const pl = PLANETS[p.planet];
        stack.load(surfaceFrame(p.dir, tangentFor(p.dir), pl.radius, pl.center));
        stack.push();
            stack.mul(translate(0, 0.02, 0));
            stack.mul(scale(0.55, 0.01, 0.55));
            renderer.draw(meshes.sphere, stack.top, material({ diffuse: [0, 0, 0], ambient: [0, 0, 0], specular: [0, 0, 0],
                emissive: p.color.map(c => c * (0.35 + 0.1 * Math.sin(time * 3))) }));
        stack.pop();
        stack.mul(translate(0, 0.7 + 0.08 * Math.sin(time * 2), 0));
        stack.mul(rotateY(time * 45));
        stack.mul(scale(1.15, 1.15, 1.15));
        drawShipPart(renderer, meshes, stack, p.id, p.color, time);
    }

    drawVolcano(renderer, meshes, textures, stack, game, time);
    drawBtoAVent(renderer, meshes, textures, stack, time);
    drawCtoAVent(renderer, meshes, textures, stack, time)
    drawPyramid(renderer, meshes, textures, stack, time);
    drawCave1(renderer, meshes, textures, stack);
    drawCaveEnterance(renderer, meshes, textures, stack);
    drawBuildingPyramid(renderer, meshes, textures, stack, time, game);
    drawCastle(renderer, meshes, textures, stack, time);
    drawQuest(renderer, meshes, textures, stack, game, time);   // cave, pickaxe, mine, shop, pet
    drawSecret(renderer, meshes, textures, stack, game, time);  // Glorp Grotto + secret ending (secret.js)
    drawRunes(renderer, meshes, textures, stack, game, time);   // Planet 2 rune dials + tablets (runes.js)
    drawIntro(renderer, meshes, textures, stack, game, time);   // meteors, flying parts, smoke, dust (intro.js)

    // steam puffs: grow and shrink over their life
    for (const p of game.puffs) {
        const age = 1 - p.life / p.maxLife;
        const s = p.size * (0.6 + 1.4 * age) * Math.min(1, p.life * 3);
        const mat = p.color ? material({ diffuse: p.color, emissive: p.color.map(c => c * 0.6) }) : STEAM;   // ore shards are colored
        renderer.draw(meshes.rock, mult(translate(p.pos[0], p.pos[1], p.pos[2]), scale(s, s, s)), mat);
    }

    drawShip(renderer, meshes, textures, stack, game, time);
}

function drawCave1(renderer, meshes, textures, stack) {
    const R = A.radius;
    stack.load(surfaceFrame(CAVE1.dir, C_T1, R-0.3, A.center));
    stack.push();
    stack.mul(scale(CAVE1.baseR + 0.15, CAVE1.height +0.33, CAVE1.baseR + 0.15));
        renderer.draw(meshes.rock, stack.top, material({
            diffuse: [0.5, 0.33, 0.3], texture: textures.rock, texScale: [1, 1], specular: [0.1, 0.1, 0.1],
        }));
    stack.pop();   

}

//I believe this is the planet 1 cave. -yes the entrance to it
function drawCaveEnterance(renderer, meshes, textures, stack) {
    const R = A.radius; 
    stack.load(surfaceFrame(CAVE1Entrance.dir, CE_T1, R-0.3, A.center));
    stack.push();
        stack.mul(scale(CAVE1Entrance.baseR + 0.15, CAVE1Entrance.height +0.33, CAVE1Entrance.baseR + 0.15));
        renderer.draw(meshes.rock, stack.top, material({
            diffuse: [0.2, 0.0, 0.0], texture: textures.rock, texScale: [1, 1], specular: [0.1, 0.1, 0.1],
        }));
    stack.pop();   
}

function drawCaveInterior(renderer, meshes, textures, stack, game) { //planet 1 cave interior
    const puzzleTextures = [
        [textures.pipe1, textures.pipe2, textures.pipe6],
        [textures.pipe1, textures.pipe2, textures.pipe3, textures.pipe4],
        [textures.pipe2, textures.pipe4],
        [textures.pipe1, textures.pipe2, textures.pipe3, textures.pipe4, textures.pipe5],

        [textures.pipe1, textures.pipe6],
        [textures.pipe1, textures.pipe3, textures.pipe4],
        [textures.pipe2, textures.pipe4, textures.pipe5],
        [textures.pipe1, textures.pipe2, textures.pipe3],

        [textures.pipe1, textures.pipe4, textures.pipe5],
        [textures.pipe2, textures.pipe3, textures.pipe5],
        [textures.pipe1, textures.pipe2, textures.pipe3],
        [textures.pipe3, textures.pipe4, textures.pipe5],

        [textures.pipe1, textures.pipe2, textures.pipe3, textures.pipe6],
        [textures.pipe2, textures.pipe4, textures.pipe6],
        [textures.pipe1, textures.pipe5],
        [textures.pipe1, textures.pipe2, textures.pipe3, textures.pipe4, textures.pipe5]
    ];
    const tileIndices = (game && game.pathPuzzle && game.pathPuzzle.tileIndices) || [];

    const FloorMat = material({
        diffuse: [0.2, 0.24, 0.27],
        texture: textures.rock,
        texScale: [4, 4],
        specular: [0.05, 0.05, 0.05],
    });

    const WallMat = material({
        diffuse: [0.28, 0.24, 0.27],
        texture: textures.rock,
        texScale: [4, 4],
        specular: [0.05, 0.05, 0.05],
        emissive: [0.12, 0.1, 0.12],
    });

    const tileMats = puzzleTextures.map((tileTextures) =>
        tileTextures.map((tex) =>
            material({
                diffuse: [1, 1, 1],
                texture: tex,
                texScale: [1, 1],
                specular: [0.2, 0.2, 0.2],
                shininess: 16,
            })
        )
    );


    const inProgMat = material({
        diffuse: [0.6, 0.24, 0.27],
        texture: textures.rock,
        texScale: [4, 4],
        specular: [0.05, 0.05, 0.05],
        emissive: [0.12, 0.1, 0.12],
    })
    stack.load(translate(0, 0, 0));

    // Floor
    stack.push();
        stack.mul(translate(0, -2, -1));
        stack.mul(scale(30, 4, 14));
        renderer.draw(meshes.cube, stack.top, FloorMat);
    stack.pop();

    // wall
    stack.push();
        stack.mul(translate(0, 4.25, -6.6));
        stack.mul(scale(30, 8.5, 1.2));
        renderer.draw(meshes.cube, stack.top, WallMat);
    stack.pop();

    if (game.puzStatus) {
        inProgMat.diffuse[0] = 0.28;
        inProgMat.diffuse[1] = 0.60;
    
    }

    //button LHS
    stack.push();
        stack.mul(translate(6.5, 7, -5.9));
        stack.mul(scale(5, 1.3, 0.2));
        renderer.draw(meshes.cube, stack.top, inProgMat);
    stack.pop();

    //button RHS
    stack.push();
        stack.mul(translate(-6.5, 3.3, -5.9));
        stack.mul(scale(5, 1.3, 0.2));
        renderer.draw(meshes.cube, stack.top, inProgMat);
    stack.pop();
    // wall puzzle
    const cols = 4;
    const rows = 4;
    const tileSize = 1.6;
    const step = 1.8;
    const centerX = 0;
    const centerY = 4.25;
    const blockZ = -5.9;

    const startX = centerX - ((cols - 1) * step) / 2;
    const startY = centerY + ((rows - 1) * step) / 2;
    if (game) game.tileBounds = [ ];

    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const idx = r * cols + c;
            const x = startX + c * step;
            const y = startY - r * step;
            const half = tileSize /2;
            const minX = x- half;
            const minY = y - half;
            const maxX = x + half;
            const maxY = y + half;
            if (game) game.tileBounds.push([minX, maxX, minY, maxY]);

            const texIdx = (tileIndices[idx] || 0) % tileMats[idx].length;
            stack.push();
                stack.mul(translate(x, y, blockZ));
                stack.mul(scale(tileSize, tileSize, 0.2));
                renderer.draw(meshes.cube, stack.top, tileMats[idx][texIdx]);            
                stack.pop();
        }
    }

    
}

function transportToTempleRoof(game, player) {

    game.phase = 'templeTransition'; 
    if (fade) fade.style.opacity = 1;

    setTimeout(function() {
        //temporary teleport. Make this transition to a different screen for gameplay purposes
        player.placeOn(B, TOWARD_C, tangentFor(TOWARD_C));
        
        // Put them slightly above the roof so they drop onto the invisible platform
        player.h = temple.height + 0.5; 
        player.vh = 0; 
        
        game.phase = 'explore'; 
        if (fade) fade.style.opacity = 0;
        
    }, 1000); // 1 second fade
}

function drawVolcano(renderer, meshes, textures, stack, game, time) {
    const R = A.radius;
    const glow = 0.5 + 0.2 * Math.sin(time * 3) + (game.phase === 'geyser' ? game.geyserTime : 0);

    // cone: frustum mesh scaled to the volcano's size (it starts a bit below ground)
    stack.load(surfaceFrame(VOLCANO.dir, V_T1, R - 0.3, A.center));
    stack.push();
        stack.mul(scale(VOLCANO.baseR + 0.15, VOLCANO.height + 0.3, VOLCANO.baseR + 0.15));
        renderer.draw(meshes.volcano, stack.top, material({
            diffuse: [0.5, 0.33, 0.3], texture: textures.rock, texScale: [1, 1], specular: [0.1, 0.1, 0.1],
        }));
    stack.pop();
    // lava pool inside the crater
    stack.push();
        stack.mul(translate(0, VOLCANO.height + 0.2, 0));
        stack.mul(scale(VOLCANO.topR * 0.95, 0.15, VOLCANO.topR * 0.95));
        renderer.draw(meshes.sphere, stack.top, material({ diffuse: [1, 0.4, 0.1], emissive: [glow, 0.3 * glow, 0.05] }));
    stack.pop();

    // platforms: puffy clouds whose color shifts from blue (low) to orange (high) so the path is easy to see
    for (const p of game.platforms) {
        const pl = PLANETS[p.planet];
        if (p.kind === 'step') {
            const t = p.index / 4;
            stack.load(surfaceFrame(p.dir, tangentFor(p.dir), pl.radius + p.top, pl.center));
            drawCloud(renderer, meshes, stack, material({
                diffuse: [0.7 + 0.3 * t, 0.78 - 0.08 * t, 0.95 - 0.4 * t],
                texture: textures.cloud, specular: [0.15, 0.15, 0.15], shininess: 10,
                ambient: [0.45, 0.45, 0.5], emissive: [0.1, 0.1, 0.13],
            }), p.size, time, p.index);
            continue;
        }
        stack.load(surfaceFrame(p.dir, tangentFor(p.dir), pl.radius + p.top - 0.12, pl.center));
        if (p.kind === 'summit') {
            // round crust over the crater (matches the volcano's round top and the round standing area):
            // a short cylinder for the rim, and a flattened sphere as its lid
            const r = p.size * 0.9;
            const crust = material({ diffuse: [0.25, 0.2, 0.2], texture: textures.rock, emissive: [0.35 * glow, 0.1 * glow, 0] });
            stack.push();
                stack.mul(translate(0, -0.12, 0));
                stack.mul(scale(r, 0.24, r));
                renderer.draw(meshes.cylinder, stack.top, crust);
            stack.pop();
            stack.mul(translate(0, 0.12, 0));
            stack.mul(scale(r, 0.04, r));
            renderer.draw(meshes.sphere, stack.top, crust);
        } else {
            const t = p.index / 4;
            stack.mul(rotateY(p.index * 25));
            stack.mul(scale(2 * p.size, 0.24, 2 * p.size));
            renderer.draw(meshes.cube, stack.top, material({
                diffuse: [0.35 + 0.55 * t, 0.55 - 0.15 * t, 0.9 - 0.6 * t],
                texture: textures.cloud, specular: [0.4, 0.4, 0.4], shininess: 30,
                emissive: [0.05, 0.05, 0.08],
            }));
        }
    }
}

function drawBtoAVent(renderer, meshes, textures, stack, time) {
    // a low ring of rocks on planet B with a glowing center
    stack.load(surfaceFrame(VENT_DIR, tangentFor(VENT_DIR), B.radius, B.center)); 
    for (let i = 0; i < 8; i++) {
        stack.push();
            stack.mul(rotateY(i * 45));
            stack.mul(translate(0.55, 0.60, 0));
            stack.mul(scale(0.22, 0.18, 0.22));
            renderer.draw(meshes.rock, stack.top, material({ diffuse: [0.35, 0.5, 0.5] }));
        stack.pop();
    }
    
    const g = 0.4 + 0.2 * Math.sin(time * 5); //This is a lighting control variable btw nora. I had no clue for a bit -H
    stack.mul(scale(0.45, 0.04, 0.45));
    
    renderer.draw(meshes.sphere, stack.top, material({ diffuse: [0.6, 1, 1], emissive: [0.3 * g, g, g] }));
    
    stack.load(surfaceFrame(VENT_DIR, tangentFor(VENT_DIR), B.radius, B.center));
    stack.push();
        stack.mul(translate(0, 0.20, 0));
        stack.mul(scale(2, 0.50, 2.05));
        renderer.draw(meshes.ventBase, stack.top, material({ diffuse: [1, 1, 1], texture: textures.planet2Pedestal }));
    stack.pop();
    


}

function drawCtoAVent(renderer, meshes, textures, stack, time) {
    // a low ring of rocks on planet B with a glowing center
    const g = 0.4 + 0.2 * Math.sin(time * 5); //This is a lighting control variable btw nora. I had no clue for a bit -H
    stack.mul(scale(0.45, 0.04, 0.45));
    
    renderer.draw(meshes.sphere, stack.top, material({ diffuse: [0.6, 1, 1], emissive: [0.3 * g, g, g] }));
    
    stack.load(surfaceFrame(TOWARD_A_FROM_C, tangentFor(TOWARD_A_FROM_C), C.radius, C.center));
    stack.push();
        stack.mul(translate(0, 0.20, 0));
        stack.mul(scale(2, 0.50, 2.05));
        renderer.draw(meshes.ventBase, stack.top, material({ diffuse: [1, 1, 1], texture: textures.planet2Pedestal }));
    stack.pop();
    


}

function drawPyramid(renderer, meshes, textures, stack, time) {    
    const g = 0.4 + 0.2 * Math.sin(time * 5); //This is a lighting control variable btw nora. I had no clue for a bit -H
    stack.mul(scale(0.45, 0.04, 0.45));
    
    renderer.draw(meshes.sphere, stack.top, material({ diffuse: [0.6, 1, 1], emissive: [0.3 * g, g, g] }));
    
    stack.load(surfaceFrame(VENT_DIR, tangentFor(VENT_DIR), B.radius, B.center));
    stack.push();
        stack.mul(translate(0, 0.20, 0));
        stack.mul(scale(2, 0.50, 2.05));
        renderer.draw(meshes.pyramid, stack.top, material({ diffuse: [1, 1, 1], texture: textures.planet2Pedestal }));
    stack.pop();

}

function drawBuildingPyramid(renderer, meshes, textures, stack, time, game) {    
    let pyramidXSizeConstant = 2.5
    let pyramidZSizeConstant = 2.5
    let pyramidYSizeConstant = 1.5
    stack.load(surfaceFrame(TOWARD_C, tangentFor(TOWARD_C), B.radius, B.center));  //Replace the A with B
    for (let i = 0; i < 4; i++) {
        stack.push();
            stack.mul(rotateY(i * 90));
            stack.mul(translate(pyramidXSizeConstant/1.7, 0.55, pyramidZSizeConstant/1.7));
            stack.mul(scale(pyramidXSizeConstant/3, pyramidYSizeConstant * 3, pyramidZSizeConstant/3));
            renderer.draw(meshes.cube, stack.top, material({ diffuse: [0.35, 0.5, 0.5], texture: textures.planet2Pedestal }));
        stack.pop();
    }

    
    const g = 0.4 + 0.2 * Math.sin(time * 5); //This is a lighting control variable btw nora. I had no clue for a bit -H
    stack.mul(scale(0.45, 0.04, 0.45));
    
    renderer.draw(meshes.sphere, stack.top, material({ diffuse: [0.6, 1, 1], emissive: [0.3 * g, g, g] }));
    
    stack.load(surfaceFrame(TOWARD_C, tangentFor(TOWARD_C), B.radius, B.center));
    stack.push();
        stack.mul(translate(0, 0.20, 0));
        stack.mul(scale(pyramidXSizeConstant, pyramidYSizeConstant, pyramidZSizeConstant));
        renderer.draw(meshes.buildingPyramid, stack.top, material({ diffuse: [1, 1, 1], texture: textures.TempleWall , texScale: [4, 3]}));
    stack.pop();

    stack.load(surfaceFrame(TOWARD_C, tangentFor(TOWARD_C), B.radius, B.center));  //Replace the A with B
    stack.push();
        stack.mul(rotateY(90))
        stack.mul(translate(-.79, 0, -0.1));
        stack.mul(scale(pyramidXSizeConstant/2, pyramidYSizeConstant/2, pyramidZSizeConstant/2));
        // the door only glows once the rune dials are solved (runes.js); until then it's dull sealed stone
        const doorOpen = game.runes && game.runes.solved;
        renderer.draw(meshes.buildingPyramid, stack.top, doorOpen
            ? material({ diffuse: [1, 1, 0], emissive: [1, 1, 0]})
            : material({ diffuse: [0.42, 0.36, 0.3], emissive: [0.08, 0.04, 0.02] }));
        let doorWorldPos = mult(stack.top, vec4(0, 0, 0.5, 1)); 
        
        game.doorLightPos = [doorWorldPos[0], doorWorldPos[1], doorWorldPos[2]];


    stack.pop();

}

function drawCastle(renderer, meshes, textures, stack, time) {    //Depending on time I'd like a change this to a different more fitting shape and do some stuff with it. 
                                                                        //Thinking an interior that then leads to a courtyard where you can collect the part
                                                                        //For now though it's a copy of the pyramid with a different texture -H
    let pyramidXSizeConstant = 2.5
    let pyramidZSizeConstant = 2.5
    let pyramidYSizeConstant = 1.5
    const g = 0.4 + 0.2 * Math.sin(time * 5); //This is a lighting control variable btw nora. I had no clue for a bit -H
    stack.mul(scale(0.45, 0.04, 0.45));
    
    renderer.draw(meshes.sphere, stack.top, material({ diffuse: [0.6, 1, 1], emissive: [0.3 * g, g, g] }));
    
    stack.load(surfaceFrame(castle.dir, tangentFor(castle.dir), C.radius, C.center));
    stack.push();
        stack.mul(translate(0, 0.20, 0));
        stack.mul(scale(pyramidXSizeConstant, pyramidYSizeConstant, pyramidZSizeConstant));
        renderer.draw(meshes.buildingPyramid, stack.top, material({ diffuse: [1, 1, 1], texture: textures.CastleWall }));
    stack.pop();

    // portal door back to Planet 2: a stone frame with a swirling, pulsing purple glow, set into the wall.
    // The wall slopes back about 21 degrees, so the door is tilted the same way (rotateX) to sit flat on it.
    const p = 0.6 + 0.25 * Math.sin(time * 4);
    stack.push();
        stack.mul(rotateY(CASTLE_DOOR_YAW));
        stack.mul(translate(0, 0.62, 1.31));
        stack.mul(rotateX(-21));
        stack.push();
            stack.mul(scale(0.66, 0.9, 0.07));
            renderer.draw(meshes.sphere, stack.top, material({ diffuse: [0.25, 0.22, 0.3], specular: [0.2, 0.2, 0.2] }));
        stack.pop();
        stack.push();
            stack.mul(translate(0, 0, 0.03));
            stack.mul(rotateZ(time * 60));                      // the glow slowly swirls
            stack.mul(scale(0.52, 0.76, 0.07));
            renderer.draw(meshes.sphere, stack.top, material({ diffuse: [0.6, 0.3, 1.0], emissive: [0.55 * p, 0.25 * p, 0.95 * p] }));
        stack.pop();
    stack.pop();
}



function drawShip(renderer, meshes, textures, stack, game, time) {
    const R = A.radius;
    // opening cutscene (intro.js): before the crash there's no wreck; the ship is flying, in one piece,
    // at the frame intro.js gives (IS.frame), then loses its parts when the meteor hits
    const IS = game.intro && (game.phase === 'intro' || game.phase === 'title') ? game.intro.ship : null;
    if (!IS && game.intro && game.intro.hideWreck && (game.phase === 'intro' || game.phase === 'title')) return;
    const repaired = IS ? IS.condition : game.installed / game.parts.length;
    const crashTilt = IS ? 0 : 1 - repaired;
    const has = (id) => IS ? IS.has[id] : game.parts.find(p => p.id === id).installed;

    // hull color goes from scorched red-brown to clean gray as it gets repaired
    const hullColor = [0.6 + 0.25 * repaired, 0.35 + 0.5 * repaired, 0.3 + 0.55 * repaired];
    const HULL = material({ diffuse: hullColor, texture: textures.hull, specular: [0.6, 0.6, 0.6], shininess: 40 });

    let shake = 0;
    if ((game.phase === 'escaping' || game.phase === 'won') && game.escapeTime < 1.2) shake = 0.05 * Math.sin(time * 80);

    // root: the ship body frame
    stack.load(IS ? IS.frame : surfaceFrame(SHIP_DIR, SHIP_FWD, R + game.shipLift, A.center));
    stack.mul(translate(shake, 0.45, 0));
    stack.mul(rotateZ(14 * crashTilt));
    stack.mul(rotateX(-8 * crashTilt));

    // hull
    stack.push();
        stack.mul(scale(1.0, 0.7, 2.4));
        renderer.draw(meshes.cube, stack.top, HULL);
    stack.pop();

    // nose
    stack.push();
        stack.mul(translate(0, -0.05, 1.3));
        stack.mul(scale(0.75, 0.5, 0.6));
        renderer.draw(meshes.sphere, stack.top, HULL);
    stack.pop();

    // cockpit
    stack.push();
        stack.mul(translate(0, 0.4, 0.55));
        stack.mul(scale(0.42, 0.32, 0.6));
        renderer.draw(meshes.sphere, stack.top, GLASS);
    stack.pop();

    // wings (missing until installed; a broken stub shows before that)
    for (const side of [1, -1]) {
        stack.push();
            stack.mul(translate(0.55 * side, -0.1, -0.2));
            if (has('wing')) {
                stack.mul(rotateZ(-6 * side));
                stack.mul(translate(0.6 * side, 0, 0));
                stack.mul(scale(1.2, 0.1, 1.1));
            } else {
                stack.mul(translate(0.15 * side, 0, 0));
                stack.mul(scale(0.3, 0.1, 0.6));
            }
            renderer.draw(meshes.cube, stack.top, HULL);
        stack.pop();
    }

    // fuel cell on top
    if (has('fuel')) {
        stack.push();
            stack.mul(translate(0, 0.45, -0.7));
            stack.mul(scale(0.35, 0.25, 0.6));
            renderer.draw(meshes.cube, stack.top, material({ diffuse: [0.3, 1, 0.4], emissive: [0.1, 0.4, 0.15] }));
        stack.pop();
    }

    // engine at the back
    stack.push();
        stack.mul(translate(0, 0, -1.35));
        stack.push();
            stack.mul(scale(0.6, 0.5, 0.35));
            renderer.draw(meshes.cube, stack.top, has('engine') ? DARK : material({ diffuse: [0.15, 0.1, 0.1] }));
        stack.pop();
        if (has('engine')) {
            const launching = game.phase === 'escaping' || game.phase === 'won';
            const flame = IS ? IS.flame : launching ? 0.7 + 0.3 * Math.sin(time * 40) : 0.25;
            stack.mul(translate(0, 0, -0.3 - flame * 0.3));
            stack.mul(scale(0.35, 0.3, 0.2 + flame * 0.6));
            renderer.draw(meshes.sphere, stack.top, material({ diffuse: [1, 0.6, 0.2], emissive: [1.0 * flame, 0.5 * flame, 0.1] }));
        }
    stack.pop();
}

// Scanner info: distance to the nearest part on the player's planet, or which planet has the rest.
export function scanParts(game, player) {
    let best = Infinity, elsewhere = null;
    for (const p of game.parts) {
        if (p.collected) continue;
        if (p.planet === player.planet.id) {
            best = Math.min(best, length(subtract(player.position, worldPos(player.planet, p.dir, 0))));
        } else {
            elsewhere = PLANETS[p.planet].name;
        }
    }
    return { dist: best, elsewhere };
}

// older name, kept so existing code doesn't break
