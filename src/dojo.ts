import * as THREE from 'three';
import { COLS, ROWS, ranges, type Action, type ActionEvent, type Fighter, type Point } from './rules';

const gold = 0xffd27a;
const blue = 0x8bd5f4;
const red = 0xff8a70;
const ground = (p: Point, height = 0) => new THREE.Vector3(p.x, height, p.y);
const floorClip = [
  new THREE.Plane(new THREE.Vector3(1, 0, 0), .5),
  new THREE.Plane(new THREE.Vector3(-1, 0, 0), COLS - .5),
  new THREE.Plane(new THREE.Vector3(0, 0, 1), .5),
  new THREE.Plane(new THREE.Vector3(0, 0, -1), ROWS - .5),
];
const boxGeometry = new THREE.BoxGeometry();
const cylinderGeometry = new THREE.CylinderGeometry(1, 1, 1, 20);
const sphereGeometry = new THREE.SphereGeometry(1, 20, 14);
const coneGeometry = new THREE.ConeGeometry(1, 1, 20);
const quadGeometry = new THREE.PlaneGeometry(1, 1);
for (const geometry of [boxGeometry, cylinderGeometry, sphereGeometry, coneGeometry, quadGeometry]) geometry.userData.shared = true;

const toonRamp = (() => {
  const texture = new THREE.DataTexture(new Uint8Array([105, 178, 255]), 3, 1, THREE.RedFormat);
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
})();
const outlineMaterial = new THREE.MeshBasicMaterial({ color: 0x17110f, side: THREE.BackSide });
outlineMaterial.userData.shared = true;

