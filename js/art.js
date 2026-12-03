// Native 640 x 360 pixel art. All world coordinates and raster marks are integral.
export const WORLD = {
  width: 640, height: 360,
  spawn: { x: 320, y: 280 },
  bounds: { left: 60, right: 580, top: 151, bottom: 334 },
  door: { x: 320, y: 143, approach: { x: 320, y: 167 }, radius: 44 },
  ai: { x: 516, y: 190, approach: { x: 516, y: 222 }, radius: 52 },
  obstacles: [
    { x: 482, y: 155, width: 66, height: 42 },
    { x: 80, y: 278, width: 48, height: 38 }
  ]
};

export const COURSE_WORLD = {
  ...WORLD,
  bounds: { left: 60, right: 580, top: 134, bottom: 334 },
  obstacles: [{ x: 248, y: 172, width: 144, height: 34 }]
};

const C = {
  black: '#080d13', outline: '#090f16', ink: '#101923',
  deep: '#1c2b31', wall: '#30434a', panel: '#3b4d58',
  bevel: '#53646b', edge: '#71848a', muted: '#8b9c9c',
  floor: '#2a3f43', grout: '#18292f', cyan: '#79d6c7',
  cyanDim: '#478980', white: '#e7e4d0', pale: '#c2d4c7',
  yellow: '#d3a657', rust: '#95684f', skin: '#d2baa1',
  skinShade: '#827e79', hair: '#202b35', hairLight: '#3d4a55',
  cloth: '#596384', clothLight: '#a2b3cf', boot: '#222333'
};

let lobbyBackground = null;
let courseBackground = null;
let props = null;
const characterCache = new Map();
let guideCache = null;
const whaleCache = new Map();
const HERO_COLORS = {
  male: { coat: '#bc9257', shade: '#806446', light: '#edc489', trim: '#e3d6b9', hair: '#3c3038', hairLight: '#775864', hairShade: '#292630' },
  female: { coat: '#9066a6', shade: '#604c7d', light: '#cc9bc5', trim: '#f2d8d2', hair: '#bfc4df', hairLight: '#f0e8f2', hairShade: '#7b82ac' }
};

function surface(width, height) {
  const canvas = typeof document !== 'undefined'
    ? document.createElement('canvas')
    : new OffscreenCanvas(width, height);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

function box(ctx, x, y, width, height, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height));
}

function line(ctx, x0, y0, x1, y1, color) {
  x0 = Math.round(x0); y0 = Math.round(y0);
  x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
  let error = dx + dy;
  ctx.fillStyle = color;
  for (;;) {
    ctx.fillRect(x0, y0, 1, 1);
    if (x0 === x1 && y0 === y1) break;
    const twice = 2 * error;
    if (twice >= dy) { error += dy; x0 += sx; }
    if (twice <= dx) { error += dx; y0 += sy; }
  }
}

// Scanline polygons and ellipses deliberately avoid antialiased vector edges.
function polygon(ctx, points, color) {
  const top = Math.min(...points.map(p => p[1]));
  const bottom = Math.max(...points.map(p => p[1]));
  ctx.fillStyle = color;
  for (let y = Math.ceil(top); y < bottom; y++) {
    const hits = [];
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const a = points[i], b = points[j];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
        hits.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
      }
    }
    hits.sort((a, b) => a - b);
    for (let i = 0; i + 1 < hits.length; i += 2) {
      const left = Math.ceil(hits[i]), right = Math.floor(hits[i + 1]);
      if (right >= left) ctx.fillRect(left, y, right - left + 1, 1);
    }
  }
}

function ellipse(ctx, x, y, rx, ry, color, thickness = 0) {
  x = Math.round(x); y = Math.round(y);
  rx = Math.max(1, Math.round(rx)); ry = Math.max(1, Math.round(ry));
  const innerX = Math.max(0, rx - thickness), innerY = Math.max(0, ry - thickness);
  ctx.fillStyle = color;
  for (let row = -ry; row <= ry; row++) {
    const extent = Math.floor(rx * Math.sqrt(Math.max(0, 1 - row * row / (ry * ry))));
    if (thickness > 0 && innerX > 0 && innerY > 0 && Math.abs(row) <= innerY) {
      const hole = Math.floor(innerX * Math.sqrt(Math.max(0, 1 - row * row / (innerY * innerY))));
      if (extent > hole) {
        ctx.fillRect(x - extent, y + row, extent - hole, 1);
        ctx.fillRect(x + hole + 1, y + row, extent - hole, 1);
      }
    } else {
      ctx.fillRect(x - extent, y + row, extent * 2 + 1, 1);
    }
  }
}

function bolts(ctx, x, y, width, height, color = C.edge) {
  for (const [bx, by] of [[x, y], [x + width - 2, y], [x, y + height - 2], [x + width - 2, y + height - 2]]) {
    box(ctx, bx, by, 2, 2, C.outline);
    box(ctx, bx, by, 1, 1, color);
  }
}

function plate(ctx, x, y, width, height, color = C.panel) {
  box(ctx, x, y, width, height, C.outline);
  box(ctx, x + 1, y + 1, width - 2, height - 2, color);
  box(ctx, x + 2, y + 1, width - 4, 1, C.bevel);
  box(ctx, x + 1, y + 2, 1, height - 4, C.bevel);
  box(ctx, x + 2, y + height - 2, width - 3, 1, C.deep);
  bolts(ctx, x + 3, y + 3, width - 6, height - 6);
}

function seeded(seed) {
  let value = seed >>> 0;
  return () => { value = (Math.imul(value, 1664525) + 1013904223) >>> 0; return value / 4294967296; };
}

function grain(ctx, seed, amount, left, top, width, height, colors) {
  const random = seeded(seed);
  for (let i = 0; i < amount; i++) {
    const x = left + Math.floor(random() * width);
    const y = top + Math.floor(random() * height);
    box(ctx, x, y, random() > 0.94 ? 2 : 1, 1, colors[Math.floor(random() * colors.length)]);
  }
}

