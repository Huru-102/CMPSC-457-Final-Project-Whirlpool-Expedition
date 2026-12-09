// items.js
// Hierarchical models for the side quest: pickaxe, Arterium ore crystals, the alien pet,
// the pet shop on Planet 3, the cave mound on Planet 2, mine decorations, and the cloud platforms
// on the volcano. Each function draws RELATIVE to the matrix already on top of `stack`
// (the caller places it on a planet with surfaceFrame first), and leaves the stack as it found it.

import { material } from './renderer.js';

export const ARTERIUM = [1.0, 0.3, 0.55];          // ore color (pink-red glow)

const WOOD   = material({ diffuse: [0.55, 0.35, 0.18], specular: [0.1, 0.1, 0.1] });
const METAL  = material({ diffuse: [0.62, 0.64, 0.72], specular: [0.9, 0.9, 0.9], shininess: 60 });
const BLACK  = material({ diffuse: [0.02, 0.02, 0.03], ambient: [0, 0, 0], specular: [0.2, 0.2, 0.2] });

// small helper: draw `mesh` at (x,y,z) with scale (sx,sy,sz) in the current frame
function part(renderer, stack, mesh, mat, x, y, z, sx, sy, sz) {
    stack.push();
        stack.mul(translate(x, y, z));
        stack.mul(scale(sx, sy, sz));
        renderer.draw(mesh, stack.top, mat);
    stack.pop();
}

// ---------------- pickaxe ----------------
// Origin at the bottom of the handle, handle along +y, head at the top.
export function drawPickaxe(renderer, meshes, stack, glow = 0) {
    const head = material({ diffuse: [0.62, 0.64, 0.72], specular: [0.9, 0.9, 0.9], shininess: 60,
                            emissive: [0.2 * glow, 0.2 * glow, 0.25 * glow] });
    part(renderer, stack, meshes.cube, WOOD, 0, 0.32, 0, 0.07, 0.64, 0.07);      // handle
    stack.push();
        stack.mul(translate(0, 0.64, 0));                                        // head (child of handle)
        part(renderer, stack, meshes.cube, head, 0, 0, 0, 0.12, 0.12, 0.13);     // socket
        for (const side of [1, -1]) {                                            // two curved prongs
            stack.push();
                stack.mul(translate(0.17 * side, -0.02, 0));
                stack.mul(rotateZ(-14 * side));
                part(renderer, stack, meshes.cube, head, 0, 0, 0, 0.26, 0.07, 0.08);
                stack.mul(translate(0.13 * side, -0.02, 0));
                stack.mul(rotateZ(-22 * side));
                part(renderer, stack, meshes.cube, head, 0.04 * side, 0, 0, 0.1, 0.05, 0.06);   // tip
            stack.pop();
        }
    stack.pop();
}

// ---------------- Arterium ore ----------------
// A cluster of glowing crystals. `s` scales the whole cluster (used when it gets mined).
export function drawOreNode(renderer, meshes, stack, time, s = 1, seed = 0) {
    const pulse = 0.45 + 0.15 * Math.sin(time * 3 + seed);
    const mat = material({ diffuse: ARTERIUM, specular: [1, 1, 1], shininess: 80,
                           emissive: ARTERIUM.map(c => c * pulse) });
    const rock = material({ diffuse: [0.3, 0.25, 0.28] });
    stack.push();
        stack.mul(scale(s, s, s));
        part(renderer, stack, meshes.rock, rock, 0, 0, 0, 0.42, 0.18, 0.42);     // base rock
        const crystals = [[0, 0, 0, 0.75], [0.2, 25, 60, 0.55], [0.2, -30, 190, 0.5], [0.18, 20, 300, 0.45]];
        for (const [r, tilt, ang, h] of crystals) {
            stack.push();
                stack.mul(rotateY(ang + seed * 40));
                stack.mul(translate(r, 0.05, 0));
                stack.mul(rotateZ(tilt));
                stack.mul(scale(0.22, h, 0.22));
                renderer.draw(meshes.crystal, stack.top, mat);
            stack.pop();
        }
    stack.pop();
}

