// runes.js
// Planet 2 puzzle: the Rune Dials.
// The temple door to Planet 3 is sealed. Three stone dials stand against the temple's left wall; each
// shows one of six runes. Press E at the dials for a close-up, almost-2D view (an orthographic camera looking
// straight at them) and turn them there: click a dial, or use the arrow keys.
// (Phase 'dials': updateDialView / dialCamera below, the clicks are mapped in main.js.) Three rune tablets are hidden around
// Planet 2. Tablet I shows the rune for dial I, and so on. Set all three dials to match and the door opens.
// The runes are drawn on 2D canvases and used as textures (texture mapping); turning a dial spins its stone
// wheel about the wheel's own axis (rotateZ inside the dial's frame).

import { surfaceFrame, frameAt, material } from './renderer.js';
import { makeObstacle, offsetDir } from './collision.js';

export const RUNES = ['sun', 'moon', 'star', 'wave', 'spiral', 'eye'];
const RUNE_NAMES = { sun: 'Sun', moon: 'Moon', star: 'Star', wave: 'Wave', spiral: 'Spiral', eye: 'Eye' };
const NUMERALS = ['I', 'II', 'III'];

// where the clue tablets are hidden (spread around Planet 2, clear of everything else)
const TABLET_DIRS = [[-0.887, 0.462, -0.015], [0.6, 0.118, -0.791], [0.182, -0.709, 0.681]].map(v => normalize(vec3(...v)));
// the dials, in the temple's frame: against its left wall (the door is on the front-right)
const DIAL_X = -3.1, DIAL_Z = [-1.25, 0, 1.25];   // reads I, II, III left to right as you face them

const arcLen = (a, b, R) => Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) * R;

export function setupRunes(game, planets, temple) {
    const B = planets[1], R = B.radius;
    // random answer each game (never the starting rune, so no dial starts out right)
    const answer = [0, 1, 2].map(() => 1 + Math.floor(Math.random() * (RUNES.length - 1)));
    const dials = DIAL_Z.map((z, i) => {
        const dir = offsetDir(temple, DIAL_X, z, R);
        const fwd = normalize(subtract(mult(-1, temple.ax), mult(dot(mult(-1, temple.ax), dir), dir)));   // faces away from the wall
        return { i, dir, fwd, front: offsetDir({ dir, ax: cross(dir, fwd), az: fwd }, 0, 0.75, R), rune: 0, spin: 0 };
    });
    const tablets = TABLET_DIRS.map((dir, i) => ({ i, dir, fwd: normalize(subtract(temple.dir, mult(dot(temple.dir, dir), dir))), found: false }));
    // All three dials stand parallel to the middle one (same up and facing), so in the close-up they line up
    // like a flat 2D panel instead of leaning apart with the planet's curve. Each one's base sits where the
    // ground is under it, so the outer ones are a little lower.
    const mid = dials[1];
    for (const d of dials) {
        d.up = mid.dir; d.face = mid.fwd;
        d.pos = add(B.center, mult(R, d.dir));
    }
    game.runes = { B, dials, tablets, answer, solved: false, glow: 0, sel: 1, leaveTimer: 0, screen: null };
    for (const d of dials) game.obstacles[1].push(makeObstacle(d.dir, { name: 'rune dial', fwd: d.fwd, rx: 0.42, rz: 0.25, height: 1.5, footprint: 'rect' }));
    for (const t of tablets) game.obstacles[1].push(makeObstacle(t.dir, { name: 'rune tablet', fwd: t.fwd, rx: 0.45, rz: 0.2, height: 1.2, footprint: 'rect' }));
}

// directions of the dials and tablets (so rocks don't spawn on them)
export function runeKeepOut() { return TABLET_DIRS; }

function cluesText(game) {
    const r = game.runes;
    return r.tablets.map(t => `${NUMERALS[t.i]}: ${t.found ? RUNE_NAMES[RUNES[r.answer[t.i]]] : '?'}`).join(' &nbsp; ');
}

