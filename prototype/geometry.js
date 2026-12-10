// geometry.js
// Our own vertex data (positions, normals, texture coordinates) + VAO/VBO creation + procedural textures.

// ---------- Upload to GPU ----------
// data = { positions: [[x,y,z,1],...], normals: [[x,y,z],...], texCoords: [[u,v],...] }
export function createMesh(gl, renderer, data, mode = gl.TRIANGLES) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const n = data.positions.length;
    const normals = data.normals || data.positions.map(() => [0, 1, 0]);
    const texCoords = data.texCoords || data.positions.map(() => [0, 0]);

    attach(gl, renderer.attribs.position, data.positions, 4);
    attach(gl, renderer.attribs.normal, normals, 3);
    attach(gl, renderer.attribs.texCoord, texCoords, 2);

    gl.bindVertexArray(null);
    return { vao, count: n, mode };
}

function attach(gl, loc, arr, size) {
    if (loc < 0) return;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, flatten(arr), gl.STATIC_DRAW);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(loc);
}

// ---------- Sphere by recursive tetrahedron subdivision (Ch. 6) ----------
export function sphereData(subdivisions) {
    const positions = [], normals = [], texCoords = [];

    const a = vec4(0.0, 0.0, -1.0, 1);
    const b = vec4(0.0, 0.942809, 0.333333, 1);
    const c = vec4(-0.816497, -0.471405, 0.333333, 1);
    const d = vec4(0.816497, -0.471405, 0.333333, 1);

    function uvOf(p) {
        const u = 0.5 - Math.atan2(p[2], p[0]) / (2 * Math.PI);   // minus so images are not mirrored
        const v = 0.5 + Math.asin(Math.max(-1, Math.min(1, p[1]))) / Math.PI;
        return [u, v];
    }

    function triangle(p1, p2, p3) {
        const uvs = [uvOf(p1), uvOf(p2), uvOf(p3)];
        // fix the texture seam where u wraps from 1 back to 0
        const us = uvs.map(t => t[0]);
        if (Math.max(...us) - Math.min(...us) > 0.5) uvs.forEach(t => { if (t[0] < 0.5) t[0] += 1.0; });
        for (const [p, t] of [[p1, uvs[0]], [p2, uvs[1]], [p3, uvs[2]]]) {
            positions.push([p[0], p[1], p[2], 1.0]);
            normals.push([p[0], p[1], p[2]]);        // on a unit sphere, normal == position
            texCoords.push(t);
        }
    }

    function divide(p1, p2, p3, count) {
        if (count > 0) {
            const ab = normalize(mix(p1, p2, 0.5), true);
            const ac = normalize(mix(p1, p3, 0.5), true);
            const bc = normalize(mix(p2, p3, 0.5), true);
            divide(p1, ab, ac, count - 1);
            divide(ab, p2, bc, count - 1);
            divide(bc, p3, ac, count - 1);
            divide(ab, bc, ac, count - 1);
        } else {
            triangle(p1, p2, p3);
        }
    }

    divide(a, b, c, subdivisions);
    divide(d, c, b, subdivisions);
    divide(a, d, b, subdivisions);
    divide(a, c, d, subdivisions);

    return { positions, normals, texCoords };
}

// ---------- Unit cube centered at origin ----------
export function cubeData() {
    const v = [
        [-.5, -.5,  .5], [ .5, -.5,  .5], [ .5,  .5,  .5], [-.5,  .5,  .5],
        [-.5, -.5, -.5], [ .5, -.5, -.5], [ .5,  .5, -.5], [-.5,  .5, -.5],
    ];
    const faces = [
        { idx: [0, 1, 2, 3], n: [ 0,  0,  1] },
        { idx: [1, 5, 6, 2], n: [ 1,  0,  0] },
        { idx: [5, 4, 7, 6], n: [ 0,  0, -1] },
        { idx: [4, 0, 3, 7], n: [-1,  0,  0] },
        { idx: [3, 2, 6, 7], n: [ 0,  1,  0] },
        { idx: [4, 5, 1, 0], n: [ 0, -1,  0] },
    ];
    const quadUV = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const positions = [], normals = [], texCoords = [];
    for (const f of faces) {
        for (const k of [0, 1, 2, 0, 2, 3]) {        // two triangles per face
            const p = v[f.idx[k]];
            positions.push([p[0], p[1], p[2], 1.0]);
            normals.push(f.n);
            texCoords.push(quadUV[k]);
        }
    }
    return { positions, normals, texCoords };
}