function floorGrid(ctx, horizon, course = false) {
  box(ctx, 0, horizon, 640, 360 - horizon, course ? '#111d28' : C.floor);
  const rows = course ? [137, 155, 179, 210, 250, 300, 359] : [151, 169, 192, 221, 256, 300, 359];
  const ends = [-410, -180, 20, 176, 320, 464, 620, 820, 1050];
  for (let i = 0; i < ends.length - 1; i++) {
    if (i % 2) {
      polygon(ctx, [[320 + (ends[i] - 320) * 0.12, horizon], [320 + (ends[i + 1] - 320) * 0.12, horizon], [ends[i + 1], 360], [ends[i], 360]], course ? '#14212c' : '#1a2833');
    }
  }
  for (const end of ends) line(ctx, 320 + (end - 320) * 0.12, horizon, end, 359, C.grout);
  for (const y of rows) {
    box(ctx, 0, y, 640, 1, C.grout);
    box(ctx, 0, y + 1, 640, 1, course ? '#1b2d39' : '#22323e');
  }
  grain(ctx, course ? 174 : 92, 760, 49, horizon + 3, 542, 350 - horizon, ['#1d2c37', '#14212c', '#24333e']);
}

function door(ctx, x, y, width, height, small = false) {
  const mid = x + Math.floor(width / 2);
  polygon(ctx, [[x + 7, y], [x + width - 8, y], [x + width, y + 9], [x + width, y + height], [x, y + height], [x, y + 9]], C.outline);
  polygon(ctx, [[x + 9, y + 3], [x + width - 10, y + 3], [x + width - 4, y + 10], [x + width - 4, y + height - 3], [x + 4, y + height - 3], [x + 4, y + 10]], C.bevel);
  box(ctx, x + 8, y + 10, width - 16, height - 13, C.deep);
  box(ctx, x + 10, y + 12, width - 20, height - 17, '#293a46');
  polygon(ctx, [[x + 11, y + 12], [mid - 2, y + 12], [mid - 2, y + height - 7], [x + 11, y + height - 7]], '#263540');
  box(ctx, mid - 1, y + 12, 3, height - 16, C.black);
  box(ctx, mid, y + 16, 1, height - 22, C.cyanDim);
  for (const side of [x + 12, mid + 7]) {
    box(ctx, side, y + 22, Math.floor(width / 2) - 19, 2, '#17252f');
    box(ctx, side, y + height - 23, Math.floor(width / 2) - 19, 2, '#17252f');
    box(ctx, side + 1, y + height - 20, Math.floor(width / 2) - 21, 1, C.edge);
  }
  if (!small) {
    for (const px of [x + 1, x + width - 5]) {
      for (let py = y + 19; py < y + height - 11; py += 15) {
        box(ctx, px, py, 4, 6, C.ink);
        box(ctx, px + 1, py, 2, 2, C.yellow);
      }
    }
    box(ctx, mid - 12, y - 4, 25, 4, C.outline);
    box(ctx, mid - 8, y - 3, 5, 1, C.cyanDim);
    box(ctx, mid + 4, y - 3, 5, 1, C.cyanDim);
  }
  box(ctx, x - 3, y + height - 1, width + 6, 3, C.outline);
  box(ctx, x + 2, y + height - 1, width - 4, 1, C.edge);
}