export function updateRunes(game, player, dt, input) {
    const r = game.runes;
    if (!r) return;
    for (const d of r.dials) d.spin = Math.max(0, d.spin - dt * 3.5);
    if (r.solved) r.glow = Math.min(1, r.glow + dt);
    if (player.planet !== r.B) return;
    const R = r.B.radius;

    // reading a tablet
    for (const t of r.tablets) {
        if (arcLen(player.up, t.dir, R) < 1.6) {
            if (!t.found) {
                t.found = true;
                game.message = `Rune tablet ${NUMERALS[t.i]}: the ${RUNE_NAMES[RUNES[r.answer[t.i]]]}. Maybe it goes with the temple's dials...`;
                game.messageTime = 4.5;
            }
            game.prompt = `Rune tablet <b>${NUMERALS[t.i]}</b>: ${RUNE_NAMES[RUNES[r.answer[t.i]]]}`;
        }
    }
    if (r.solved) return;

    // walking up to the dials: E opens the close-up view
    let best = null, bd = 1.1;
    for (const d of r.dials) {
        const dd = arcLen(player.up, d.front, R);
        if (dd < bd) { bd = dd; best = d; }
    }
    if (best && player.h < 0.6) {
        game.prompt = 'Press <b>E</b> to look at the rune dials';
        if (input.interact) {
            input.interact = false;
            r.sel = best.i;
            game.phase = 'dials';
            player.visible = false;          // you'd be standing between the camera and the dials
            game.message = 'Turn the dials to match the rune tablets.';
            game.messageTime = 2.5;
        }
    }
}

function turnDial(game, d, step) {
    const r = game.runes;
    d.rune = (d.rune + step + RUNES.length) % RUNES.length;
    d.spin = 1;
    r.sel = d.i;
    if (r.dials.every((x, i) => x.rune === r.answer[i])) {
        r.solved = true;
        r.leaveTimer = 2.2;              // admire the glow for a moment, then step back automatically
        game.message = 'The runes blaze with light... the temple door rumbles open!';
        game.messageTime = 4;
        const a = document.getElementById('collectItemAudio');
        if (a) { a.currentTime = 0; a.play().catch(() => {}); }
    }
}

function leaveDialView(game, player) {
    game.phase = 'explore';
    player.visible = true;
}

// ---- the close-up view (phase 'dials') ----
// input.dialKey: a key pressed this frame (main.js); input.dialClick: {x, y} of a click on the canvas;
// game.runes.screen: where each dial is on the screen this frame (main.js projects them).
export function updateDialView(game, player, dt, input) {
    const r = game.runes;
    for (const d of r.dials) d.spin = Math.max(0, d.spin - dt * 3.5);
    r.glow = r.solved ? Math.min(1, r.glow + dt) : r.glow;
    if (r.solved) {
        r.leaveTimer -= dt;
        if (r.leaveTimer <= 0) leaveDialView(game, player);
        input.dialKey = null; input.dialClick = null; input.interact = false;
        return;
    }

    if (input.dialClick && r.screen) {
        // the dial whose center is nearest the click (if the click is on it)
        let hit = null, best = Infinity;
        r.screen.forEach((p, i) => {
            const d = Math.hypot(input.dialClick.x - p.x, input.dialClick.y - p.y);
            if (d < p.r * 1.25 && d < best) { best = d; hit = r.dials[i]; }
        });
        if (hit) turnDial(game, hit, 1);
        input.interact = false;          // the same click also counts as "interact": don't turn twice
    }
    const k = input.dialKey;
    if (k === 'arrowleft' || k === 'a') r.sel = Math.max(0, r.sel - 1);
    if (k === 'arrowright' || k === 'd') r.sel = Math.min(2, r.sel + 1);
    if (k === '1' || k === '2' || k === '3') r.sel = Number(k) - 1;
    if (k === 'arrowup' || k === 'w' || k === ' ' || input.interact) turnDial(game, r.dials[r.sel], 1);
    if (k === 'arrowdown' || k === 's') turnDial(game, r.dials[r.sel], -1);
    if (k === 'escape') leaveDialView(game, player);
    input.dialKey = null; input.dialClick = null; input.interact = false;
}

// camera for the close-up: in front of the middle dial, looking straight at it, orthographic
export function dialCamera(game) {
    const r = game.runes;
    if (!r || game.phase !== 'dials') return null;
    const d = r.dials[1], B = r.B;
    const at = add(B.center, mult(B.radius + 0.75, d.dir));
    const eye = add(at, mult(4.5, d.fwd));
    return { pos: at, up: d.dir, forward: negate(d.fwd), eye, at, ortho: true, orthoZoom: 1.55 };
}