//Repurposing cube for the sake of a small vent floor
export function ventBaseData() {
    const v = [
        [-.5,  -.5,  .5],  // 0: front-bottom-left  (wide base)
        [ .5,  -.5,  .5],  // 1: front-bottom-right (wide base)
        [ .25,  .5,  .25], // 2: front-top-right    (narrow top)
        [-.25,  .5,  .25], // 3: front-top-left     (narrow top)

        // BACK FACE (z is negative)
        [-.5,  -.5, -.5],  // 4: back-bottom-left   (wide base)
        [ .5,  -.5, -.5],  // 5: back-bottom-right  (wide base)
        [ .25,  .5, -.25], // 6: back-top-right     (narrow top)
        [-.25,  .5, -.25], // 7: back-top-left      (narrow top)
    ];
    const faces = [
        { idx: [0, 1, 2, 3], n: [ 0,  0,  1] },
        { idx: [1, 5, 6, 2], n: [ 1,  0,  0] },
        { idx: [5, 4, 7, 6], n: [ 0,  0, -1] },
        { idx: [4, 0, 3, 7], n: [-1,  0,  0] },
        { idx: [3, 2, 6, 7], n: [ 0,  1,  0] },
        { idx: [4, 5, 1, 0], n: [ 0, -1,  0] },
    ];
    const quadUV = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const positions = [], normals = [], texCoords = [];
    for (const f of faces) {
        for (const k of [0, 1, 2, 0, 2, 3]) {        // two triangles per face
            const p = v[f.idx[k]];
            positions.push([p[0], p[1], p[2], 1.0]);
            normals.push(f.n);
            texCoords.push(quadUV[k]);
        }
    }
    return { positions, normals, texCoords };
}



// ---------- Frustum (cone with the tip cut off) for the volcano ----------
// Bottom radius 1 at y=0, top radius `topR` at y=1, open top (the crater).
export function frustumData(topR = 0.4, segments = 28) {
    const positions = [], normals = [], texCoords = [];
    const k = topR - 1.0;                         // change in radius per unit height
    for (let i = 0; i < segments; i++) {
        const t0 = (i / segments) * 2 * Math.PI, t1 = ((i + 1) / segments) * 2 * Math.PI;
        const corner = (t, y) => {
            const r = 1.0 + k * y;
            const n = normalize(vec3(Math.cos(t), -k, Math.sin(t)));   // side normal tilts upward
            positions.push([r * Math.cos(t), y, r * Math.sin(t), 1.0]);
            normals.push([n[0], n[1], n[2]]);
            texCoords.push([t / (2 * Math.PI) * 3, y]);
        };
        corner(t0, 0); corner(t1, 0); corner(t1, 1);
        corner(t0, 0); corner(t1, 1); corner(t0, 1);
    }
    return { positions, normals, texCoords };
}

export function pyramidData() {

    const v = [
        [-0.5, -0.5,  0.5], // 0: front-bottom-left
        [ 0.5, -0.5,  0.5], // 1: front-bottom-right
        [ 0.5, -0.5, -0.5], // 2: back-bottom-right
        [-0.5, -0.5, -0.5], // 3: back-bottom-left
        [ 0.0,  0.5,  0.0]  // 4: top-center (apex)
    ];
    const faces = [
        { idx: [0, 1, 4, 4], n: [ 0.0, 0.4472, 0.8944]},  // Front triangle
        { idx: [1, 2, 4, 4], n: [ 0.8944, 0.4472, 0.0]},  // Right triangle
        { idx: [2, 3, 4, 4], n: [ 0.0, 0.4472, -0.8944]},   // Back triangle
        { idx: [3, 0, 4, 4], n: [ 0.0, -1.0, 0.0]},   // Left triangle
        { idx: [3, 2, 1, 0], n: [ 0.0, -1.0, 0.0]}  // Bottom quad
    ];
    const quadUV = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const positions = [], normals = [], texCoords = [];
    for (const f of faces) {
        for (const k of [0, 1, 2, 0, 2, 3]) {// two triangles per face
            const p = v[f.idx[k]];
            positions.push([p[0], p[1], p[2], 1.0]);
            normals.push(f.n);
            texCoords.push(quadUV[k]);
        }
    }
    return { positions, normals, texCoords };
}