function buildLobby() {
  const { canvas, ctx } = surface(640, 360);
  box(ctx, 0, 0, 640, 360, C.black);
  floorGrid(ctx, 143);
  // Stepped overhead bulkhead and the recessed rear wall.
  box(ctx, 33, 23, 574, 120, C.wall);
  box(ctx, 48, 37, 544, 103, '#2a3d43');
  for (const x of [53, 107, 222, 408, 532, 582]) {
    box(ctx, x, 30, 7, 116, C.ink);
    box(ctx, x + 1, 32, 2, 109, C.bevel);
    box(ctx, x + 5, 34, 1, 106, '#111b25');
    box(ctx, x - 1, 134, 10, 10, C.panel);
  }
  box(ctx, 50, 132, 540, 10, C.deep);
  box(ctx, 51, 140, 538, 2, C.outline);
  box(ctx, 57, 143, 526, 1, '#46535c');
  for (const y of [48, 79, 111]) box(ctx, 60, y, 521, 1, '#15212c');
  plate(ctx, 120, 56, 84, 63, '#1b2b37');
  box(ctx, 129, 65, 66, 8, C.ink);
  box(ctx, 131, 67, 61, 1, C.bevel);
  for (let y = 83; y < 108; y += 5) {
    box(ctx, 132, y, 25, 2, C.deep);
    box(ctx, 164, y, 26, 2, C.deep);
  }
  plate(ctx, 438, 65, 82, 45, '#1c2b36');
  box(ctx, 447, 74, 61, 21, C.ink);
  for (let x = 451; x < 505; x += 7) box(ctx, x, 77, 2, 14, '#283a46');
  box(ctx, 447, 101, 21, 1, C.cyanDim);
  // Ceiling pipes and restrained rectangular luminaires.
  box(ctx, 32, 23, 576, 8, C.outline);
  box(ctx, 43, 24, 554, 2, C.bevel);
  box(ctx, 0, 6, 640, 6, '#15212a');
  box(ctx, 0, 7, 640, 1, '#34424c');
  for (const x of [75, 234, 402, 560]) {
    box(ctx, x, 4, 6, 11, C.outline);
    box(ctx, x + 1, 6, 1, 7, C.edge);
  }
  for (const x of [149, 430]) {
    box(ctx, x - 3, 27, 68, 7, C.black);
    box(ctx, x, 29, 60, 2, x < 300 ? '#e2bc79' : '#bca1dc');
    box(ctx, x + 3, 31, 54, 1, x < 300 ? '#8b6a43' : '#655377');
  }
  for (const x of [145, 154, 163]) {
    box(ctx, x, 116, 3, 26, C.outline);
    box(ctx, x, 118, 1, 22, C.bevel);
  }
  line(ctx, 514, 113, 564, 113, C.outline);
  line(ctx, 564, 113, 564, 174, C.outline);
  line(ctx, 515, 114, 563, 114, C.bevel);
  line(ctx, 563, 114, 563, 173, C.bevel);
  door(ctx, 279, 49, 82, 94);
  box(ctx, 282, 53, 2, 85, '#c59052');
  box(ctx, 356, 53, 2, 85, '#568f90');
  for (let i = 0; i < 5; i++) { box(ctx, 134 + i * 10, 70, 5, 2, i % 2 ? '#c38b76' : '#8fcdb4'); }
  box(ctx, 451, 78, 3, 13, '#a2c5a3');
  box(ctx, 465, 81, 3, 10, '#cdae6e');
  box(ctx, 479, 76, 3, 15, '#ac91c7');
  // Dark side walls frame the playable floor instead of concealing it.
  polygon(ctx, [[0, 20], [32, 31], [52, 143], [45, 360], [0, 360]], '#0f1923');
  polygon(ctx, [[640, 20], [608, 31], [588, 143], [595, 360], [640, 360]], '#101a24');
  line(ctx, 32, 34, 52, 142, '#34424e');
  line(ctx, 52, 145, 45, 359, '#283946');
  line(ctx, 608, 34, 588, 142, '#34424e');
  line(ctx, 588, 145, 595, 359, '#283946');
  box(ctx, 21, 65, 8, 63, C.black);
  box(ctx, 22, 67, 2, 58, '#324551');
  box(ctx, 611, 65, 8, 63, C.black);
  box(ctx, 615, 67, 2, 58, '#324551');
  // Inset maintenance routes and a few genuine wear marks.
  for (let y = 164; y < 280; y += 19) box(ctx, 319, y, 2, 5, '#29414d');
  for (const x of [72, 568]) {
    box(ctx, x, 158, 2, 169, '#101c26');
    for (const y of [178, 229, 281, 323]) box(ctx, x - 1, y, 4, 2, C.cyanDim);
  }
  for (const [x, y, w] of [[240, 211, 17], [390, 274, 24], [179, 305, 12], [432, 180, 11]]) {
    line(ctx, x, y, x + w, y - 1, '#30414b');
    line(ctx, x + w, y - 1, x + w + 4, y - 4, '#30414b');
  }
  // Cable route stays beside the workbench, clear of the walking lane.
  line(ctx, 538, 191, 560, 209, C.black);
  line(ctx, 560, 209, 582, 209, C.black);
  line(ctx, 539, 190, 561, 208, '#35444d');
  box(ctx, 51, 337, 538, 4, '#0e1822');
  box(ctx, 52, 337, 536, 1, '#34424c');
  box(ctx, 49, 341, 542, 19, '#0c1620');
  box(ctx, 54, 347, 532, 1, '#16242f');
  grain(ctx, 312, 240, 50, 37, 540, 101, ['#1a2732', '#25343f', '#2a3842']);
  return canvas;
}

function lens(ctx, x, y, radius) {
  ellipse(ctx, x, y + 1, radius + 4, radius + 4, C.outline);
  ellipse(ctx, x, y, radius + 3, radius + 3, '#3a4852');
  ellipse(ctx, x, y, radius + 1, radius + 1, '#16232e');
  ellipse(ctx, x, y, radius, radius, C.white, 3);
  ellipse(ctx, x, y, radius - 4, radius - 4, C.black);
  ellipse(ctx, x, y, radius - 5, radius - 5, '#101923', 1);
  box(ctx, x - 1, y - radius - 3, 2, 5, C.deep);
  box(ctx, x - 1, y + radius - 1, 2, 5, C.deep);
  box(ctx, x - radius - 3, y - 1, 5, 2, C.deep);
  box(ctx, x + radius - 1, y - 1, 5, 2, C.deep);
  box(ctx, x - radius - 3, y, 1, 1, C.muted);
  box(ctx, x + radius + 3, y, 1, 1, C.muted);
}

function buildProps() {
  const bench = surface(80, 90), crates = surface(60, 63);
  const b = bench.ctx;
  b.save();
  b.translate(0, 24);
  // The guide's humanoid projection rises from this compact workbench.
  box(b, 10, 19, 59, 7, C.black);
  box(b, 11, 20, 58, 3, '#53616a');
  polygon(b, [[8, 22], [67, 22], [73, 31], [5, 31]], C.bevel);
  box(b, 5, 31, 69, 6, C.outline);
  box(b, 7, 32, 65, 2, '#73818a');
  box(b, 8, 38, 5, 24, C.outline);
  box(b, 9, 39, 2, 20, C.edge);
  box(b, 64, 38, 5, 24, C.outline);
  box(b, 65, 39, 2, 20, C.edge);
  plate(b, 21, 39, 34, 19, '#25343f');
  box(b, 24, 44, 27, 1, C.outline);
  box(b, 35, 46, 7, 1, C.muted);
  box(b, 24, 51, 27, 1, C.outline);
  box(b, 35, 53, 7, 1, C.muted);
  ellipse(b, 40, 23, 20, 4, '#101e2c');
  ellipse(b, 40, 22, 17, 3, '#567dc0', 1);
  box(b, 28, 22, 25, 1, '#8bc6eb');
  plate(b, 45, 21, 13, 6, '#2e3f4a');
  line(b, 35, 27, 42, 27, C.pale);
  box(b, 35, 26, 2, 3, C.edge);
  line(b, 60, 26, 64, 28, C.muted);
  box(b, 60, 25, 2, 2, C.muted);
  b.restore();
  const c = crates.ctx;
  // Closed, stacked utility containers. No shop silhouettes or loot sparkle.
  polygon(c, [[3, 20], [40, 20], [53, 29], [16, 29]], '#47545b');
  polygon(c, [[3, 21], [16, 29], [16, 57], [3, 48]], '#263641');
  box(c, 16, 29, 38, 29, C.outline);
  box(c, 18, 31, 34, 24, '#2e3d48');
  box(c, 19, 32, 32, 1, '#53616a');
  box(c, 21, 35, 4, 17, '#1e2c37');
  box(c, 45, 35, 4, 17, '#1e2c37');
  box(c, 30, 39, 11, 6, C.outline);
  box(c, 33, 40, 5, 1, C.edge);
  bolts(c, 19, 33, 32, 20);
  polygon(c, [[9, 4], [30, 4], [39, 10], [18, 10]], '#4b5961');
  polygon(c, [[9, 5], [18, 11], [18, 23], [9, 17]], '#25353f');
  plate(c, 18, 10, 22, 15, '#34434d');
  box(c, 26, 15, 6, 3, C.ink);
  box(c, 28, 15, 2, 1, C.muted);
  return { bench: bench.canvas, crates: crates.canvas };
}