// world points main.js projects to the screen: each wheel's center and a point on its rim
export function dialScreenPoints(game) {
    const r = game.runes, B = r.B;
    return r.dials.map(d => {
        const c = add(d.pos, mult(0.95, d.up));
        return { center: c, rim: add(c, mult(0.5, cross(d.up, d.face))) };
    });
}

// text for the dial view's help panel (ui.js)
export function dialViewText(game) {
    const r = game.runes;
    return { clues: 'Runes found: ' + cluesText(game), selected: NUMERALS[r.sel] };
}

// what the temple door says when it's still sealed (gameplay.js shows it when you touch the door)
export const SEALED_MESSAGE = 'The temple door is sealed. Three rune dials are carved beside it, and rune tablets are hidden around this planet...';

// ---------------- drawing ----------------
const STONE = material({ diffuse: [0.42, 0.44, 0.48], specular: [0.15, 0.15, 0.18], shininess: 12 });
const DARK_STONE = material({ diffuse: [0.28, 0.3, 0.34], specular: [0.1, 0.1, 0.12], shininess: 10 });
const texCache = {};

// one rune engraved on a stone tile, with the dial/tablet numeral at the top
function runeTexture(gl, rune, numeral, lit) {
    const key = rune + numeral + lit;
    if (texCache[key]) return texCache[key];
    const S = 256, c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#4a4f57'; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 400; i++) {                     // speckled stone
        ctx.fillStyle = `rgba(${i % 2 ? 255 : 0},${i % 2 ? 255 : 0},${i % 2 ? 255 : 0},0.06)`;
        ctx.fillRect((i * 97) % S, (i * 57 + (i >> 3) * 13) % S, 3, 3);
    }
    ctx.strokeStyle = '#2b2f35'; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(S / 2, S / 2 + 10, 96, 0, Math.PI * 2); ctx.stroke();
    const col = lit ? '#b6ffd9' : '#7ff0e0';
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 9; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.shadowColor = col; ctx.shadowBlur = lit ? 22 : 12;
    ctx.save();
    ctx.translate(S / 2, S / 2 + 10);
    drawRune(ctx, rune);
    ctx.restore();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#d8d2c0'; ctx.font = 'bold 30px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText(numeral, S / 2, 36);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    texCache[key] = tex;
    return tex;
}

function drawRune(ctx, rune) {
    const p = (f) => { ctx.beginPath(); f(); ctx.stroke(); };
    if (rune === 'sun') {
        p(() => ctx.arc(0, 0, 26, 0, Math.PI * 2));
        for (let i = 0; i < 8; i++) {
            const a = i * Math.PI / 4;
            p(() => { ctx.moveTo(38 * Math.cos(a), 38 * Math.sin(a)); ctx.lineTo(62 * Math.cos(a), 62 * Math.sin(a)); });
        }
    } else if (rune === 'moon') {
        ctx.beginPath(); ctx.arc(0, 0, 55, 0.5 * Math.PI, 1.5 * Math.PI); ctx.arc(-22, 0, 47, 1.42 * Math.PI, 0.58 * Math.PI, true); ctx.closePath(); ctx.fill();
    } else if (rune === 'star') {
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
            const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 24 : 60;
            i ? ctx.lineTo(rr * Math.cos(a), rr * Math.sin(a)) : ctx.moveTo(rr * Math.cos(a), rr * Math.sin(a));
        }
        ctx.closePath(); ctx.stroke();
    } else if (rune === 'wave') {
        for (const y of [-28, 0, 28]) p(() => {
            ctx.moveTo(-58, y);
            for (let x = -58; x <= 58; x += 4) ctx.lineTo(x, y + 11 * Math.sin(x / 9));
        });
    } else if (rune === 'spiral') {
        p(() => { for (let t = 0; t < 6 * Math.PI; t += 0.1) { const rr = 3.2 * t; t ? ctx.lineTo(rr * Math.cos(t), rr * Math.sin(t)) : ctx.moveTo(0, 0); } });
    } else if (rune === 'eye') {
        p(() => { ctx.moveTo(-62, 0); ctx.quadraticCurveTo(0, -55, 62, 0); ctx.quadraticCurveTo(0, 55, -62, 0); });
        ctx.beginPath(); ctx.arc(0, 0, 16, 0, Math.PI * 2); ctx.fill();
    }
}