export function buildingPyramidData() {
    const v = [
        // BOTTOM BASE (y = -0.5)
        [-0.75, -0.75,  0.75], // 0: front-bottom-left
        [ 0.75, -0.75,  0.75], // 1: front-bottom-right
        [ 0.75, -0.75, -0.75], // 2: back-bottom-right
        [-0.75, -0.75, -0.75], // 3: back-bottom-left

        // TOP BASE (y = 0.5)
        [-0.2, 2,  0.1], // 4: front-top-left
        [ 0.2, 2,  0.1], // 5: front-top-right
        [ 0.2, 2, -0.1], // 6: back-top-right
        [-0.2, 2, -0.1], // 7: back-top-left

        // DOORWAY VERTICES (sitting perfectly on the sloped front wall)
        [-0.20, -0.75,  0.75 ], // 8: door bottom-left
        [ 0.20, -0.75,  0.75 ], // 9: door bottom-right
        [ 0.15,  0.25,  0.514], // 10: door top-right
        [-0.15,  0.25,  0.514]  // 11: door top-left
    ];

 
    const nFront  = getNormal(v[0], v[1], v[5]);
    const nRight  = getNormal(v[1], v[2], v[6]);
    const nBack   = getNormal(v[2], v[3], v[7]);
    const nLeft   = getNormal(v[3], v[0], v[4]);
    const nTop    = [0, 1, 0];  // Flat top always points straight up
    const nBottom = [0, -1, 0]; // Flat bottom always points straight down

    const faces = [
        // FRONT FACE (Split for doorway)
        { idx: [0, 8, 11, 4],  n: nFront }, // Left of door
        { idx: [9, 1, 5, 10],  n: nFront }, // Right of door
        { idx: [11, 10, 5, 4], n: nFront }, // Above door

        // THE REST OF THE SHAPE
        { idx: [1, 2, 6, 5], n: nRight },  // Right face
        { idx: [2, 3, 7, 6], n: nBack },   // Back face
        { idx: [3, 0, 4, 7], n: nLeft },   // Left face
        { idx: [4, 5, 6, 7], n: nTop },    // Top face
        { idx: [3, 2, 1, 0], n: nBottom }  // Bottom face
    ];


    const quadUV = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const positions = [], normals = [], texCoords = [];
    for (const f of faces) {
        for (const k of [0, 1, 2, 0, 2, 3]) {// two triangles per face
            const p = v[f.idx[k]];
            positions.push([p[0], p[1], p[2], 1.0]);
            normals.push(f.n);
            texCoords.push(quadUV[k]);
        }
    }
    return { positions, normals, texCoords };
}

    // Helper to calculate normal using MVnew.js functions
function getNormal(p1, p2, p3) {
        // Convert raw arrays to MVnew vec3 objects
    let t1 = vec3(p1[0], p1[1], p1[2]);
    let t2 = vec3(p2[0], p2[1], p2[2]);
    let t3 = vec3(p3[0], p3[1], p3[2]);
    // U = p2 - p1, V = p3 - p1
    let u = subtract(t2, t1);
    let v_vec = subtract(t3, t1);
    // Cross product and normalize
    let n = normalize(cross(u, v_vec));
    
    // Return as a standard array so it pushes to your normals array correctly
    return [n[0], n[1], n[2]];
}
// ---------- 3D five-point star (collectible ship parts) ----------
export function starData(points = 5, outer = 0.5, inner = 0.22, rimZ = 0.08, tipZ = 0.2) {
    const rim = [];
    for (let i = 0; i < points * 2; i++) {
        const ang = Math.PI / 2 + i * Math.PI / points;
        const r = (i % 2 === 0) ? outer : inner;
        rim.push([r * Math.cos(ang), r * Math.sin(ang)]);
    }
    const tris = [];
    const n = rim.length;
    const front = [0, 0, tipZ], back = [0, 0, -tipZ];
    for (let i = 0; i < n; i++) {
        const p = rim[i], q = rim[(i + 1) % n];
        const pf = [p[0], p[1], rimZ], qf = [q[0], q[1], rimZ];
        const pb = [p[0], p[1], -rimZ], qb = [q[0], q[1], -rimZ];
        tris.push([front, pf, qf]);       // front face (CCW from +z)
        tris.push([back, qb, pb]);        // back face (CCW from -z)
        tris.push([pf, pb, qb]);          // side walls (outward)
        tris.push([pf, qb, qf]);
    }
    return flatShaded(tris);
}

// ---------- Crystal (stretched octahedron) for Arterium ore ----------
// Unit-ish size: radius 1 at the middle, tip at y = 1, flat bottom at y = 0.
export function crystalData() {
    const tip = [0, 1, 0], base = [0, 0, 0];
    const ring = [];
    for (let i = 0; i < 6; i++) {
        const a = (i / 6) * 2 * Math.PI;
        ring.push([Math.cos(a), 0.35, Math.sin(a)]);
    }
    const tris = [];
    for (let i = 0; i < 6; i++) {
        const p = ring[i], q = ring[(i + 1) % 6];
        tris.push([tip, q, p]);          // upper faces (CCW from outside)
        tris.push([base, p, q]);         // lower faces
    }
    return flatShaded(tris);
}

