// collision.js
// Bounding shapes for things that stand on a planet, and the tests player.js runs against them.
//
// Every obstacle is described in the same local frame its draw code uses (surfaceFrame):
//   - a FOOTPRINT on the ground: an oval or a rectangle with half-sizes rx (side axis) and rz (forward axis)
//   - a PROFILE that says how that footprint shrinks with height:
//       'straight' = walls straight up (ship hull, shop)
//       'cone'     = shrinks linearly to topScale at the top (volcano, temple, castle, vent pedestals)
//       'dome'     = half an ellipsoid (rocks, cave hills)
//   - a height above the ground.
// Matching the footprint to the drawn mesh (including its rotation) is what makes the hitboxes line up.

// Build an obstacle.
//   dir  : direction from the planet center (same as the draw code's surfaceFrame)
//   opts : { fwd, spin (degrees, same as the draw code's rotateY), r | rx + rz, height,
//            footprint: 'oval' | 'rect', profile: 'straight' | 'cone' | 'dome', topScale }
export function makeObstacle(dir, opts) {
    const fwd = opts.fwd ? tangentPart(opts.fwd, dir) : anyTangent(dir);
    const side = cross(dir, fwd);                  // = surfaceFrame's local x axis
    let ax = side, az = fwd;
    if (opts.spin) {                               // rotateY(spin): local x -> (cos, -sin), local z -> (sin, cos)
        const t = radians(opts.spin), c = Math.cos(t), s = Math.sin(t);
        ax = add(mult(c, side), mult(-s, fwd));
        az = add(mult(s, side), mult(c, fwd));
    }
    return {
        kind: 'obstacle', name: opts.name || '',
        dir, ax, az,
        rx: opts.rx ?? opts.r, rz: opts.rz ?? opts.r,
        height: opts.height,
        footprint: opts.footprint || 'oval',
        profile: opts.profile || 'straight',
        topScale: opts.topScale ?? 1,
    };
}

// A point `x` units along the side axis and `z` along the forward axis from an obstacle's center
// (for placing small extra shapes next to a bigger one).
export function offsetDir(o, x, z, R) {
    const t = add(mult(x, o.ax), mult(z, o.az));
    const d = length(t);
    if (d < 1e-6) return o.dir;
    return normalize(add(mult(Math.cos(d / R), o.dir), mult(Math.sin(d / R), normalize(t))));
}

// Older obstacles written as { dir, radius, topRadius, height } still work: they become cones.
export function asShape(o) {
    if (o.ax) return o;
    if (!o._shape) {
        o._shape = makeObstacle(o.dir, {
            r: o.radius, height: o.height, profile: 'cone',
            topScale: o.radius > 0 ? Math.min(1, (o.topRadius ?? o.radius) / o.radius) : 1,
        });
    }
    return o._shape;
}

// How much of the footprint is left at height h (1 at the ground, 0 at or above the top).
export function profileScale(o, h) {
    if (h >= o.height) return 0;
    const t = Math.max(0, h) / o.height;
    if (o.profile === 'dome') return Math.sqrt(1 - t * t);
    if (o.profile === 'cone') return 1 - (1 - o.topScale) * t;
    return 1;
}

// Where a direction `up` lies in the obstacle's footprint, as "footprint units":
// < 1 = inside the footprint grown by `margin`, 1 = on its edge.
// Distances are measured along the surface at radius R (the planet radius plus the height we're at),
// because the drawn objects stand straight up out of the surface.
export function footprintDist(o, up, R, margin, scale = 1) {
    const c = Math.max(-1, Math.min(1, dot(up, o.dir)));
    const d = subtract(up, mult(c, o.dir));
    const len = length(d);
    if (len < 1e-6) return 0;
    const k = Math.acos(c) * R / len;              // tangent offset -> surface distance
    const x = dot(d, o.ax) * k, z = dot(d, o.az) * k;
    const rx = o.rx * scale + margin, rz = o.rz * scale + margin;
    return o.footprint === 'rect'
        ? Math.max(Math.abs(x) / rx, Math.abs(z) / rz)
        : Math.hypot(x / rx, z / rz);
}

// Height of the obstacle's top surface under `up` (or -Infinity if `up` is outside it).
// `margin` widens the footprint: the player's feet (for standing) or body (for blocking).
export function surfaceHeight(o, up, R, margin) {
    const e = footprintDist(o, up, R, margin);
    if (e > 1) return -Infinity;
    if (o.profile === 'dome') return o.height * Math.sqrt(1 - e * e);
    if (o.profile === 'cone') {
        if (e <= o.topScale) return o.height;
        return o.height * (1 - e) / (1 - o.topScale);
    }
    return o.height;
}

// ---- small helpers ----
function tangentPart(v, up) {
    const t = subtract(v, mult(dot(v, up), up));
    return length(t) < 1e-6 ? anyTangent(up) : normalize(t);
}
function anyTangent(up) {
    const ref = Math.abs(up[1]) < 0.95 ? vec3(0, 1, 0) : vec3(1, 0, 0);
    return normalize(cross(ref, up));
}