function bodyFront(ctx, frame, back, female) {
  const p = HERO_COLORS[female ? 'female' : 'male'];
  const leftFoot = frame ? 23 : 24, rightFoot = frame ? 24 : 23;
  box(ctx, 5, 18, 3, leftFoot - 17, C.outline);
  box(ctx, 9, 18, 3, rightFoot - 17, C.outline);
  box(ctx, 6, 19, 2, leftFoot - 19, '#33414f');
  box(ctx, 9, 19, 2, rightFoot - 19, '#485563');
  box(ctx, 4, leftFoot, 4, 2, C.outline);
  box(ctx, 9, rightFoot, 4, 2, C.outline);
  box(ctx, 5, leftFoot, 3, 1, C.boot);
  box(ctx, 10, rightFoot, 2, 1, '#3a4650');
  polygon(ctx, [[5, 10], [11, 10], [13, 12], [14, 18], [12, 20], [4, 20], [2, 18], [3, 12]], C.outline);
  box(ctx, 4, 12, 8, 7, p.coat);
  box(ctx, 4, 12, 2, 5, p.shade);
  box(ctx, 6, 17, 6, 2, p.shade);
  box(ctx, 10, 13, 2, 4, p.light);
  const arm = frame ? 1 : 0;
  box(ctx, 3, 12 + arm, 2, 5, p.shade);
  box(ctx, 3, 17 + arm, 2, 2, C.skinShade);
  box(ctx, 12, 13 - arm, 2, 4, p.coat);
  box(ctx, 12, 17 - arm, 2, 2, C.skin);
  box(ctx, 3, 16 + arm, 2, 1, p.trim);
  box(ctx, 12, 16 - arm, 2, 1, p.trim);
  if (back) {
    box(ctx, 5, 13, 6, 1, p.light);
    box(ctx, 8, 14, 1, 4, '#344452');
  } else {
    box(ctx, 8, 12, 1, 6, '#182935');
    box(ctx, 9, 13, 1, 4, p.light);
    box(ctx, 5, 10, 3, 2, p.trim);
    box(ctx, 9, 10, 3, 2, p.trim);
    box(ctx, 8, 10, 1, 2, C.outline);
  }
}

function headFront(ctx, female, back) {
  const p = HERO_COLORS[female ? 'female' : 'male'];
  const outline = female
    ? [[5, 0], [10, 0], [10, 1], [12, 1], [12, 2], [13, 2], [13, 10], [12, 10], [12, 12], [10, 12], [10, 10], [5, 10], [5, 12], [3, 12], [3, 10], [2, 10], [2, 3], [3, 3], [3, 1], [5, 1]]
    : [[5, 0], [10, 0], [10, 1], [12, 1], [12, 3], [13, 3], [13, 8], [12, 8], [12, 9], [4, 9], [4, 8], [3, 8], [3, 3], [4, 3], [4, 1], [5, 1]];
  polygon(ctx, outline, C.outline);
  if (female) {
    if (back) polygon(ctx, [[3, 3], [12, 3], [14, 9], [14, 18], [12, 20], [10, 18], [5, 19], [2, 17], [2, 8]], C.outline);
    else {
      polygon(ctx, [[3, 3], [5, 4], [5, 17], [4, 19], [2, 17], [2, 8]], C.outline);
      polygon(ctx, [[11, 4], [13, 4], [14, 9], [14, 18], [12, 20], [11, 17]], C.outline);
    }
    box(ctx, 3, 5, 10, back ? 13 : 4, p.hairShade);
  }
  box(ctx, female ? 3 : 4, 3, female ? 9 : 8, female ? 7 : 5, p.hair);
  box(ctx, 5, 1, 5, 2, p.hairShade);
  box(ctx, 4, 3, 2, 1, p.hairLight);
  box(ctx, 9, 2, 2, 1, p.hairLight);
  if (back) {
    box(ctx, 5, 4, 6, female ? 13 : 4, p.hairShade);
    box(ctx, 8, 3, 1, female ? 14 : 5, p.hair);
    box(ctx, 5, female ? 17 : 8, 5, 1, p.hairShade);
    if (female) {
      box(ctx, 3, 7, 2, 10, p.hair);
      box(ctx, 10, 6, 2, 11, p.hair);
      box(ctx, 5, 5, 1, 10, p.hairLight);
      box(ctx, 11, 9, 1, 7, p.hairLight);
      box(ctx, 6, 15, 4, 1, p.hair);
    }
  } else {
    box(ctx, 5, 4, 6, 5, C.skin);
    box(ctx, 5, 7, 1, 2, C.skinShade);
    box(ctx, 6, 9, 4, 1, C.skinShade);
    box(ctx, 4, 4, female ? 4 : 3, 2, p.hair);
    box(ctx, 8, 3, 4, 2, p.hair);
    box(ctx, female ? 7 : 6, 5, 1, 1, p.hair);
    box(ctx, 6, 6, 1, 1, '#35434b');
    box(ctx, 10, 6, 1, 1, '#35434b');
    box(ctx, 8, 8, 1, 1, '#8e8981');
    if (female) {
      box(ctx, 3, 7, 2, 10, p.hair);
      box(ctx, 12, 6, 2, 12, p.hair);
      box(ctx, 3, 9, 1, 6, p.hairLight);
      box(ctx, 12, 9, 1, 7, p.hairShade);
      box(ctx, 12, 7, 2, 1, '#edc98c');
    } else {
      box(ctx, 4, 6, 1, 2, C.skinShade);
      box(ctx, 11, 6, 1, 2, C.skinShade);
    }
  }
}