// ---------------- the alien pet ----------------
// A green one-eyed blob with a little sprout on top. Origin at its feet, facing +z.
// squash: -1..1 (positive = squashed flat when landing a hop)
export function drawPet(renderer, meshes, stack, time, squash = 0) {
    const GREEN  = material({ diffuse: [0.33, 0.78, 0.22], specular: [0.6, 0.7, 0.5], shininess: 40, emissive: [0.03, 0.08, 0.02] });
    const DARK   = material({ diffuse: [0.18, 0.5, 0.15], specular: [0.3, 0.3, 0.3] });
    const WHITE  = material({ diffuse: [1, 1, 1], emissive: [0.25, 0.25, 0.25], specular: [1, 1, 1], shininess: 80 });
    const RING   = material({ diffuse: [0.1, 0.14, 0.16], specular: [0.6, 0.6, 0.6], shininess: 50 });

    const wobble = 0.04 * Math.sin(time * 4);
    stack.push();
        // squash & stretch around the feet
        stack.mul(scale(1 + 0.15 * squash + wobble, 1 - 0.2 * squash - wobble, 1 + 0.15 * squash + wobble));

        // body: wide bottom + rounder top, with a wavy "skirt" of bumps
        part(renderer, stack, meshes.sphere, GREEN, 0, 0.24, 0, 0.32, 0.24, 0.3);
        part(renderer, stack, meshes.sphere, GREEN, 0, 0.42, 0, 0.25, 0.27, 0.24);
        for (let i = 0; i < 6; i++) {
            const a = (i / 6) * 2 * Math.PI + 0.3;
            part(renderer, stack, meshes.sphere, DARK, 0.27 * Math.cos(a), 0.06, 0.25 * Math.sin(a), 0.1, 0.07, 0.1);
        }

        // eye: dark ring -> white -> pupil -> glint (each a child of the eye socket)
        stack.push();
            stack.mul(translate(0.03, 0.44, 0.19));
            part(renderer, stack, meshes.sphere, RING, 0, 0, 0, 0.16, 0.16, 0.08);
            part(renderer, stack, meshes.sphere, WHITE, 0, 0, 0.03, 0.125, 0.125, 0.07);
            const look = 0.02 * Math.sin(time * 0.7);
            part(renderer, stack, meshes.sphere, BLACK, look, 0.005, 0.08, 0.055, 0.055, 0.03);
            part(renderer, stack, meshes.sphere, WHITE, look + 0.02, 0.025, 0.105, 0.015, 0.015, 0.01);
        stack.pop();

        // sprout on top: stem + curled tip, swaying
        stack.push();
            stack.mul(translate(0, 0.66, -0.02));
            stack.mul(rotateZ(-15 + 10 * Math.sin(time * 2.5)));
            part(renderer, stack, meshes.cube, DARK, 0, 0.07, 0, 0.045, 0.15, 0.045);
            stack.mul(translate(0, 0.14, 0));
            stack.mul(rotateZ(-65));
            part(renderer, stack, meshes.cube, DARK, 0, 0.05, 0, 0.04, 0.11, 0.04);
        stack.pop();
    stack.pop();
}

// ---------------- headwear (bought at the shop, worn on the helmet) ----------------
// Drawn in the HEAD's frame (origin = center of the helmet, helmet radius 0.24).
export function drawTopHat(renderer, meshes, stack) {
    const HAT  = material({ diffuse: [0.08, 0.07, 0.1], specular: [0.5, 0.5, 0.6], shininess: 40 });
    const BAND = material({ diffuse: [1.0, 0.45, 0.65], emissive: [0.15, 0.05, 0.08] });
    stack.push();
        stack.mul(translate(0.02, 0.19, 0));
        stack.mul(rotateZ(-10));                                                      // jaunty tilt
        part(renderer, stack, meshes.sphere,   HAT,  0, 0.01, 0, 0.25, 0.02, 0.25);   // brim
        part(renderer, stack, meshes.cylinder, HAT,  0, 0.01, 0, 0.15, 0.22, 0.15);   // crown
        part(renderer, stack, meshes.sphere,   HAT,  0, 0.23, 0, 0.15, 0.015, 0.15);  // top
        part(renderer, stack, meshes.cylinder, BAND, 0, 0.03, 0, 0.155, 0.05, 0.155); // band
    stack.pop();
}