function part(renderer, stack, mesh, mat, x, y, z, sx, sy, sz) {
    stack.push();
        stack.mul(translate(x, y, z));
        stack.mul(scale(sx, sy, sz));
        renderer.draw(mesh, stack.top, mat);
    stack.pop();
}

export function drawRunes(renderer, meshes, textures, stack, game, time) {
    const r = game.runes;
    if (!r) return;
    const B = r.B, gl = renderer.gl;
    const glow = r.glow * (0.8 + 0.2 * Math.sin(time * 4));

    // dials: pedestal, a stone wheel with the rune tile, and a gem on top that lights when solved
    for (const d of r.dials) {
        stack.load(frameAt(d.pos, d.up, d.face));
        part(renderer, stack, meshes.cube, DARK_STONE, 0, 0.05, 0, 0.84, 0.7, 0.5);       // reaches down into the ground
        part(renderer, stack, meshes.cube, STONE, 0, 0.42, 0, 0.92, 0.06, 0.56);
        stack.push();
            stack.mul(translate(0, 0.95, 0));
            // turning: one full spin, the new rune appears as it finishes (spin goes 1 -> 0)
            stack.mul(rotateZ(360 * (1 - Math.pow(1 - d.spin, 2)) * (d.spin > 0 ? 1 : 0)));
            part(renderer, stack, meshes.sphere, STONE, 0, 0, 0, 0.5, 0.5, 0.16);
            const tile = material({ diffuse: [1, 1, 1], texture: runeTexture(gl, RUNES[d.rune], NUMERALS[d.i], r.solved),
                                    emissive: [0.25 + 0.4 * glow, 0.25 + 0.5 * glow, 0.25 + 0.45 * glow], specular: [0.1, 0.1, 0.1] });
            part(renderer, stack, meshes.cube, tile, 0, 0, 0.19, 0.62, 0.62, 0.02);   // in front of the wheel (it bulges out to 0.16)
        stack.pop();
        const GEM = material({ diffuse: r.solved ? [0.4, 1, 0.6] : [0.25, 0.3, 0.35], specular: [1, 1, 1], shininess: 80,
                               emissive: r.solved ? [0.3 * glow, 0.9 * glow, 0.5 * glow] : [0, 0, 0] });
        part(renderer, stack, meshes.sphere, GEM, 0, 1.55, 0, 0.11, 0.14, 0.11);
        // close-up view: a glowing marker under the selected dial
        if (game.phase === 'dials' && !r.solved && r.sel === d.i) {
            const p = 0.6 + 0.4 * Math.sin(time * 6);
            const MARK = material({ diffuse: [1, 0.85, 0.3], emissive: [0.9 * p, 0.7 * p, 0.2 * p] });
            part(renderer, stack, meshes.cube, MARK, 0, 0.42, 0.3, 0.8, 0.05, 0.05);
            part(renderer, stack, meshes.sphere, MARK, 0, 0.95, 0, 0.58, 0.58, 0.04);     // thin glowing rim around the wheel
        }
    }

    // tablets: a standing slab with the clue rune (both sides)
    for (const t of r.tablets) {
        stack.load(surfaceFrame(t.dir, t.fwd, B.radius, B.center));
        stack.mul(rotateX(-8));
        part(renderer, stack, meshes.cube, DARK_STONE, 0, 0.55, 0, 0.82, 1.2, 0.22);
        part(renderer, stack, meshes.cube, STONE, 0, 1.17, 0, 0.9, 0.08, 0.28);
        const tile = material({ diffuse: [1, 1, 1], texture: runeTexture(gl, RUNES[r.answer[t.i]], NUMERALS[t.i], false),
                                emissive: [0.3, 0.32, 0.34], specular: [0.1, 0.1, 0.1] });
        part(renderer, stack, meshes.cube, tile, 0, 0.62, 0.115, 0.64, 0.64, 0.01);
        stack.push();
            stack.mul(rotateY(180));
            part(renderer, stack, meshes.cube, tile, 0, 0.62, 0.115, 0.64, 0.64, 0.01);
        stack.pop();
    }
}