function sideCharacter(ctx, female, frame) {
  const p = HERO_COLORS[female ? 'female' : 'male'];
  if (female) {
    polygon(ctx, [[4, 3], [8, 4], [9, 14], [7, 19], [3, 20], [2, 17], [3, 7]], C.outline);
    box(ctx, 3, 6, 4, 12, p.hairShade);
  }
  const frontX = frame ? 8 : 9, rearX = frame ? 5 : 6;
  box(ctx, rearX, 18, 3, 6, C.outline);
  box(ctx, rearX + 1, 19, 2, 4, '#2d3d4a');
  box(ctx, rearX - 1, 23, 5, 2, C.outline);
  box(ctx, frontX, 18, 3, 7, C.outline);
  box(ctx, frontX, 19, 2, 5, '#485563');
  box(ctx, frontX, 24, 5, 2, C.outline);
  box(ctx, frontX + 1, 24, 3, 1, '#47555f');
  polygon(ctx, [[6, 10], [10, 10], [12, 12], [12, 19], [5, 20], [4, 17], [5, 12]], C.outline);
  box(ctx, 6, 12, 5, 7, p.coat);
  box(ctx, 10, 12, 1, 6, p.light);
  box(ctx, 6, 11, 5, 1, p.trim);
  const armY = frame ? 13 : 12;
  box(ctx, 6, armY, 3, 6, p.shade);
  box(ctx, 6, armY + 5, 3, 1, p.trim);
  box(ctx, 6, armY + 6, 2, 2, C.skinShade);
  polygon(ctx, female
    ? [[5, 0], [10, 0], [10, 1], [12, 1], [12, 4], [13, 5], [13, 8], [11, 9], [11, 11], [9, 11], [9, 10], [4, 11], [3, 9], [3, 3], [4, 1]]
    : [[5, 0], [10, 0], [10, 1], [12, 1], [12, 4], [13, 5], [13, 8], [11, 9], [10, 10], [5, 9], [4, 7], [3, 5], [4, 2]], C.outline);
  box(ctx, 5, 2, 7, 5, p.hair);
  box(ctx, 5, 1, 5, 2, p.hairShade);
  box(ctx, 4, 3, 2, 1, p.hairLight);
  box(ctx, 8, 4, 4, 5, C.skin);
  box(ctx, 12, 6, 1, 2, C.skin);
  box(ctx, 10, 5, 1, 1, '#35434b');
  box(ctx, 8, 5, 1, 3, C.skinShade);
  box(ctx, 9, 9, 2, 1, C.skinShade);
  box(ctx, 5, 3, female ? 5 : 4, 3, p.hair);
  box(ctx, 10, 3, 2, 1, p.hair);
  if (female) {
    box(ctx, 3, 6, 4, 12, p.hair);
    box(ctx, 3, 10, 1, 7, p.hairLight);
    box(ctx, 6, 8, 1, 9, p.hairShade);
    box(ctx, 6, 8, 2, 1, '#edc98c');
  }
}

function characterSprite(gender, direction, frame) {
  const female = gender === 'female';
  const dir = ['up', 'down', 'left', 'right'].includes(direction) ? direction : 'down';
  const key = `${female ? 'f' : 'm'}:${dir}:${frame}`;
  if (characterCache.has(key)) return characterCache.get(key);
  const { canvas, ctx } = surface(16, 26);
  if (dir === 'left' || dir === 'right') {
    ctx.save();
    if (dir === 'left') { ctx.translate(16, 0); ctx.scale(-1, 1); }
    sideCharacter(ctx, female, frame);
    ctx.restore();
  } else {
    bodyFront(ctx, frame, dir === 'up', female);
    headFront(ctx, female, dir === 'up');
  }
  characterCache.set(key, canvas);
  return canvas;
}

/** x/y is the center of the character's feet; integer walkPhase selects two frames. */
export function drawCharacter(ctx, x, y, gender, direction = 'down', walkPhase = 0) {
  if (!ctx) return;
  x = Math.round(x); y = Math.round(y);
  const frame = Math.abs(Math.floor(Number(walkPhase) || 0)) % 2;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = 0.55;
  ellipse(ctx, x, y - 1, 11, 3, C.black);
  ctx.globalAlpha = 1;
  ctx.drawImage(characterSprite(gender, direction, frame), x - 12, y - 39, 24, 39);
  ctx.restore();
}

function floorGlow(ctx, x, y, rx, ry, strength = 1) {
  ctx.save();
  for (let i = 3; i > 0; i--) {
    ctx.globalAlpha = (0.025 + (3 - i) * 0.014) * strength;
    ellipse(ctx, x, y, rx + i * 4, ry + i * 2, C.cyan);
  }
  ctx.restore();
}

function interaction(ctx, target, nearest, hovered, time) {
  const near = nearest === target, hover = hovered === target;
  if (!near && !hover) return;
  const x = target === 'ai' ? WORLD.ai.x : WORLD.door.x;
  const y = target === 'ai' ? 202 : 151;
  ctx.save();
  ctx.globalAlpha = (near ? 0.66 : 0.32) + Math.sin(time * 2) * 0.035;
  ellipse(ctx, x, y, target === 'ai' ? 34 : 33, 8, near ? '#93bac0' : C.cyanDim, 1);
  box(ctx, x - 2, y + 8, 5, 1, C.white);
  ctx.restore();
}