export function drawBow(renderer, meshes, stack) {
    const BOW = material({ diffuse: [1.0, 0.3, 0.55], specular: [0.6, 0.6, 0.6], shininess: 50, emissive: [0.12, 0.03, 0.06] });
    stack.push();
        stack.mul(translate(0.12, 0.19, 0.03));                                       // top-right of the helmet
        stack.mul(rotateZ(-30));
        for (const side of [1, -1]) {                                                 // two loops
            stack.push();
                stack.mul(translate(0.075 * side, 0, 0));
                stack.mul(rotateZ(18 * side));
                part(renderer, stack, meshes.sphere, BOW, 0, 0, 0, 0.08, 0.055, 0.03);
            stack.pop();
            stack.push();                                                             // two little tails
                stack.mul(translate(0.03 * side, -0.05, 0));
                stack.mul(rotateZ(25 * side));
                part(renderer, stack, meshes.cube, BOW, 0, -0.03, 0, 0.035, 0.07, 0.02);
            stack.pop();
        }
        part(renderer, stack, meshes.sphere, BOW, 0, 0, 0.005, 0.035, 0.035, 0.035);  // knot
    stack.pop();
}

// ---------------- pet shop (Planet 3) ----------------
// Front (door) faces +z. About 2.4 wide, 2.4 tall.
export function drawShop(renderer, meshes, textures, stack, time) {
    const WALL   = material({ diffuse: [0.55, 0.78, 0.85], texture: textures.hull, texScale: [2, 1], specular: [0.3, 0.3, 0.3] });
    const ROOF   = material({ diffuse: [0.85, 0.3, 0.45], specular: [0.4, 0.4, 0.4], shininess: 30 });
    const STONE  = material({ diffuse: [0.45, 0.42, 0.5], texture: textures.rock, texScale: [2, 2] });
    const DOOR   = material({ diffuse: [0.12, 0.08, 0.12] });
    const glow   = 0.55 + 0.15 * Math.sin(time * 3);
    const WINDOW = material({ diffuse: [1, 0.9, 0.5], emissive: [0.8 * glow, 0.7 * glow, 0.3 * glow] });
    const SIGN   = material({ diffuse: [1, 1, 1], texture: textures.shopSign, emissive: [0.45, 0.45, 0.45] });
    const STRIPE = [material({ diffuse: [1, 0.45, 0.6] }), material({ diffuse: [1, 1, 1] })];

    part(renderer, stack, meshes.cube, STONE, 0, 0.05, 0.1, 2.5, 0.1, 2.2);       // foundation
    part(renderer, stack, meshes.cube, WALL, 0, 0.8, 0, 2.2, 1.5, 1.8);           // walls

    // gable roof: two tilted slabs
    for (const side of [1, -1]) {
        stack.push();
            stack.mul(translate(0, 1.78, 0.45 * side));
            stack.mul(rotateX(-28 * side));
            part(renderer, stack, meshes.cube, ROOF, 0, 0, 0, 2.5, 0.12, 1.15);
        stack.pop();
    }

    // front: door, glowing frame, two windows
    part(renderer, stack, meshes.cube, DOOR, 0, 0.55, 0.91, 0.62, 1.0, 0.04);
    part(renderer, stack, meshes.cube, WINDOW, 0, 1.08, 0.92, 0.7, 0.06, 0.03);
    for (const side of [1, -1]) part(renderer, stack, meshes.cube, WINDOW, 0.68 * side, 0.85, 0.91, 0.42, 0.38, 0.03);

    // striped awning over the door
    for (let i = 0; i < 6; i++) {
        stack.push();
            stack.mul(translate(-0.75 + i * 0.3, 1.32, 1.1));
            stack.mul(rotateX(28));
            part(renderer, stack, meshes.cube, STRIPE[i % 2], 0, 0, 0, 0.3, 0.04, 0.5);
        stack.pop();
    }

    // sign on a post above the roof, with a tiny spinning pet on top as the shop's "logo"
    stack.push();
        stack.mul(translate(0, 2.35, 0.35));
        part(renderer, stack, meshes.cube, WOOD, 0, -0.3, -0.05, 0.08, 0.5, 0.08);
        part(renderer, stack, meshes.cube, SIGN, 0, 0.05, 0, 1.4, 0.42, 0.06);
        stack.mul(translate(0, 0.28, 0));
        stack.mul(rotateY(time * 60));
        stack.mul(scale(0.55, 0.55, 0.55));
        drawPet(renderer, meshes, stack, time, 0);
    stack.pop();
}

