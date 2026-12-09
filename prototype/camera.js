// camera.js
// Smoothed follow camera built with lookAt(). Toggles between ortho() and perspective().

export class Camera {
    constructor() {
        this.useOrtho = true;
        this.zoom = 6;             // ortho half-height (and distance scale)
        this.currentZoom = 6;
        this.eye = vec3(0, 20, -10);
        this.at = vec3(0, 6, 0);
        this.upv = vec3(0, 1, 0);
        this.snapNext = true;      // jump straight to the target on the first frame / reset
        this.view = 'follow';      // 'follow' (behind/above the player) or 'front' (2nd person: looking back at the player)
    }

    // target = { pos, up, forward, zoomScale, upOffset, backOffset }
    //   upOffset / backOffset: how far above / behind the target the camera sits.
    //   Normal walking uses a high view (10 up, 7 back); parkour uses a lower one so heights are readable.
    update(dt, target) {
        let z = this.zoom * (target.zoomScale || 1);
        const d = z / 6;
        const upOff = target.upOffset ?? 10, backOff = target.backOffset ?? 7;
        let desiredEye = add(target.pos, add(mult(upOff * d, target.up), mult(-backOff * d, target.forward)));
        let desiredAt = target.pos;
        // scripted shots (secret.js cutscene) give the eye and look-at points directly, in perspective
        if (target.eye) { desiredEye = target.eye; desiredAt = target.at ?? target.pos; }
        this.forcePerspective = !!target.perspective;
        // ...or a fixed orthographic close-up (the rune dials in runes.js: looks almost 2D)
        this.forceOrtho = !!target.ortho;
        if (target.ortho) z = target.orthoZoom;

        // 2nd-person view: the camera stands IN FRONT of the player, a bit above head height,
        // and looks back at the astronaut's face. It turns with the player, so W walks toward the screen.
        // Only used while walking around (target.playerView); flights, the cave puzzle and the escape keep their cameras.
        if (this.view === 'front' && target.playerView) {
            desiredEye = add(target.pos, add(mult(1.4 * d, target.up), mult(4.2 * d, target.forward)));
            desiredAt = add(target.pos, mult(0.85, target.up));      // aim at the chest/head, not the feet
            z = 2.0 * d;                                              // closer framing in ortho mode
        }

        const k = this.snapNext ? 1 : 1 - Math.exp(-5 * dt);   // frame-rate independent smoothing
        this.snapNext = false;
        this.eye = mix(this.eye, desiredEye, k);
        this.at = mix(this.at, desiredAt, k);
        this.upv = normalize(mix(this.upv, target.up, k));
        this.currentZoom += (z - this.currentZoom) * k;
    }

    viewMatrix() {
        return lookAt(this.eye, this.at, this.upv);
    }

    projectionMatrix(aspect) {
        const z = this.currentZoom;
        return (this.useOrtho || this.forceOrtho) && !this.forcePerspective
            ? ortho(-z * aspect, z * aspect, -z, z, 0.1, 300)
            : perspective(50, aspect, 0.1, 300);
    }
}