function whaleSprite(frame = 0) {
  if (whaleCache.has(frame)) return whaleCache.get(frame);
  const { canvas, ctx: c } = surface(34, 26);
  const blue = '#5574f0', dark = '#344fb0', light = '#99baff';
  polygon(c, [[1, 9], [4, 5], [10, 3], [17, 3], [22, 6], [25, 11], [26, 8], [25, 4], [26, 1], [29, 4], [31, 3], [33, 1], [33, 6], [30, 10], [29, 16], [25, 20], [19, 23], [10, 23], [4, 20], [1, 16]], '#172c51');
  polygon(c, [[2, 10], [5, 6], [11, 4], [18, 5], [23, 9], [25, 14], [27, 12], [28, 8], [26, 4], [29, 6], [32, 4], [31, 7], [28, 10], [28, 16], [24, 19], [18, 22], [10, 22], [5, 19], [2, 15]], blue);
  polygon(c, [[3, 13], [6, 16], [11, 19], [19, 20], [25, 17], [23, 20], [18, 22], [10, 22], [5, 19]], dark);
  polygon(c, [[3, 11], [6, 11], [10, 13], [13, 16], [17, 18], [22, 19], [18, 20], [11, 20], [7, 18], [4, 15]], '#f0f5ec');
  line(c, 6, 6, 12, 5, light);
  box(c, 4, 8, 2, 1, '#7a9cf7');
  polygon(c, [[13, 16], [17, 17], [18 + frame, 21], [15, 24], [12, 21]], dark);
  polygon(c, [[14, 16], [16, 18], [16 + frame, 21], [14, 22], [13, 20]], blue);
  box(c, 7, 8, 3, 3, '#eff5ff');
  box(c, 7, 9, 1, 2, '#142b55');
  box(c, 8, 8, 1, 1, '#ffffff');
  box(c, 4, 13, 2, 1, '#c9ddf0');
  box(c, 24, 16, 3, 1, '#7694fa');
  whaleCache.set(frame, canvas);
  return canvas;
}

function guideSprite() {
  if (guideCache) return guideCache;
  const { canvas, ctx: c } = surface(48, 64);
  const outline = '#14233d', blue = '#4565ae', light = '#7faee8', white = '#e1eced';
  // Whale tail, long blue hair and fins establish the shared DeepSeek motif.
  polygon(c, [[34, 46], [39, 45], [42, 40], [40, 35], [44, 36], [47, 32], [47, 40], [44, 44], [43, 51], [37, 55], [33, 53]], outline);
  polygon(c, [[35, 47], [40, 47], [43, 42], [43, 39], [46, 36], [46, 40], [42, 46], [41, 50], [37, 53], [34, 52]], blue);
  polygon(c, [[11, 12], [36, 12], [41, 25], [42, 45], [37, 52], [30, 51], [22, 49], [11, 51], [5, 46], [6, 28]], outline);
  polygon(c, [[10, 18], [37, 18], [39, 34], [38, 45], [35, 49], [28, 47], [16, 47], [9, 49], [7, 44], [8, 30]], '#304779');
  polygon(c, [[8, 26], [13, 22], [14, 40], [11, 46], [8, 43]], light);
  polygon(c, [[35, 23], [38, 28], [39, 42], [35, 47], [33, 42]], '#75a6dd');
  box(c, 11, 30, 2, 12, '#5685c5');
  box(c, 35, 31, 1, 11, '#b0d8e8');
  // Boots, uniform and a white apron keep the silhouette readable at game size.
  box(c, 15, 56, 6, 6, outline); box(c, 27, 56, 6, 6, outline);
  box(c, 15, 57, 5, 3, '#b9d0dc'); box(c, 28, 57, 4, 3, '#b9d0dc');
  box(c, 13, 61, 9, 2, '#0b1526'); box(c, 27, 61, 9, 2, '#0b1526');
  polygon(c, [[17, 33], [31, 33], [34, 39], [37, 54], [33, 60], [15, 60], [10, 55], [14, 39]], outline);
  polygon(c, [[17, 35], [30, 35], [32, 43], [35, 55], [31, 58], [17, 58], [12, 55], [16, 43]], '#34518c');
  polygon(c, [[18, 38], [29, 38], [29, 45], [32, 54], [28, 57], [19, 57], [16, 54], [19, 45]], white);
  box(c, 18, 54, 12, 2, '#a8c5d5');
  for (const x of [14, 19, 24, 29, 33]) box(c, x, 57, 3, 2, '#c4d8e1');
  polygon(c, [[14, 35], [18, 36], [17, 42], [12, 44], [9, 40]], white);
  polygon(c, [[30, 36], [34, 35], [39, 38], [37, 42], [32, 41]], white);
  box(c, 9, 42, 4, 4, '#efd4bb');
  polygon(c, [[36, 39], [40, 36], [43, 36], [44, 39], [40, 42], [37, 42]], '#efd4bb');
  box(c, 40, 35, 2, 3, '#f9e6d2');
  polygon(c, [[18, 34], [24, 38], [29, 34], [29, 39], [24, 41], [18, 38]], '#f4f2e6');
  polygon(c, [[20, 37], [24, 39], [27, 37], [28, 41], [24, 40], [20, 41]], blue);
  box(c, 23, 39, 2, 4, '#203c70');
  c.drawImage(whaleSprite(), 0, 0, 34, 26, 20, 47, 8, 6);
  // Face with large cyan eyes, framed by the longer stepped fringe.
  polygon(c, [[13, 13], [34, 13], [37, 20], [35, 29], [30, 34], [18, 34], [12, 29], [10, 21]], outline);
  polygon(c, [[14, 16], [32, 16], [35, 21], [33, 28], [29, 32], [19, 32], [14, 28], [12, 21]], '#efd9c7');
  box(c, 16, 22, 5, 6, outline); box(c, 28, 22, 5, 6, outline);
  box(c, 17, 23, 3, 4, '#56acdf'); box(c, 29, 23, 3, 4, '#56acdf');
  box(c, 17, 22, 2, 2, '#f7f7ed'); box(c, 29, 22, 2, 2, '#f7f7ed');
  box(c, 18, 26, 2, 1, '#b0e9ee'); box(c, 30, 26, 2, 1, '#b0e9ee');
  box(c, 15, 28, 3, 1, '#d9a7a7'); box(c, 31, 28, 3, 1, '#d9a7a7');
  box(c, 23, 30, 3, 1, '#af838a');
  polygon(c, [[7, 18], [9, 10], [15, 6], [25, 5], [34, 7], [39, 13], [40, 21], [36, 25], [33, 18], [29, 14], [28, 21], [25, 18], [23, 12], [20, 18], [16, 21], [14, 17], [11, 25], [7, 24]], outline);
  polygon(c, [[9, 17], [11, 11], [16, 8], [25, 7], [33, 9], [37, 14], [38, 20], [36, 21], [33, 16], [29, 11], [27, 17], [24, 11], [22, 10], [19, 16], [16, 18], [14, 14], [12, 20], [9, 22]], blue);
  line(c, 13, 12, 19, 9, '#6b91cd'); line(c, 29, 9, 35, 13, '#8bb7e5');
  box(c, 10, 18, 2, 11, '#456caa'); box(c, 36, 21, 2, 9, '#5d8ec5');
  // Ear fins, white headband and a small blue bow echo the supplied persona.
  polygon(c, [[8, 19], [4, 18], [0, 22], [5, 25], [9, 24]], outline);
  polygon(c, [[7, 20], [4, 20], [2, 22], [6, 23], [8, 22]], '#7698cf');
  polygon(c, [[38, 19], [43, 18], [47, 21], [44, 25], [39, 24]], outline);
  polygon(c, [[39, 20], [43, 20], [45, 21], [43, 23], [39, 22]], '#7698cf');
  for (const [x, y, w] of [[12, 6, 4], [16, 4, 4], [20, 3, 5], [25, 4, 5], [30, 6, 4], [34, 9, 3]]) {
    box(c, x - 1, y - 1, w + 2, 5, outline);
    box(c, x, y, w, 3, white);
    box(c, x, y + 3, w, 1, '#9cb8d4');
  }
  polygon(c, [[36, 15], [41, 12], [43, 17], [39, 19], [44, 21], [40, 24], [36, 20]], '#152f60');
  box(c, 37, 17, 4, 3, '#739cdb');
  guideCache = canvas;
  return canvas;
}