// ---------------- cave mound (Planet 2) ----------------
// A rocky hill with a dark, timber-framed mine entrance facing +z.
export function drawCaveMound(renderer, meshes, textures, stack, time) {
    const ROCKM = material({ diffuse: [0.55, 0.45, 0.6], texture: textures.planet2Rocks, texScale: [2, 2], specular: [0.1, 0.1, 0.1] });
    const HOLE  = material({ diffuse: [0.02, 0.01, 0.03], ambient: [0, 0, 0], specular: [0, 0, 0] });

    part(renderer, stack, meshes.rock, ROCKM, 0, 0, 0, 1.3, 1.15, 1.3);           // main hill
    part(renderer, stack, meshes.rock, ROCKM, -0.9, 0, -0.5, 0.6, 0.55, 0.6);
    part(renderer, stack, meshes.rock, ROCKM, 0.85, 0, -0.6, 0.55, 0.7, 0.55);

    // entrance hole (box + rounded top) sticking out of the front of the hill
    part(renderer, stack, meshes.cube, HOLE, 0, 0.38, 1.12, 0.72, 0.76, 0.4);
    part(renderer, stack, meshes.sphere, HOLE, 0, 0.76, 1.12, 0.36, 0.26, 0.2);

    // timber frame
    for (const side of [1, -1]) part(renderer, stack, meshes.cube, WOOD, 0.42 * side, 0.45, 1.34, 0.1, 0.9, 0.1);
    part(renderer, stack, meshes.cube, WOOD, 0, 0.94, 1.34, 1.04, 0.1, 0.12);

    // a few ore crystals poking out near the entrance as a hint
    for (const [x, z, s, seed] of [[0.7, 1.05, 0.45, 1], [-0.72, 1.0, 0.35, 2], [0.35, 0.95, 0.25, 3]]) {
        stack.push();
            stack.mul(translate(x, 0, z));
            drawOreNode(renderer, meshes, stack, time, s, seed);
        stack.pop();
    }
}

// ---------------- mine decorations ----------------
export function drawLantern(renderer, meshes, stack, time, seed = 0) {
    const flicker = 0.85 + 0.1 * Math.sin(time * 9 + seed * 3) + 0.05 * Math.sin(time * 23 + seed);
    const LIGHT = material({ diffuse: [1, 0.8, 0.4], emissive: [1.0 * flicker, 0.7 * flicker, 0.3 * flicker] });
    part(renderer, stack, meshes.cube, WOOD, 0, 0.75, 0, 0.1, 1.5, 0.1);
    part(renderer, stack, meshes.cube, WOOD, 0, 1.45, 0.15, 0.06, 0.06, 0.35);
    part(renderer, stack, meshes.sphere, LIGHT, 0, 1.3, 0.3, 0.12, 0.16, 0.12);
}