function canvasTexture(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;
const dim = (color: number, amount: number) => new THREE.Color(color).multiplyScalar(amount).getHex();
const shade = (color: number, amount: number) => hex(new THREE.Color(color).multiplyScalar(amount).getHex());

// Soft additive textures shared by every sword trail and impact.
const arcTexture = canvasTexture(256, 256, ctx => {
  const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  gradient.addColorStop(0, 'rgba(255,255,255,0)');
  gradient.addColorStop(.5, 'rgba(255,255,255,0)');
  gradient.addColorStop(.8, 'rgba(255,255,255,.45)');
  gradient.addColorStop(.94, 'rgba(255,255,255,1)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);
});
const streakTexture = canvasTexture(256, 64, ctx => {
  const along = ctx.createLinearGradient(0, 0, 256, 0);
  along.addColorStop(0, 'rgba(255,255,255,0)');
  along.addColorStop(.75, 'rgba(255,255,255,.9)');
  along.addColorStop(.96, 'rgba(255,255,255,1)');
  along.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = along;
  ctx.fillRect(0, 0, 256, 64);
  ctx.globalCompositeOperation = 'destination-in';
  const across = ctx.createLinearGradient(0, 0, 0, 64);
  across.addColorStop(0, 'rgba(255,255,255,0)');
  across.addColorStop(.5, 'rgba(255,255,255,1)');
  across.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = across;
  ctx.fillRect(0, 0, 256, 64);
});
const burstTexture = canvasTexture(128, 128, ctx => {
  const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(.25, 'rgba(255,255,255,.7)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#fff';
  for (const angle of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) {
    ctx.save();
    ctx.translate(64, 64);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(-62, 0); ctx.lineTo(0, -3.5); ctx.lineTo(62, 0); ctx.lineTo(0, 3.5);
    ctx.fill();
    ctx.restore();
  }
});
const blobTexture = canvasTexture(64, 64, ctx => {
  const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, 'rgba(0,0,0,.55)');
  glow.addColorStop(.6, 'rgba(0,0,0,.28)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 64);
});
for (const texture of [arcTexture, streakTexture, burstTexture, blobTexture]) texture.userData.shared = true;

type PartOptions = { outline?: number; toon?: boolean; emissive?: number; glow?: number; shadow?: boolean };
function part(parent: THREE.Object3D, geometry: THREE.BufferGeometry, color: number,
  size: [number, number, number], position: [number, number, number], options: PartOptions = {}) {
  const material = options.toon
    ? new THREE.MeshToonMaterial({ color, gradientMap: toonRamp })
    : new THREE.MeshStandardMaterial({ color, roughness: .88, metalness: 0 });
  if (options.emissive !== undefined) {
    material.emissive.setHex(options.emissive);
    material.emissiveIntensity = options.glow ?? 1;
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.scale.set(...size);
  mesh.position.set(...position);
  mesh.castShadow = options.shadow ?? true;
  mesh.receiveShadow = !options.toon;
  if (options.outline) {
    const hull = new THREE.Mesh(geometry, outlineMaterial);
    const t = options.outline;
    hull.scale.set((size[0] + t) / size[0], (size[1] + t) / size[1], (size[2] + t) / size[2]);
    hull.userData.outline = true;
    mesh.add(hull);
  }
  parent.add(mesh);
  return mesh;
}

type Venue = {
  sign: string; fog: number; sky: number; earth: number; sun: number; sunPower: number; fill: number;
  tatami: number; border: number; wood: number; paper: number; paperGlow: number; lantern: number;
  drift: number; driftGlow: boolean; tree: 'sakura' | 'bamboo' | 'banner' | 'maple';
};
const venues: Venue[] = [
  { sign: '河 津 渡 口', fog: 0x1c2e38, sky: 0xcfe6f2, earth: 0x4a4032, sun: 0xffe3b5, sunPower: 2.5, fill: 1.25,
    tatami: 0xc9bd7e, border: 0x23362f, wood: 0x5a3a28, paper: 0xf2e3bd, paperGlow: .42, lantern: 0xffb45e,
    drift: 0xffc6d8, driftGlow: false, tree: 'sakura' },
  { sign: '石 嶺 山 門', fog: 0x1b2a25, sky: 0xd4ecd0, earth: 0x39422f, sun: 0xeaf5d2, sunPower: 2.3, fill: 1.2,
    tatami: 0xb8ba86, border: 0x2a3a26, wood: 0x45503a, paper: 0xdfe6c6, paperGlow: .34, lantern: 0xe9d27a,
    drift: 0xa9cf74, driftGlow: false, tree: 'bamboo' },
  { sign: '臨 川 會 武', fog: 0x14142b, sky: 0x8f9ae0, earth: 0x2a2440, sun: 0xb4c0ff, sunPower: 1.7, fill: .95,
    tatami: 0xa7a58f, border: 0x2b2646, wood: 0x3b3552, paper: 0xf0d9a6, paperGlow: .8, lantern: 0xffa040,
    drift: 0xfff09a, driftGlow: true, tree: 'banner' },
  { sign: '無 心 道 場', fog: 0x2b1716, sky: 0xffc7a0, earth: 0x4a2a20, sun: 0xffab70, sunPower: 2.6, fill: 1.05,
    tatami: 0xc9a870, border: 0x3a1f1c, wood: 0x6a3327, paper: 0xf4cf9a, paperGlow: .55, lantern: 0xff8a3c,
    drift: 0xe9572c, driftGlow: false, tree: 'maple' },
];

function tatamiTexture(venue: Venue) {
  const unit = 112;
  return canvasTexture(COLS * unit, ROWS * unit, ctx => {
    const w = COLS * unit, h = ROWS * unit;
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let row = 0; row < ROWS; row++) {
      for (let col = -(row % 2); col < COLS; col += 2) {
        const x = col * unit, y = row * unit;
        ctx.fillStyle = shade(venue.tatami, .9 + random() * .16);
        ctx.fillRect(x, y, unit * 2, unit);
        ctx.strokeStyle = 'rgba(60,50,20,.07)';
        ctx.lineWidth = 1;
        for (let line = 3; line < unit; line += 4) {
          ctx.beginPath();
          ctx.moveTo(x, y + line); ctx.lineTo(x + unit * 2, y + line);
          ctx.stroke();
        }
        ctx.fillStyle = hex(venue.border);
        ctx.fillRect(x, y, unit * 2, 5);
        ctx.fillRect(x, y + unit - 5, unit * 2, 5);
        ctx.fillStyle = 'rgba(30,24,10,.38)';
        ctx.fillRect(x - 1, y, 3, unit);
      }
    }
    // The dojo crest and a gentle vignette keep the eye on the centre of the floor.
    ctx.strokeStyle = 'rgba(40,30,15,.17)';
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(w / 2, h / 2, unit * 1.7, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(w / 2, h / 2, unit * 1.45, 0, Math.PI * 2); ctx.stroke();
    const vignette = ctx.createRadialGradient(w / 2, h / 2, h * .28, w / 2, h / 2, w * .68);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(10,8,4,.48)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);
  });
}

function plankTexture(venue: Venue) {
  const texture = canvasTexture(512, 512, ctx => {
    let seed = 11;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let row = 0; row < 16; row++) {
      ctx.fillStyle = shade(venue.wood, .78 + random() * .34);
      ctx.fillRect(0, row * 32, 512, 32);
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.fillRect(0, row * 32, 512, 2);
      ctx.fillRect(random() * 512, row * 32, 2, 32);
      ctx.strokeStyle = 'rgba(255,230,190,.05)';
      for (let grain = 0; grain < 4; grain++) {
        ctx.beginPath();
        const y = row * 32 + 5 + random() * 22;
        ctx.moveTo(0, y); ctx.bezierCurveTo(170, y + random() * 5, 340, y - random() * 5, 512, y);
        ctx.stroke();
      }
    }
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  return texture;
}

function shojiTexture(venue: Venue) {
  return canvasTexture(1536, 320, ctx => {
    const glow = ctx.createLinearGradient(0, 0, 0, 320);
    glow.addColorStop(0, shade(venue.paper, .82));
    glow.addColorStop(.55, hex(venue.paper));
    glow.addColorStop(1, shade(venue.paper, .7));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 1536, 320);
    // Silhouettes behind the paper suggest a garden outside.
    ctx.fillStyle = 'rgba(70,55,35,.13)';
    for (let i = 0; i < 9; i++) {
      const x = 80 + i * 175 + (i % 3) * 22;
      ctx.beginPath(); ctx.ellipse(x, 205 - (i % 4) * 22, 74, 46, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(x - 5, 205, 10, 115);
    }
    ctx.fillStyle = hex(venue.wood);
    for (let x = 0; x <= 1536; x += 48) ctx.fillRect(x - 2, 0, 4, 320);
    for (let y = 0; y <= 320; y += 64) ctx.fillRect(0, y - 2, 1536, 4);
    for (let x = 0; x <= 1536; x += 192) ctx.fillRect(x - 8, 0, 16, 320);
    ctx.fillRect(0, 0, 1536, 12);
    ctx.fillStyle = shade(venue.wood, .8);
    ctx.fillRect(0, 262, 1536, 58);
    ctx.fillStyle = 'rgba(0,0,0,.3)';
    for (let x = 0; x <= 1536; x += 192) ctx.fillRect(x + 8, 262, 3, 58);
  });
}

function buildTree(scene: THREE.Group, venue: Venue, x: number, z: number, scale = 1) {
  const tree = new THREE.Group();
  tree.position.set(x, -.3, z);
  tree.scale.setScalar(scale);
  scene.add(tree);
  if (venue.tree === 'bamboo') {
    for (let i = 0; i < 5; i++) {
      const height = 3.2 + (i % 3) * .7, offset = (i - 2) * .32;
      const stem = part(tree, cylinderGeometry, 0x6f8d4c, [.06, height, .06], [offset, height / 2, (i % 2) * .3], { toon: true });
      stem.rotation.z = (i - 2) * .035;
      for (let leaf = 0; leaf < 4; leaf++) {
        const blade = part(tree, sphereGeometry, leaf % 2 ? 0x7ea257 : 0x597c43, [.42, .06, .16],
          [offset + (leaf % 2 ? .3 : -.3), height * (.55 + leaf * .12), (i % 2) * .3], { toon: true });
        blade.rotation.z = leaf % 2 ? -.5 : .5;
      }
    }
    return;
  }
  if (venue.tree === 'banner') {
    part(tree, cylinderGeometry, 0x2a2233, [.06, 4, .06], [0, 2, 0], { toon: true });
    const cloth = part(tree, boxGeometry, 0x6a3f8e, [.9, 2.3, .04], [.5, 2.75, 0], { toon: true });
    cloth.rotation.y = .12;
    part(tree, boxGeometry, 0xe8c56d, [.9, .1, .05], [.5, 3.86, 0], { toon: true });
    const lamp = part(tree, sphereGeometry, venue.lantern, [.28, .34, .28], [-.35, 2.2, .1], { emissive: venue.lantern, glow: 1.6, shadow: false });
    lamp.userData.lamp = true;
    return;
  }
  const leaf = venue.tree === 'sakura' ? [0xffbdd2, 0xffd3e0, 0xf7a8c2] : [0xd9461f, 0xf07a2c, 0xb5331c];
  const trunk = part(tree, cylinderGeometry, 0x3b2a22, [.16, 2.2, .16], [0, 1.1, 0], { toon: true });
  trunk.rotation.z = .12;
  for (const [bx, by, br] of [[-.5, 2.2, .7], [.5, 2.1, .55]] as const) {
    const branch = part(tree, cylinderGeometry, 0x3b2a22, [.07, 1.2, .07], [bx * .6, by, 0], { toon: true });
    branch.rotation.z = -bx * 1.3;
    void br;
  }
  const puffs: [number, number, number, number][] = [
    [0, 3.1, 0, 1.05], [-.95, 2.7, .2, .78], [.9, 2.6, -.2, .8], [.2, 3.7, .1, .7], [-.4, 3.4, -.5, .66], [.65, 3.3, .5, .6],
  ];
  puffs.forEach(([px, py, pz, radius], index) => {
    part(tree, sphereGeometry, leaf[index % 3], [radius, radius * .78, radius], [px, py, pz], { toon: true, shadow: false });
  });
}

function buildRoom(scene: THREE.Group, index: number) {
  const venue = venues[index];
  const box = (color: number, size: [number, number, number], position: [number, number, number], options?: PartOptions) =>
    part(scene, boxGeometry, color, size, position, options);

  const earth = new THREE.Mesh(new THREE.PlaneGeometry(90, 90),
    new THREE.MeshStandardMaterial({ color: venue.earth, roughness: 1 }));
  earth.rotation.x = -Math.PI / 2;
  earth.position.set(5, -.5, 4);
  earth.receiveShadow = true;
  scene.add(earth);

  // Raised wooden veranda around the mats.
  const deck = new THREE.Mesh(new THREE.BoxGeometry(14.2, .36, 12),
    new THREE.MeshStandardMaterial({ map: plankTexture(venue), roughness: .62 }));
  deck.position.set(5, -.2, 3.85);
  deck.receiveShadow = true;
  deck.castShadow = true;
  scene.add(deck);
  box(dim(venue.wood, .55), [14.4, .18, 12.2], [5, -.42, 3.85]);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(COLS, ROWS),
    new THREE.MeshStandardMaterial({ map: tatamiTexture(venue), roughness: .95 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(5, 0, 4);
  floor.receiveShadow = true;
  scene.add(floor);
  for (const x of [-.56, 10.56]) box(venue.border, [.12, .05, 9.24], [x, .005, 4]);
  for (const z of [-.56, 8.56]) box(venue.border, [11.24, .05, .12], [5, .005, z]);

  // Back wall: glowing paper screens between heavy posts.
  const paper = shojiTexture(venue);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(13.4, 2.5), new THREE.MeshStandardMaterial({
    map: paper, emissiveMap: paper, emissive: 0xffffff, emissiveIntensity: venue.paperGlow, roughness: 1,
  }));
  wall.position.set(5, 1.22, -1.75);
  scene.add(wall);
  for (let i = 0; i <= 5; i++) {
    box(venue.wood, [.26, 2.9, .3], [-1.7 + i * 2.68, 1.42, -1.66]);
    box(dim(venue.wood, .7), [.38, .16, .42], [-1.7 + i * 2.68, .05, -1.66]);
  }
  box(dim(venue.wood, .78), [14.3, .34, .5], [5, 2.66, -1.62]);
  box(dim(venue.wood, .5), [15.2, .16, 1.5], [5, 2.92, -1.5]);
  box(dim(venue.wood, .62), [14.9, .12, 1.15], [5, 3.06, -1.6]);

  const sign = canvasTexture(512, 144, ctx => {
    ctx.fillStyle = '#1b1512';
    ctx.fillRect(0, 0, 512, 144);
    ctx.strokeStyle = '#b8935a';
    ctx.lineWidth = 6;
    ctx.strokeRect(9, 9, 494, 126);
    ctx.fillStyle = '#f3d79e';
    ctx.font = '600 68px "Songti SC","Noto Serif CJK SC","Source Han Serif SC",serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(venue.sign, 256, 76);
  });
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(2.5, .7), new THREE.MeshBasicMaterial({ map: sign }));
  plaque.position.set(5, 2.1, -1.48);
  scene.add(plaque);
  box(0x120e0c, [2.62, .82, .08], [5, 2.1, -1.54]);

  // Standing paper lamps at the four corners of the veranda.
  for (const [x, z] of [[-1.35, -.9], [11.35, -.9], [-1.35, 8.9], [11.35, 8.9]] as const) {
    box(dim(venue.wood, .6), [.34, .1, .34], [x, .03, z]);
    box(dim(venue.wood, .7), [.07, .5, .07], [x, .3, z]);
    const lamp = box(venue.lantern, [.3, .44, .3], [x, .75, z], { emissive: venue.lantern, glow: 1.5, shadow: false });
    lamp.userData.lamp = true;
    box(dim(venue.wood, .55), [.38, .06, .38], [x, 1, z]);
  }
  // Sword racks and low rails make the sides read as a training hall.
  for (const x of [-1.5, 11.5]) {
    box(venue.wood, [.12, .12, 6.6], [x, .56, 4]);
    for (const z of [.9, 2.45, 4, 5.55, 7.1]) box(venue.wood, [.13, .62, .13], [x, .28, z]);
  }
  buildTree(scene, venue, -3.4, .6, 1.25);
  buildTree(scene, venue, 13.5, 1.8, 1.1);
  buildTree(scene, venue, -3.9, 6.4, .95);
  buildTree(scene, venue, 13.9, 7.2, 1);
}

type Look = {
  cloth: number; hakama: number; accent: number; hair: number; head: 'band' | 'kasa' | 'knot' | 'tail' | 'elder';
  scale: number;
};
function lookFor(f: Fighter): Look {
  if (f.id === 'player') return { cloth: 0x2f77a8, hakama: 0x1d2c44, accent: 0xf2efe4, hair: 0x1c1a1c, head: 'band', scale: 1 };
  if (f.master) return { cloth: 0xefe7d6, hakama: 0x3a2030, accent: 0xb02a2a, hair: 0xe8e4dc, head: 'elder', scale: 1.14 };
  const tint = ({ ronin1: 0, ronin2: 1, ronin3: 2 } as Record<string, number>)[f.id] ?? 0;
  const base: Record<string, Look> = {
    pursuer: { cloth: [0xb5402f, 0xc25a2a, 0x9c3340][tint], hakama: 0x2c2422, accent: 0xd9b36a, hair: 0x221a16, head: 'kasa', scale: 1 },
    sentinel: { cloth: [0x5f7352, 0x4d6b63, 0x6f7a4a][tint], hakama: 0x27302a, accent: 0xcdbb8a, hair: 0x1d1d1b, head: 'knot', scale: 1.06 },
    flanker: { cloth: [0x6a4a8f, 0x8a4a86, 0x4c4f95][tint], hakama: 0x231f33, accent: 0xd8d0ee, hair: 0x19161f, head: 'tail', scale: .95 },
    charger: { cloth: [0x32343c, 0x40343a, 0x2c3a40][tint], hakama: 0x17181c, accent: 0xc8322e, hair: 0x151515, head: 'knot', scale: 1.08 },
  };
  return base[f.habit ?? 'pursuer'];
}
const lookKey = (f: Fighter) => `${f.id}|${f.habit ?? ''}|${f.master ? 1 : 0}`;

function buildFighter(look: Look, ghost = false) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const rig = new THREE.Group();
  const shadow = new THREE.Mesh(quadGeometry, new THREE.MeshBasicMaterial({
    map: blobTexture, transparent: true, depthWrite: false, opacity: ghost ? .3 : .75,
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = .012;
  shadow.scale.set(1.45, 1.2, 1);
  shadow.userData.keep = true;
  root.add(shadow, body);
  body.add(rig);
  rig.scale.setScalar(1.62 * look.scale);
  const skin = 0xf0c8a0;
  const o = ghost ? {} : { outline: .034 };
  const toon = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, color: number,
    size: [number, number, number], position: [number, number, number], extra: PartOptions = {}) =>
    part(parent, geometry, color, size, position, { toon: true, ...o, ...extra });

  for (const x of [-.11, .11]) toon(rig, boxGeometry, 0x1b1716, [.13, .07, .24], [x, .035, .04]);
  toon(rig, new THREE.CylinderGeometry(.19, .36, .52, 14), look.hakama, [1, 1, .8], [0, .31, 0]);
  toon(rig, cylinderGeometry, look.accent, [.2, .075, .165], [0, .585, 0], { outline: 0 });
  toon(rig, new THREE.CylinderGeometry(.235, .185, .34, 14), look.cloth, [1, 1, .7], [0, .78, 0]);
  toon(rig, boxGeometry, 0xf6efe0, [.085, .2, .03], [0, .84, .148], { outline: 0 });
  toon(rig, sphereGeometry, skin, [.155, .165, .15], [0, 1.085, 0]);
  for (const x of [-.058, .058]) toon(rig, sphereGeometry, 0x1a1414, [.02, .028, .02], [x, 1.095, .14], { outline: 0 });
  if (look.head === 'kasa') {
    toon(rig, sphereGeometry, look.hair, [.158, .1, .155], [0, 1.16, -.02], { outline: 0 });
    toon(rig, coneGeometry, 0xd2b272, [.38, .17, .38], [0, 1.27, 0]);
    toon(rig, cylinderGeometry, 0xa98850, [.385, .018, .385], [0, 1.19, 0], { outline: 0 });
  } else {
    toon(rig, sphereGeometry, look.hair, [.166, .135, .168], [0, 1.135, -.022]);
    if (look.head === 'tail') {
      const tail = toon(rig, sphereGeometry, look.hair, [.055, .2, .055], [0, 1.08, -.2]);
      tail.rotation.x = .5;
      toon(rig, boxGeometry, look.accent, [.3, .09, .1], [0, 1.02, .1], { outline: 0 });
    } else {
      const knot = toon(rig, cylinderGeometry, look.hair, [.04, .13, .04], [0, 1.27, -.06]);
      knot.rotation.x = -.5;
    }
    if (look.head === 'band') {
      toon(rig, cylinderGeometry, look.accent, [.17, .04, .172], [0, 1.15, -.01], { outline: 0 });
      for (const x of [-.03, .04]) {
        const ribbon = toon(rig, boxGeometry, look.accent, [.035, .24, .012], [x, 1.06, -.2], { outline: 0 });
        ribbon.rotation.x = .45 + x * 3;
      }
    }
    if (look.head === 'elder') {
      toon(rig, coneGeometry, look.hair, [.07, .2, .05], [0, .96, .12], { outline: 0 }).rotation.x = Math.PI;
    }
  }
  const offArm = toon(rig, boxGeometry, look.cloth, [.15, .34, .19], [-.3, .74, .03]);
  offArm.rotation.z = -.2;
  toon(rig, sphereGeometry, skin, [.05, .05, .05], [-.345, .56, .05], { outline: 0 });
  const sheath = toon(rig, boxGeometry, 0x1a1516, [.045, .045, .62], [-.23, .54, -.16]);
  sheath.rotation.x = .42;

  const swordArm = new THREE.Group();
  swordArm.position.set(.27, .88, .03);
  rig.add(swordArm);
  const sleeve = toon(swordArm, boxGeometry, look.cloth, [.15, .34, .19], [.01, -.1, .09]);
  sleeve.rotation.x = -.85;
  toon(swordArm, sphereGeometry, skin, [.055, .055, .055], [0, -.19, .24], { outline: 0 });
  const katana = new THREE.Group();
  katana.position.set(0, -.19, .25);
  katana.rotation.x = -.62;
  swordArm.add(katana);
  toon(katana, boxGeometry, 0x231c1c, [.042, .042, .2], [0, 0, -.03]);
  toon(katana, cylinderGeometry, 0xd8b160, [.07, .018, .07], [0, 0, .08], { outline: 0 }).rotation.x = Math.PI / 2;
  const blade = toon(katana, boxGeometry, 0xf4f6f7, [.03, .06, .86], [0, 0, .52], { outline: .028 });
  (blade.material as THREE.MeshToonMaterial).emissive.setHex(0x8fa4ad);
  return { root, body, rig, swordArm, shadow };
}
type Model = ReturnType<typeof buildFighter>;

function circle(p: Point, radius: number, start = 0, sweep = Math.PI * 2) {
  return Array.from({ length: 65 }, (_, i) => {
    const angle = start + i / 64 * sweep;
    return { x: p.x + radius * Math.cos(angle), y: p.y + radius * Math.sin(angle) };
  });
}

function disposeDrawing(group: THREE.Object3D) {
  group.traverse(object => {
    const drawable = object as THREE.Mesh;
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Sprite)) return;
    if (!(object instanceof THREE.Sprite) && !drawable.geometry.userData.shared) drawable.geometry.dispose();
    const material = drawable.material as THREE.Material;
    if (!material.userData.shared) material.dispose();
  });
  group.clear();
}

type Motion = { start: number; duration: number; draw: (t: number) => void; finish?: () => void };
type Unit = Model & {
  key: string; label: HTMLDivElement; tell: HTMLSpanElement; name: HTMLSpanElement; bar: HTMLElement; hp: HTMLSpanElement;
  phase: number; lift: number; height: number;
};
const tellClass = (tell: string) => /蓄|破势/.test(tell) ? 'charge' : /防御/.test(tell) ? 'guard' : /调息/.test(tell) ? 'rest' : 'threat';

export class DojoView {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, .5, 120);
  private cameraHome = new THREE.Vector3();
  private ray = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private rooms = new Map<number, THREE.Group>();
  private drawings = new THREE.Group();
  private effects = new THREE.Group();
  private hud = document.createElement('div');
  private units = new Map<string, Unit>();
  private ghost = buildFighter(lookFor({ id: 'player' } as Fighter), true);
  private motions = new Set<Motion>();
  private fallen = new Set<string>();
  private moving = new Set<string>();
  private overlap = new Map<string, number>();
  private reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private resize: ResizeObserver;
  private sun = new THREE.DirectionalLight(0xffdfaa, 2.4);
  private sky = new THREE.HemisphereLight(0xffffff, 0x444444, 1.2);
  private lamps = [new THREE.PointLight(0xffb45e, 0, 9, 1.6), new THREE.PointLight(0xffb45e, 0, 9, 1.6)];
  private drift: THREE.InstancedMesh;
  private driftState: { x: number; y: number; z: number; vy: number; vx: number; spin: number; angle: number }[] = [];
  private venue = 0;
  private last = performance.now();
  private frozenUntil = 0;
  private shakePower = 0;

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.localClippingEnabled = true;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.canvas = this.renderer.domElement;
    this.hud.className = 'board-hud';
    this.host.replaceChildren(this.canvas, this.hud);

    this.sun.position.set(-2, 13, 9);
    this.sun.target.position.set(5, 0, 4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const shadowCamera = this.sun.shadow.camera;
    shadowCamera.left = -10; shadowCamera.right = 10; shadowCamera.top = 10; shadowCamera.bottom = -10;
    shadowCamera.near = 1; shadowCamera.far = 40;
    this.sun.shadow.bias = -.0004;
    this.sun.shadow.normalBias = .03;
    this.sun.shadow.radius = 4;
    this.lamps[0].position.set(-1.2, 1.3, -.6);
    this.lamps[1].position.set(11.2, 1.3, -.6);
    this.scene.add(this.sky, this.sun, this.sun.target, ...this.lamps, this.drawings, this.effects, this.ghost.root);

    const driftMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false });
    this.drift = new THREE.InstancedMesh(new THREE.PlaneGeometry(.11, .075), driftMaterial, 80);
    this.drift.frustumCulled = false;
    this.scene.add(this.drift);
    for (let i = 0; i < 80; i++) this.driftState.push(this.spawnDrift(true));

    this.ghost.root.traverse(object => {
      if (object instanceof THREE.Mesh && !object.userData.keep) {
        const material = object.material as THREE.Material;
        material.transparent = true;
        material.opacity = .42;
        material.depthWrite = false;
        object.castShadow = false;
      }
    });
    this.setVenue(0);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(host);
    this.fit();
    requestAnimationFrame(this.render);
  }

  private spawnDrift(anywhere = false) {
    return {
      x: -3 + Math.random() * 16, y: anywhere ? Math.random() * 5.5 : 5.5, z: -2 + Math.random() * 12,
      vy: .25 + Math.random() * .35, vx: .15 + Math.random() * .3, spin: 1 + Math.random() * 3, angle: Math.random() * 6,
    };
  }

  /** Places the camera so the whole hall fits, leaving room for the overlaid controls. */
  private fit() {
    const width = this.host.clientWidth, height = this.host.clientHeight;
    if (!width || !height) return;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(width, height, false);
    const style = getComputedStyle(this.host);
    const padTop = parseFloat(style.getPropertyValue('--pad-top')) || 0;
    const padBottom = parseFloat(style.getPropertyValue('--pad-bottom')) || 0;
    const top = 1 - 2 * padTop / height - .02, bottom = -1 + 2 * padBottom / height + .02;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    const elevation = THREE.MathUtils.degToRad(width / height < .9 ? 60 : 42);
    const direction = new THREE.Vector3(0, Math.sin(elevation), Math.cos(elevation));
    const target = new THREE.Vector3(5, .2, 4);
    const marks = [
      [-.9, 0, -.9], [10.9, 0, -.9], [-.9, 0, 8.9], [10.9, 0, 8.9], [-.6, 2.3, -1.6], [10.6, 2.3, -1.6],
    ].map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const look = (distance: number) => {
      this.camera.position.copy(target).addScaledVector(direction, distance);
      this.camera.lookAt(target);
      this.camera.updateMatrixWorld();
      let low = Infinity, high = -Infinity, wide = 0;
      for (const mark of marks) {
        const v = mark.clone().project(this.camera);
        low = Math.min(low, v.y); high = Math.max(high, v.y); wide = Math.max(wide, Math.abs(v.x));
      }
      return { low, high, wide };
    };
    let distance = 20;
    for (let pass = 0; pass < 5; pass++) {
      let near = 5, far = 90;
      for (let i = 0; i < 22; i++) {
        distance = (near + far) / 2;
        const { low, high, wide } = look(distance);
        if (wide <= .97 && high - low <= top - bottom) far = distance; else near = distance;
      }
      distance = far;
      const { low, high } = look(distance);
      const offset = (top + bottom) / 2 - (low + high) / 2;
      if (Math.abs(offset) < .004) break;
      target.z += offset * distance * Math.tan(THREE.MathUtils.degToRad(15)) / Math.sin(elevation);
    }
    look(distance);
    this.cameraHome.copy(this.camera.position);
  }

  setVenue(index: number) {
    this.venue = index;
    for (const room of this.rooms.values()) room.visible = false;
    let room = this.rooms.get(index);
    if (!room) {
      room = new THREE.Group();
      buildRoom(room, index);
      this.rooms.set(index, room);
      this.scene.add(room);
    }
    room.visible = true;
    const venue = venues[index];
    this.scene.background = new THREE.Color(venue.fog);
    this.scene.fog = new THREE.Fog(venue.fog, 26, 58);
    this.sun.color.setHex(venue.sun);
    this.sun.intensity = venue.sunPower;
    this.sky.color.setHex(venue.sky);
    this.sky.groundColor.setHex(venue.earth);
    this.sky.intensity = venue.fill;
    for (const lamp of this.lamps) {
      lamp.color.setHex(venue.lantern);
      lamp.intensity = venue.driftGlow ? 22 : 9;
    }
    const material = this.drift.material as THREE.MeshBasicMaterial;
    material.color.setHex(venue.drift);
    material.blending = venue.driftGlow ? THREE.AdditiveBlending : THREE.NormalBlending;
    material.opacity = venue.driftGlow ? .9 : .95;
  }

  point(event: PointerEvent): Point {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(
      (event.clientX - r.left) / r.width * 2 - 1,
      1 - (event.clientY - r.top) / r.height * 2,
    ), this.camera);
    const hit = this.ray.ray.intersectPlane(this.plane, new THREE.Vector3());
    return hit ? { x: hit.x, y: hit.z } : { x: 5, y: 4 };
  }

  /** Page coordinates of a floor position; used by automated play-throughs. */
  screen(p: Point): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    const v = ground(p).project(this.camera);
    return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height];
  }

  private place(element: HTMLElement, p: Point, height: number, offset = 0) {
    const v = ground(p, height).project(this.camera);
    element.style.left = `${(v.x + 1) * 50}%`;
    element.style.top = `calc(${(1 - v.y) * 50}% + ${offset}px)`;
  }

  private render = (now: number) => {
    requestAnimationFrame(this.render);
    const real = now - this.last;
    const elapsed = Math.min(.05, real / 1000);
    this.last = now;
    if (document.hidden) return;
    // Hit-stop: hold every running animation for a few frames so impacts land.
    const stall = now < this.frozenUntil ? 1 : 1 - this.pace;
    if (stall > 0) for (const motion of this.motions) motion.start += real * stall;
    for (const motion of this.motions) {
      if (now < motion.start) continue;
      const t = THREE.MathUtils.clamp((now - motion.start) / motion.duration, 0, 1);
      motion.draw(t);
      if (t === 1) {
        this.motions.delete(motion);
        motion.finish?.();
      }
    }
    const calm = this.reducedMotion.matches;
    const seconds = now / 1000;
    for (const [id, unit] of this.units) {
      if (!unit.root.visible) continue;
      if (!calm) {
        unit.rig.position.y = Math.sin(seconds * 2.2 + unit.phase) * .014;
        unit.swordArm.rotation.x = Math.sin(seconds * 1.6 + unit.phase) * .05;
      }
      if (!unit.label.hidden) {
        this.place(unit.label, { x: unit.root.position.x, y: unit.root.position.z }, unit.height, -(this.overlap.get(id) ?? 0) * 34);
      }
    }
    if (!calm) {
      const matrix = new THREE.Matrix4(), turn = new THREE.Euler();
      this.driftState.forEach((flake, index) => {
        flake.y -= flake.vy * elapsed;
        flake.x += (flake.vx + Math.sin(seconds + index) * .25) * elapsed;
        flake.angle += flake.spin * elapsed;
        if (flake.y < .02 || flake.x > 14) Object.assign(flake, this.spawnDrift());
        turn.set(flake.angle, flake.angle * .7, index);
        matrix.makeRotationFromEuler(turn).setPosition(flake.x, flake.y, flake.z);
        this.drift.setMatrixAt(index, matrix);
      });
      this.drift.instanceMatrix.needsUpdate = true;
    }
    this.drift.visible = !calm;
    this.camera.position.copy(this.cameraHome);
    if (this.shakePower > .002) {
      this.camera.position.x += (Math.random() - .5) * this.shakePower;
      this.camera.position.y += (Math.random() - .5) * this.shakePower;
      this.shakePower *= Math.pow(.0009, elapsed);
    }
    this.camera.updateMatrixWorld();
    this.renderer.render(this.scene, this.camera);
  };

  private animate(duration: number, draw: Motion['draw'], finish?: Motion['finish'], delay = 0) {
    this.motions.add({ start: performance.now() + delay, duration: Math.max(1, duration), draw, finish });
  }

  /** Holds the animation clock; lets a test or a screenshot inspect one frame. */
  hold(ms: number) { this.frozenUntil = performance.now() + ms; }
  /** Animation speed, 1 = normal. Slow motion is used when inspecting effects. */
  pace = 1;

  private freeze(ms: number) {
    if (!this.reducedMotion.matches) this.frozenUntil = Math.max(this.frozenUntil, performance.now() + ms);
  }

  private shake(power: number) {
    if (!this.reducedMotion.matches) this.shakePower = Math.max(this.shakePower, power);
  }

  private unitFor(f: Fighter) {
    let unit = this.units.get(f.id);
    if (unit && unit.key !== lookKey(f)) {
      unit.root.removeFromParent();
      unit.label.remove();
      this.units.delete(f.id);
      unit = undefined;
    }
    if (!unit) {
      const look = lookFor(f);
      const model = buildFighter(look);
      const label = document.createElement('div');
      label.className = `board-unit ${f.id === 'player' ? 'board-player' : 'board-enemy'}`;
      const tell = document.createElement('span');
      tell.className = 'board-tell';
      const plate = document.createElement('div');
      plate.className = 'board-plate';
      const name = document.createElement('span');
      const track = document.createElement('i');
      const bar = document.createElement('b');
      const hp = document.createElement('span');
      hp.className = 'board-hp';
      track.append(bar);
      plate.append(name, track, hp);
      label.append(tell, plate);
      this.scene.add(model.root);
      this.hud.append(label);
      unit = { ...model, key: lookKey(f), label, tell, name, bar, hp, phase: Math.random() * 6, lift: 0, height: 1.46 * look.scale * 1.62 };
      this.units.set(f.id, unit);
    }
    return unit;
  }

  draw(fighters: Fighter[], preview: Fighter | null, tells: Record<string, string>) {
    disposeDrawing(this.drawings);
    this.ghost.root.visible = Boolean(preview);
    if (preview) {
      this.ghost.root.position.copy(ground(preview));
      this.ghost.root.rotation.y = Math.PI / 2 - preview.facing;
    }
    for (const [id, unit] of this.units) {
      unit.root.visible = this.fallen.has(id);
      unit.label.hidden = true;
    }
    for (const f of fighters) {
      const unit = this.unitFor(f);
      unit.root.visible = true;
      unit.root.rotation.y = Math.PI / 2 - f.facing;
      if (!this.moving.has(f.id)) unit.root.position.copy(ground(f));
      unit.label.hidden = false;
      unit.name.textContent = f.id === 'player' ? '你' : f.name.split('·').at(-1)!;
      unit.hp.textContent = String(f.hp);
      unit.bar.style.width = `${Math.max(0, f.hp / f.maxHp * 100)}%`;
      unit.bar.classList.toggle('low', f.hp * 10 < f.maxHp * 3);
      const tell = tells[f.id] ?? '';
      unit.tell.hidden = !tell;
      unit.tell.textContent = tell;
      unit.tell.className = `board-tell ${tellClass(tell)}`;
      const overlap = fighters.filter(other => Math.hypot(f.x - other.x, f.y - other.y) < .6);
      // Stack name plates that would cover each other on screen.
      const crowd = fighters.slice(0, fighters.indexOf(f)).filter(other => Math.abs(f.x - other.x) < 1.7 && Math.abs(f.y - other.y) < .75);
      this.overlap.set(f.id, crowd.length);
      const color = f.id === 'player' ? blue : red;
      this.ring(f, .36 + overlap.indexOf(f) * .06, color, .12);
      this.arrow(f, f.facing, color);
    }
  }

  private local(p: Point, angle: number, forward: number, side: number): Point {
    return {
      x: p.x + Math.cos(angle) * forward - Math.sin(angle) * side,
      y: p.y + Math.sin(angle) * forward + Math.cos(angle) * side,
    };
  }

  /** A flat ribbon; WebGL lines are one pixel wide and read as debug drawing. */
  private line(points: Point[], color: number, group: THREE.Object3D = this.drawings, height = .03, width = .045, opacity = .95) {
    if (points.length < 2) return;
    const positions: number[] = [], indices: number[] = [];
    points.forEach((p, i) => {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
      const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy) || 1;
      const nx = -dy / length * width / 2, ny = dx / length * width / 2;
      positions.push(p.x + nx, height, p.y + ny, p.x - nx, height, p.y - ny);
      if (i) indices.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    const material = new THREE.MeshBasicMaterial({
      color, opacity, transparent: true, depthWrite: false, side: THREE.DoubleSide, clippingPlanes: floorClip,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 2;
    group.add(mesh);
  }

  private area(points: Point[], color: number, opacity: number, group: THREE.Object3D = this.drawings, height = .018, edge = true) {
    const shape = new THREE.Shape(points.map(p => new THREE.Vector2(p.x, -p.y)));
    const material = new THREE.MeshBasicMaterial({
      color, opacity, transparent: true, depthWrite: false, side: THREE.DoubleSide, clippingPlanes: floorClip,
    });
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = height;
    mesh.renderOrder = 1;
    group.add(mesh);
    if (edge) this.line([...points, points[0]], color, group, height + .008, .04, Math.min(1, opacity * 3 + .25));
  }

  ring(p: Point, radius: number, color: number, fill = 0) {
    const points = circle(p, radius);
    if (fill) this.area(points, color, fill, this.drawings, .012);
    else this.line(points, color);
  }

  hazardBand(lane: { axis: 'x' | 'y'; center: number; halfWidth: number }) {
    const { axis, center, halfWidth } = lane;
    const points = [
      { x: center - halfWidth, y: -.49 }, { x: center + halfWidth, y: -.49 },
      { x: center + halfWidth, y: (axis === 'x' ? ROWS : COLS) - .51 },
      { x: center - halfWidth, y: (axis === 'x' ? ROWS : COLS) - .51 },
    ].map(p => axis === 'x' ? p : { x: p.y, y: p.x });
    const color = 0xc096ff;
    this.area(points, color, .24, this.drawings, .014);
    for (let t = -.2; t < (axis === 'x' ? ROWS : COLS) - .5; t += .42) {
      const start = { x: center - halfWidth, y: t };
      const end = { x: center + halfWidth, y: Math.min(t + .4, (axis === 'x' ? ROWS : COLS) - .51) };
      this.line(axis === 'x' ? [start, end] : [{ x: start.y, y: start.x }, { x: end.y, y: end.x }], color, this.drawings, .02, .03, .7);
    }
  }

  path(from: Point, to: Point, color: number) {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (length < .05) return;
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    for (let t = 0; t < length - .12; t += .3) {
      this.line([this.local(from, angle, t, 0), this.local(from, angle, Math.min(length - .1, t + .18), 0)], color, this.drawings, .03, .06, .85);
    }
    this.area([this.local(to, angle, 0, 0), this.local(to, angle, -.22, .12), this.local(to, angle, -.22, -.12)], color, .9, this.drawings, .034, false);
  }

  arrow(p: Point, facing: number, color: number) {
    this.area([
      this.local(p, facing, .78, 0), this.local(p, facing, .54, -.15), this.local(p, facing, .6, 0), this.local(p, facing, .54, .15),
    ], color, .95, this.drawings, .045, false);
  }

  range(p: Point, facing: number, action: Action, color: number, opacity = .25, group: THREE.Object3D = this.drawings) {
    let points: Point[];
    if (action === 'thrust') {
      const { length, halfWidth } = ranges.thrust;
      points = [[0, -halfWidth], [length, -halfWidth], [length, halfWidth], [0, halfWidth]]
        .map(([forward, side]) => this.local(p, facing, forward, side));
    } else if (action === 'attack') {
      const { radius, halfAngle } = ranges.attack;
      points = [p, ...circle(p, radius, facing - halfAngle, 2 * halfAngle)];
    } else {
      points = circle(p, (action === 'crescent' || action === 'sweep') ? ranges[action].radius : .45);
    }
    this.area(points, color, opacity, group);
  }

  reveal(p: Point, facing: number, action: Action, color: number, duration = 260) {
    const group = new THREE.Group();
    this.effects.add(group);
    this.range(p, facing, action, color, .3, group);
    this.animate(this.reducedMotion.matches ? 120 : duration, t => {
      group.traverse(object => {
        if (object instanceof THREE.Mesh) (object.material as THREE.Material).opacity = Math.min(1, t * 5) * .34;
      });
    }, () => { disposeDrawing(group); group.removeFromParent(); });
  }

  move(id: string, from: Point, to: Point, duration = 300) {
    const unit = this.units.get(id);
    if (!unit) return;
    this.moving.add(id);
    const a = ground(from), b = ground(to);
    const travelled = a.distanceTo(b) > .03;
    unit.root.position.copy(a);
    const calm = this.reducedMotion.matches;
    if (travelled && !calm) this.dust(from, 5);
    this.animate(calm ? 1 : duration, t => {
      const ease = 1 - (1 - t) ** 3;
      unit.root.position.lerpVectors(a, b, ease);
      if (!travelled || calm) return;
      unit.body.rotation.x = Math.sin(t * Math.PI) * .32;
      unit.body.position.y = Math.abs(Math.sin(t * Math.PI * 2.5)) * .06 * (1 - t);
    }, () => {
      this.moving.delete(id);
      unit.body.position.y = 0;
      unit.body.rotation.x = 0;
      if (travelled && !calm) this.dust(to, 4);
    });
  }

  private dust(at: Point, count: number) {
    const group = new THREE.Group();
    this.effects.add(group);
    const puffs = Array.from({ length: count }, (_, i) => {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: blobTexture, color: 0xe8dcc0, transparent: true, depthWrite: false, opacity: .5 }));
      const angle = i / count * Math.PI * 2 + Math.random();
      sprite.position.set(at.x, .12, at.y);
      group.add(sprite);
      return { sprite, dx: Math.cos(angle) * .5, dz: Math.sin(angle) * .5 };
    });
    this.animate(420, t => {
      for (const { sprite, dx, dz } of puffs) {
        sprite.position.set(at.x + dx * t, .12 + t * .25, at.y + dz * t);
        sprite.scale.setScalar(.25 + t * .5);
        sprite.material.opacity = .45 * (1 - t);
      }
    }, () => { disposeDrawing(group); group.removeFromParent(); });
  }

  strike(event: ActionEvent) {
    const group = new THREE.Group();
    this.effects.add(group);
    const unit = this.units.get(event.id);
    const mine = event.id === 'player';
    const color = mine ? gold : red;
    const hot = mine ? 0xfff6dc : 0xffd9cc;
    const calm = this.reducedMotion.matches;
    this.range(event.at, event.facing, event.action, color, .3, group);
    const glow = (map: THREE.Texture, tint: number) => new THREE.MeshBasicMaterial({
      map, color: tint, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: tint === hot ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    const trails: THREE.Mesh[] = [];
    const circular = event.action === 'crescent' || event.action === 'sweep';
    if (event.action === 'thrust') {
      const { length } = ranges.thrust;
      for (const [width, tint, lift] of [[event.heavyThrust ? 1.15 : .8, color, .5], [.3, hot, .56]] as const) {
        const streak = new THREE.Mesh(quadGeometry, glow(streakTexture, tint));
        streak.scale.set(length, width, 1);
        streak.rotation.set(-Math.PI / 2, 0, -event.facing);
        const middle = this.local(event.at, event.facing, length / 2, 0);
        streak.position.set(middle.x, lift, middle.y);
        streak.userData.origin = middle;
        group.add(streak);
        trails.push(streak);
      }
    } else {
      const radius = circular ? ranges[event.action === 'sweep' ? 'sweep' : 'crescent'].radius : ranges.attack.radius;
      const half = circular ? Math.PI : ranges.attack.halfAngle;
      for (const [reach, tint, lift] of [[1.04, color, .5], [.9, hot, .56]] as const) {
        const arc = new THREE.Mesh(new THREE.RingGeometry(radius * .3, radius * reach, 48, 1, -(event.facing + half), half * 2), glow(arcTexture, tint));
        arc.rotation.x = -Math.PI / 2;
        arc.position.set(event.at.x, lift, event.at.y);
        group.add(arc);
        trails.push(arc);
      }
    }
    this.animate(calm ? 160 : 460, t => {
      const swing = Math.sin(Math.min(1, t * 1.6) * Math.PI);
      if (unit && !calm) {
        unit.swordArm.rotation.y = swing * 1.5;
        unit.swordArm.rotation.z = -swing * 1.5;
        unit.body.position.z = 0;
        unit.body.rotation.x = swing * .3;
        unit.rig.position.z = swing * .22;
        if (circular) unit.body.rotation.y = t < 1 ? t * Math.PI * 2 : 0;
      }
      const fade = Math.min(1, (1 - t) * 1.7);
      for (const trail of trails) {
        (trail.material as THREE.Material).opacity = fade;
        if (event.action === 'thrust') {
          const grow = Math.min(1, .25 + t * 4);
          trail.scale.x = ranges.thrust.length * grow;
          const middle = this.local(event.at, event.facing, ranges.thrust.length * grow / 2, 0);
          trail.position.set(middle.x, trail.position.y, middle.y);
        } else {
          const size = circular ? .45 + Math.min(1, t * 3) * .6 : .82 + Math.min(1, t * 4) * .22;
          trail.scale.setScalar(size);
        }
      }
      group.children.forEach(object => {
        if (object instanceof THREE.Mesh && !trails.includes(object)) (object.material as THREE.Material).opacity *= .9;
      });
    }, () => {
      if (unit) {
        unit.swordArm.rotation.set(0, 0, 0);
        unit.body.rotation.set(0, 0, 0);
        unit.rig.position.z = 0;
      }
      disposeDrawing(group);
      group.removeFromParent();
    });
  }

  impact(id: string, at: Point, defeated: boolean, style: 'hit' | 'guard' | 'borrowed' | 'hazard', delay = 0) {
    const unit = this.units.get(id);
    if (!unit) return;
    const reduced = this.reducedMotion.matches;
    const group = new THREE.Group();
    this.effects.add(group);
    const palettes = { hit: [0xffd893, 0xffffff], guard: [0x95dbff, 0xe5faff], borrowed: [0xffa26b, 0xffe0b8], hazard: [0xc096ff, 0xe9d2ff] };
    const palette = palettes[style];
    const chest = unit.height * .55;
    if (defeated) {
      this.fallen.add(id);
      unit.root.visible = true;
    }
    const tinted: { material: THREE.MeshToonMaterial; base: number; glow: number }[] = [];
    unit.rig.traverse(object => {
      if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshToonMaterial) {
        tinted.push({ material: object.material, base: object.material.emissive.getHex(), glow: object.material.emissiveIntensity });
      }
    });
    const burst = new THREE.Sprite(new THREE.SpriteMaterial({
      map: burstTexture, color: palette[1], transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, opacity: 0,
    }));
    burst.position.set(at.x, chest, at.y);
    group.add(burst);
    const sparks = Array.from({ length: reduced ? 0 : defeated ? 22 : style === 'guard' ? 9 : 14 }, (_, i) => {
      const spark = new THREE.Sprite(new THREE.SpriteMaterial({
        map: burstTexture, color: palette[i % 2], transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, opacity: 0,
      }));
      const angle = i * 2.399 + Math.random() * .5, speed = 1.3 + Math.random() * 2.2;
      group.add(spark);
      return { spark, dx: Math.cos(angle) * speed, dz: Math.sin(angle) * speed, dy: 1.2 + Math.random() * 2.4, size: .1 + Math.random() * .14 };
    });
    let started = false;
    this.animate(reduced ? 120 : defeated ? 760 : 420, t => {
      if (!started) {
        started = true;
        this.area(circle(at, style === 'guard' ? .7 : .5), palette[0], .4, group, .06);
        this.freeze(defeated ? 150 : style === 'guard' ? 45 : 80);
        this.shake(defeated ? .34 : style === 'guard' ? .08 : .17);
      }
      const early = Math.min(1, t * (defeated ? 3.4 : 2));
      const flash = Math.max(0, 1 - early * 1.6);
      for (const { material, base, glow } of tinted) {
        material.emissive.setHex(flash > .02 ? palette[1] : base);
        material.emissiveIntensity = flash > .02 ? flash * .95 : glow;
      }
      burst.material.opacity = Math.max(0, 1 - early * 1.3);
      burst.scale.setScalar((defeated ? 1.3 : .9) * (.5 + early * 1.4));
      burst.material.rotation = early * .6;
      if (!reduced) {
        unit.body.rotation.x = defeated ? -1.5 * (1 - (1 - Math.min(1, t * 1.7)) ** 3) : -.4 * Math.sin(early * Math.PI);
        unit.body.position.z = defeated ? -.45 * Math.min(1, t * 2) : -.16 * Math.sin(early * Math.PI);
        unit.body.position.y = defeated ? .12 * Math.sin(Math.min(1, t * 1.7) * Math.PI) : 0;
        const squash = 1 + .1 * Math.sin(early * Math.PI);
        unit.body.scale.set(squash, 2 - squash, squash);
      }
      if (defeated && t > .62) {
        const out = 1 - (t - .62) / .38;
        unit.root.traverse(object => {
          if (object instanceof THREE.Mesh && !object.userData.outline) {
            const material = object.material as THREE.Material;
            material.transparent = true;
            material.opacity = out * (object.userData.keep ? .75 : 1);
          } else if (object instanceof THREE.Mesh) object.visible = false;
        });
      }
      group.children.forEach(object => {
        if (object instanceof THREE.Mesh) {
          (object.material as THREE.Material).opacity = .4 * (1 - early);
          object.scale.setScalar(1 + early * .8);
        }
      });
      for (const { spark, dx, dy, dz, size } of sparks) {
        spark.position.set(at.x + dx * early * .45, chest + dy * early * .4 - early * early * 1.1, at.y + dz * early * .45);
        spark.scale.setScalar(size * (1 - early * .6));
        spark.material.opacity = 1 - early;
      }
    }, () => {
      for (const { material, base, glow } of tinted) {
        material.emissive.setHex(base);
        material.emissiveIntensity = glow;
      }
      if (defeated) {
        unit.root.visible = false;
        this.fallen.delete(id);
      }
      this.restore(unit);
      disposeDrawing(group);
      group.removeFromParent();
    }, delay);
  }

  private restore(unit: Unit) {
    unit.body.position.set(0, 0, 0);
    unit.body.rotation.set(0, 0, 0);
    unit.body.scale.setScalar(1);
    unit.rig.position.z = 0;
    unit.swordArm.rotation.set(0, 0, 0);
    unit.root.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      object.visible = true;
      if (object.userData.outline) return;
      const material = object.material as THREE.Material;
      material.opacity = object.userData.keep ? .75 : 1;
      if (!object.userData.keep) material.transparent = false;
    });
  }

  popup(p: Point, value: string, color: string, offset = 0, delay = 0) {
    const label = document.createElement('span');
    label.className = `board-popup${/^−\d/.test(value) ? ' board-damage' : ''}`;
    label.textContent = value;
    label.style.color = color;
    label.style.opacity = '0';
    this.hud.append(label);
    this.animate(820, t => {
      const pop = t < .16 ? .6 + t / .16 * .65 : 1.25 - Math.min(1, (t - .16) / .14) * .25;
      this.place(label, p, 1.75, offset - (this.reducedMotion.matches ? 0 : t * 34));
      label.style.opacity = String(Math.min(1, (1 - t) * 3.4));
      label.style.transform = `translate(-50%,-100%) scale(${pop})`;
    }, () => label.remove(), delay);
  }

  /** Large brush-lettered callout across the hall: round starts, kills, results. */
  banner(text: string, kind: 'round' | 'win' | 'lose' | 'call' = 'round') {
    this.hud.querySelectorAll('.board-banner').forEach(banner => banner.remove());
    const banner = document.createElement('div');
    banner.className = `board-banner banner-${kind}`;
    banner.textContent = text;
    this.hud.append(banner);
    banner.addEventListener('animationend', () => banner.remove());
    if (this.reducedMotion.matches) setTimeout(() => banner.remove(), 900);
  }

  reset() {
    this.motions.clear();
    this.moving.clear();
    this.fallen.clear();
    this.frozenUntil = 0;
    this.shakePower = 0;
    disposeDrawing(this.effects);
    for (const unit of this.units.values()) this.restore(unit);
    this.hud.querySelectorAll('.board-popup,.board-banner').forEach(label => label.remove());
  }
}