export function drawGuidePortrait(canvas) {
  const c = canvas?.getContext?.('2d');
  if (!c) return;
  c.save(); c.imageSmoothingEnabled = false;
  c.clearRect(0, 0, canvas.width, canvas.height);
  box(c, 0, 0, canvas.width, canvas.height, '#112433');
  for (let y = 7; y < canvas.height; y += 7) box(c, 4, y, canvas.width - 8, 1, '#19364a');
  const scale = Math.max(1, Math.floor(Math.min(canvas.width / 48, canvas.height / 64)));
  const x = Math.floor((canvas.width - 48 * scale) / 2), y = Math.floor((canvas.height - 64 * scale) / 2);
  c.drawImage(guideSprite(), x, y, 48 * scale, 64 * scale);
  box(c, 3, 3, 6, 1, '#80b5d6'); box(c, 3, 3, 1, 6, '#80b5d6');
  box(c, canvas.width - 9, canvas.height - 4, 6, 1, '#80b5d6');
  c.restore();
}

function drawGuide(ctx, x, feet, time) {
  const bob = Math.round(Math.sin(time * 1.8));
  ctx.save(); ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = .22;
  polygon(ctx, [[x - 16, feet], [x - 10, feet - 25], [x + 10, feet - 25], [x + 16, feet]], '#71a9e5');
  ctx.globalAlpha = .97;
  ctx.drawImage(guideSprite(), Math.round(x - 24), Math.round(feet - 64 + bob));
  ctx.globalAlpha = .22;
  box(ctx, x - 14, feet - 17 + Math.floor(time * 3) % 14, 28, 1, '#b0dce8');
  ctx.restore();
}

export function drawCompanion(ctx, companion, time = 0, direction = 'left') {
  if (!companion) return;
  const x = Math.round(companion.x);
  const ground = Math.round(companion.y);
  const y = ground - 32 + Math.round(Math.sin(time * 2.4) * 2);
  ctx.save();
  ctx.globalAlpha = 0.45;
  ellipse(ctx, x, ground + 1, 9, 2, C.black);
  ctx.globalAlpha = 1;
  ctx.translate(x, y);
  if (direction === 'right') ctx.scale(-1, 1);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(whaleSprite(Math.floor(time * 3) % 2), -15, 0, 30, 24);
  ctx.restore();
}

function playerFrom(state) {
  const p = state && state.player ? state.player : WORLD.spawn;
  return {
    x: Number.isFinite(p.x) ? p.x : WORLD.spawn.x,
    y: Number.isFinite(p.y) ? p.y : WORLD.spawn.y,
    gender: p.gender === 'female' ? 'female' : 'male',
    direction: p.direction || 'down',
    moving: !!p.moving,
    walkPhase: Number.isFinite(p.walkPhase) ? p.walkPhase : null
  };
}

function begin(ctx, background) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = 1;
  ctx.drawImage(background, 0, 0);
}