// mine cart on a short track (hierarchical: cart body -> wheels, ore load)
export function drawMineCart(renderer, meshes, stack, time) {
    const RAIL = material({ diffuse: [0.4, 0.4, 0.45], specular: [0.7, 0.7, 0.7], shininess: 40 });
    for (const side of [1, -1]) part(renderer, stack, meshes.cube, RAIL, 0.28 * side, 0.03, 0, 0.05, 0.05, 3.2);
    for (let i = -3; i <= 3; i++) part(renderer, stack, meshes.cube, WOOD, 0, 0.01, i * 0.45, 0.8, 0.03, 0.12);
    stack.push();
        stack.mul(translate(0, 0.22, 0));
        part(renderer, stack, meshes.cube, METAL, 0, 0.18, 0, 0.6, 0.32, 0.8);
        for (const [x, z] of [[0.3, 0.28], [-0.3, 0.28], [0.3, -0.28], [-0.3, -0.28]]) {
            stack.push();
                stack.mul(translate(x, 0, z));
                stack.mul(rotateZ(90));
                part(renderer, stack, meshes.sphere, BLACK, 0, 0, 0, 0.12, 0.04, 0.12);
            stack.pop();
        }
        stack.mul(translate(0, 0.34, 0));
        drawOreNode(renderer, meshes, stack, time, 0.5, 7);
    stack.pop();
}

// glowing exit pad inside the mine
export function drawExitPad(renderer, meshes, stack, time) {
    const g = 0.5 + 0.25 * Math.sin(time * 4);
    part(renderer, stack, meshes.sphere, material({ diffuse: [0.6, 1, 1], emissive: [0.2 * g, g, g] }), 0, 0, 0, 0.55, 0.04, 0.55);
    for (const side of [1, -1]) part(renderer, stack, meshes.cube, WOOD, 0.55 * side, 0.6, 0, 0.1, 1.2, 0.1);
    part(renderer, stack, meshes.cube, WOOD, 0, 1.2, 0, 1.25, 0.1, 0.12);
}

// ---------------- cloud platform (volcano steps) ----------------
// A puffy cluster of flattened spheres. Its TOP is at y = 0 so the player lands at the same height
// as the old square platforms. `size` is the platform radius used for collision.
export function drawCloud(renderer, meshes, stack, mat, size, time, seed = 0) {
    stack.push();
        stack.mul(rotateY(time * 12 + seed * 47));        // slow swirl, like drifting smoke
        part(renderer, stack, meshes.sphere, mat, 0, -0.14, 0, size * 0.75, 0.16, size * 0.75);       // core
        for (let i = 0; i < 7; i++) {                                                                  // ring of lobes
            const a = (i / 7) * 2 * Math.PI;
            const r = size * 0.62;
            const wob = 0.03 * Math.sin(time * 2 + i * 1.7 + seed);
            const s = size * (0.38 + 0.06 * Math.sin(i * 2.3 + seed));
            part(renderer, stack, meshes.sphere, mat, r * Math.cos(a), -0.15 + wob, r * Math.sin(a), s, 0.15, s);
        }
        for (let i = 0; i < 3; i++) {                                                                  // bumps on top
            const a = (i / 3) * 2 * Math.PI + 0.5 + seed;
            part(renderer, stack, meshes.sphere, mat, size * 0.3 * Math.cos(a), -0.06, size * 0.3 * Math.sin(a), size * 0.36, 0.1, size * 0.36);
        }
    stack.pop();
}

// ---------------- ship parts (the three pickups) ----------------
// Built from simple meshes so they look like real hardware instead of the old glowing stars.
// Each has one small glowing element in the part's color so you can still spot it from a distance.
// Origin = center of the part; it is about 0.6 tall.
const HULL_METAL = material({ diffuse: [0.68, 0.7, 0.76], specular: [1, 1, 1], shininess: 90 });
const DARK_METAL = material({ diffuse: [0.22, 0.23, 0.27], specular: [0.6, 0.6, 0.7], shininess: 50 });
const HAZARD     = material({ diffuse: [0.95, 0.75, 0.1], specular: [0.4, 0.4, 0.4], shininess: 20 });