// Computes one normal per triangle (faceted look).
function flatShaded(tris) {
    const positions = [], normals = [], texCoords = [];
    for (const [a, b, c] of tris) {
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        let nx = u[1] * v[2] - u[2] * v[1];
        let ny = u[2] * v[0] - u[0] * v[2];
        let nz = u[0] * v[1] - u[1] * v[0];
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len; ny /= len; nz /= len;
        for (const p of [a, b, c]) {
            positions.push([p[0], p[1], p[2], 1.0]);
            normals.push([nx, ny, nz]);
            texCoords.push([p[0] + 0.5, p[1] + 0.5]);
        }
    }
    return { positions, normals, texCoords };
}

// ---------- Starfield points on a big sphere ----------
export function starfieldData(count, radius, rand = Math.random) {
    const positions = [];
    for (let i = 0; i < count; i++) {
        const z = rand() * 2 - 1;
        const t = rand() * Math.PI * 2;
        const s = Math.sqrt(1 - z * z);
        positions.push([radius * s * Math.cos(t), radius * z, radius * s * Math.sin(t), 1.0]);
    }
    return { positions };
}

// ---------- Procedural textures (no image files needed, so no CORS issues) ----------
function hash(i, j, seed) {
    const h = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453;
    return h - Math.floor(h);
}

// Tileable value noise
function valueNoise(x, y, freq, seed) {
    const fx = x * freq, fy = y * freq;
    const i0 = Math.floor(fx), j0 = Math.floor(fy);
    const tx = fx - i0, ty = fy - j0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const w = (i) => ((i % freq) + freq) % freq;
    const h00 = hash(w(i0), w(j0), seed), h10 = hash(w(i0 + 1), w(j0), seed);
    const h01 = hash(w(i0), w(j0 + 1), seed), h11 = hash(w(i0 + 1), w(j0 + 1), seed);
    const top = h00 + (h10 - h00) * sx;
    const bot = h01 + (h11 - h01) * sx;
    return top + (bot - top) * sy;
}

function uploadTexture(gl, size, data) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    return tex;
}


// ---------- Image textures (custom art) ----------
// Loads an image file (png/jpg) into a texture.
// Images load asynchronously, so we return `fallback` right away and draw with it until the
// image arrives. Then we upload the image INTO THE SAME texture object, so every material that
// already points at it switches over automatically. If the file can't load, the fallback stays.
export function loadImageTexture(gl, url, fallback) {
    const tex = fallback || uploadTexture(gl, 1, new Uint8Array([255, 0, 255, 255])); // magenta = "missing"
    const img = new Image();
    img.onload = () => {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);    // images are stored top-down; GL's v goes bottom-up
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.generateMipmap(gl.TEXTURE_2D);                 // WebGL 2 allows any image size, not just powers of 2
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        console.log(`Loaded texture ${url} (${img.width}x${img.height})`);
    };
    img.onerror = () => console.warn(`Could not load texture "${url}", keeping the placeholder. 
        Check the path, and make sure you're using a local server.`);
    img.src = url;
    return tex;
}

// ---------- Text texture (e.g. the shop sign) ----------
// Draws text on a 2D canvas and uploads the canvas as a WebGL texture.
export function makeTextTexture(gl, text, w = 512, h = 128) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#2a1650'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ff7ab0'; ctx.lineWidth = 10; ctx.strokeRect(5, 5, w - 10, h - 10);
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 4);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
}

export function makeRockTexture(gl, size = 256) {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const u = x / size, v = y / size;
            let n = 0.5 * valueNoise(u, v, 8, 1) + 0.25 * valueNoise(u, v, 16, 2)
                  + 0.125 * valueNoise(u, v, 32, 3) + 0.0625 * valueNoise(u, v, 64, 4);
            n = n / 0.9375;
            const k = (y * size + x) * 4;
            data[k]     = 90 + 150 * n;
            data[k + 1] = 80 + 130 * n;
            data[k + 2] = 100 + 140 * n;
            data[k + 3] = 255;
        }
    }
    return uploadTexture(gl, size, data);
}

export function makeHullTexture(gl, size = 128) {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const seam = (x % 32 < 2) || (y % 32 < 2);
            const rivet = ((x % 32) - 6) ** 2 + ((y % 32) - 6) ** 2 < 4;
            let c = 220 - 30 * hash(Math.floor(x / 32), Math.floor(y / 32), 9);
            if (seam) c = 120;
            if (rivet) c = 160;
            const k = (y * size + x) * 4;
            data[k] = c; data[k + 1] = c; data[k + 2] = c + 10; data[k + 3] = 255;
        }
    }
    return uploadTexture(gl, size, data);
}