export function drawLobby(ctx, state = {}, timeSeconds = 0) {
  if (!ctx) return;
  if (!lobbyBackground) lobbyBackground = buildLobby();
  if (!props) props = buildProps();
  const time = Number.isFinite(timeSeconds) ? timeSeconds : 0;
  const player = playerFrom(state);
  begin(ctx, lobbyBackground);
  ctx.save(); ctx.globalAlpha = 0.08;
  ellipse(ctx, 179, 153, 82, 15, '#efb954'); ellipse(ctx, 469, 153, 74, 13, '#b198ed');
  ctx.restore();
  floorGlow(ctx, WORLD.ai.x, 200, 29, 5, 0.7);
  floorGlow(ctx, 320, 149, 24, 3, 0.55);
  interaction(ctx, 'ai', state.nearest, state.hovered, time);
  interaction(ctx, 'door', state.nearest, state.hovered, time);
  // Ground-contact y establishes all occlusion, including walking behind props.
  const actors = [
    { y: 197, draw: () => {
      drawGuide(ctx, 516, 156, time);
      ctx.drawImage(props.bench, 476, 110);
    } },
    { y: 316, draw: () => ctx.drawImage(props.crates, 77, 258) },
    { y: player.y, draw: () => drawCharacter(ctx, player.x, player.y, player.gender, player.direction, player.moving ? (player.walkPhase ?? time * 6) : 0) }
  ];
  if (state.companion) actors.push({ y: state.companion.y, draw: () => drawCompanion(ctx, state.companion, time, player.direction) });
  actors.sort((a, b) => a.y - b.y);
  for (const actor of actors) actor.draw();
  // Slow currents are a handful of pixels, not a whole-screen flashing effect.
  const pulse = Math.floor(time * 2.1) % 29;
  box(ctx, 146 + pulse, 68, 3, 1, '#53727d');
  box(ctx, 320, 72 + Math.floor(time * 2) % 58, 1, 4, '#82adb3');
  ctx.save();
  ctx.globalAlpha = 0.45 + Math.sin(time * 0.8) * 0.035;
  box(ctx, 320, 66, 1, 72, C.cyan);
  ctx.restore();
  ctx.restore();
}

function buildCourse() {
  const { canvas, ctx } = surface(640, 360);
  box(ctx, 0, 0, 640, 360, C.black);
  floorGrid(ctx, 124, true);
  box(ctx, 45, 23, 550, 102, '#14212c');
  box(ctx, 53, 33, 534, 90, '#1b2935');
  box(ctx, 53, 122, 534, 3, C.outline);
  for (const x of [60, 188, 445, 574]) {
    box(ctx, x, 28, 5, 96, C.outline);
    box(ctx, x + 1, 30, 1, 91, C.bevel);
  }
  for (const y of [58, 93]) box(ctx, 68, y, 502, 1, '#14212c');
  door(ctx, 294, 60, 52, 64, true);
  box(ctx, 319, 75, 1, 44, '#547c8a');
  box(ctx, 270, 30, 100, 4, C.outline);
  box(ctx, 281, 31, 78, 1, '#627882');
  // One modest empty platform; the rest is deliberately open learning space.
  polygon(ctx, [[264, 175], [376, 175], [396, 207], [244, 207]], C.outline);
  polygon(ctx, [[264, 172], [376, 172], [396, 201], [244, 201]], '#2b3e4b');
  polygon(ctx, [[268, 175], [372, 175], [387, 197], [253, 197]], '#20313e');
  box(ctx, 248, 202, 144, 3, '#15242f');
  box(ctx, 254, 201, 132, 1, '#657d86');
  box(ctx, 290, 202, 60, 1, '#72999f');
  for (const [x, y] of [[264, 174], [374, 174], [249, 197], [389, 197]]) box(ctx, x, y, 2, 2, '#879b9f');
  polygon(ctx, [[0, 9], [43, 27], [53, 125], [40, 360], [0, 360]], '#0b151f');
  polygon(ctx, [[640, 9], [597, 27], [587, 125], [600, 360], [640, 360]], '#0b151f');
  line(ctx, 43, 27, 53, 124, '#30414d');
  line(ctx, 597, 27, 587, 124, '#30414d');
  for (const x of [74, 565]) {
    for (const y of [155, 205, 269, 325]) box(ctx, x, y, 2, 3, '#375363');
  }
  box(ctx, 44, 341, 552, 19, '#0b151f');
  box(ctx, 48, 341, 544, 1, '#2c3e4b');
  return canvas;
}

export function drawCourse(ctx, state = {}, timeSeconds = 0) {
  if (!ctx) return;
  if (!courseBackground) courseBackground = buildCourse();
  const time = Number.isFinite(timeSeconds) ? timeSeconds : 0;
  const player = playerFrom(state);
  begin(ctx, courseBackground);
  floorGlow(ctx, 320, 127, 19, 3, 0.55);
  floorGlow(ctx, 320, 205, 45, 4, 0.32);
  // Infrequent, dim guide lights keep this room distinct and quiet.
  const tile = Math.floor(time * 0.65) % 4;
  box(ctx, 316, 220 + tile * 22, 8, 1, '#3c6472');
  if (!state.hideParty) {
    const party = [{ y: player.y, draw: () => drawCharacter(ctx, player.x, player.y, player.gender, player.direction, player.moving ? (player.walkPhase ?? time * 6) : 0) }];
    if (state.companion) party.push({ y: state.companion.y, draw: () => drawCompanion(ctx, state.companion, time, player.direction) });
    party.sort((a, b) => a.y - b.y);
    for (const member of party) member.draw();
  }
  ctx.restore();
}

export function drawPortrait(canvas, gender) {
  if (!canvas || typeof canvas.getContext !== 'function') return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const width = canvas.width, height = canvas.height;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, width, height);
  const female = gender === 'female';
  box(ctx, 0, 0, width, height, female ? '#241e37' : '#2c271f');
  box(ctx, 0, height - 3, width, 3, '#253b49');
  const scale = Math.max(1, Math.floor(Math.min(width / 20, height / 30)));
  const center = Math.floor(width / 2);
  const feet = Math.min(height - 5, Math.floor((height + 26 * scale) / 2));
  for (let y = 7; y < height - 6; y += 8) box(ctx, 5, y, width - 10, 1, female ? '#382c4a' : '#423724');
  ctx.globalAlpha = 0.4;
  ellipse(ctx, center, feet - 12 * scale, 9 * scale, 13 * scale, '#29404d');
  ctx.globalAlpha = 1;
  box(ctx, center - 7 * scale, feet + 1, 14 * scale, 1, '#506c77');
  ctx.drawImage(characterSprite(gender, 'down', 0), center - 8 * scale, feet - 26 * scale, 16 * scale, 26 * scale);
  ctx.restore();
}