export function drawShipPart(renderer, meshes, stack, id, color, time) {
    const pulse = 0.55 + 0.25 * Math.sin(time * 4);
    const GLOW = material({ diffuse: color, specular: [1, 1, 1], shininess: 80, emissive: color.map(c => c * pulse) });

    if (id === 'fuel') {
        // fuel cell: a metal canister with end caps, a glowing fuel window band and a carry handle
        part(renderer, stack, meshes.cylinder, HULL_METAL, 0, -0.27, 0, 0.17, 0.54, 0.17);
        part(renderer, stack, meshes.sphere, DARK_METAL, 0, 0.27, 0, 0.18, 0.05, 0.18);
        part(renderer, stack, meshes.sphere, DARK_METAL, 0, -0.27, 0, 0.18, 0.05, 0.18);
        part(renderer, stack, meshes.cylinder, GLOW, 0, -0.07, 0, 0.176, 0.16, 0.176);
        part(renderer, stack, meshes.cylinder, HAZARD, 0, 0.14, 0, 0.176, 0.04, 0.176);
        part(renderer, stack, meshes.cube, DARK_METAL, -0.07, 0.36, 0, 0.03, 0.14, 0.04);
        part(renderer, stack, meshes.cube, DARK_METAL, 0.07, 0.36, 0, 0.03, 0.14, 0.04);
        part(renderer, stack, meshes.cube, DARK_METAL, 0, 0.43, 0, 0.17, 0.03, 0.04);
    } else if (id === 'engine') {
        // thruster core: engine body with cooling fins, a bell nozzle and a glowing core inside it
        part(renderer, stack, meshes.cylinder, HULL_METAL, 0, -0.02, 0, 0.2, 0.3, 0.2);
        part(renderer, stack, meshes.sphere, DARK_METAL, 0, 0.28, 0, 0.2, 0.07, 0.2);
        for (let i = 0; i < 6; i++) {
            stack.push();
                stack.mul(rotateY(i * 60));
                part(renderer, stack, meshes.cube, DARK_METAL, 0.21, 0.13, 0, 0.06, 0.24, 0.02);
            stack.pop();
        }
        stack.push();                                   // nozzle: the frustum turned upside down
            stack.mul(translate(0, -0.02, 0));
            stack.mul(rotateX(180));
            stack.mul(scale(0.27, 0.28, 0.27));
            renderer.draw(meshes.volcano, stack.top, DARK_METAL);
        stack.pop();
        part(renderer, stack, meshes.sphere, GLOW, 0, -0.2, 0, 0.13, 0.1, 0.13);
    } else {
        // wing panel: a swept, tapered plate with a leading-edge spar and a glowing stripe
        stack.push();
            stack.mul(rotateZ(18));                     // tilted so you can see its top
            part(renderer, stack, meshes.cube, HULL_METAL, 0, 0, 0, 0.95, 0.04, 0.42);
            stack.push();
                stack.mul(translate(0.47, 0, 0.06));
                stack.mul(rotateY(-28));
                part(renderer, stack, meshes.cube, HULL_METAL, 0.13, 0, 0, 0.3, 0.035, 0.27);
            stack.pop();
            part(renderer, stack, meshes.cube, DARK_METAL, 0, 0, -0.22, 0.97, 0.07, 0.05);
            part(renderer, stack, meshes.cube, GLOW, 0, 0.025, 0.05, 0.85, 0.012, 0.06);
            for (let i = 0; i < 5; i++) part(renderer, stack, meshes.sphere, DARK_METAL, -0.38 + i * 0.19, 0.025, 0.15, 0.02, 0.01, 0.02);
        stack.pop();
    }
}
