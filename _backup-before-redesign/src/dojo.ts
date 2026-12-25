import * as THREE from 'three';
import { COLS, ROWS, ranges, type Action, type ActionEvent, type Fighter, type Point } from './rules';

const ink = 0x263737;
const gold = 0xf4ca74;
const blue = 0x8bd5f4;
const red = 0xff927b;
const ground = (p: Point, height = 0) => new THREE.Vector3(p.x, height, p.y);
const floorClip = [
  new THREE.Plane(new THREE.Vector3(1, 0, 0), .5),
  new THREE.Plane(new THREE.Vector3(-1, 0, 0), COLS - .5),
  new THREE.Plane(new THREE.Vector3(0, 0, 1), .5),
  new THREE.Plane(new THREE.Vector3(0, 0, -1), ROWS - .5),
];
const boxGeometry = new THREE.BoxGeometry();
const cylinderGeometry = new THREE.CylinderGeometry(1, 1, 1, 16);
const sphereGeometry = new THREE.SphereGeometry(1, 16, 10);

function part(parent: THREE.Object3D, geometry: THREE.BufferGeometry, color: number,
  size: [number, number, number], position: [number, number, number]) {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: .86 }));
  mesh.scale.set(...size);
  mesh.position.set(...position);
  parent.add(mesh);
  return mesh;
}

function buildRoom(scene: THREE.Group, venue: number) {
  const palette = [
    { wood: 0x57382b, trim: 0x292b29, paper: 0xd1bc90, boards: [0xa48b62, 0xb1976e, 0xad946c, 0xb79e75, 0xa79067] },
    { wood: 0x536052, trim: 0x29352d, paper: 0x9bad96, boards: [0x949782, 0x9ba38b, 0x8c9480, 0xa1a18a, 0x9a9b84] },
    { wood: 0x3d3d58, trim: 0x282b45, paper: 0xafacc6, boards: [0x89869d, 0x9c97a9, 0x8a8398, 0xa39aaa, 0x968ca6] },
    { wood: 0x71372b, trim: 0x30272a, paper: 0xc38e61, boards: [0xa88765, 0xb99774, 0xb59370, 0xbfa07a, 0xa98c68] },
  ][venue];
  const { wood, trim, paper, boards } = palette;
  const box = (color: number, size: [number, number, number], position: [number, number, number]) =>
    part(scene, boxGeometry, color, size, position);
  box(wood, [13, .26, 10.5], [5, -.19, 3.8]);
  box(trim, [13.1, .12, 10.6], [5, -.34, 3.8]);
  for (let row = 0; row < 30; row++) {
    box(boards[(row * 7 + Math.floor(row / 3)) % boards.length], [11, .06, .293], [5, -.03, -.35 + row * .3]);
  }
  for (const x of [-.57, 10.57]) box(0x706349, [.12, .08, 9], [x, -.025, 4]);
  for (const z of [-.57, 8.57]) box(0x706349, [11.25, .08, .12], [5, -.025, z]);

  for (let i = 0; i < 5; i++) {
    const x = -1 + i * 2.4;
    box(paper, [2.32, 1.73, .12], [x + 1.2, .94, -1.09]);
    box(wood, [.13, 1.95, .22], [x, .98, -1]);
    for (let j = 1; j < 4; j++) box(0x8a6a49, [.034, 1.7, .026], [x + .6 * j, .94, -1.01]);
  }
  box(wood, [.13, 1.95, .22], [11, .98, -1]);
  for (const y of [.12, .62, 1.18, 1.8]) box(wood, [12.2, .055, .17], [5, y, -1.01]);
  box(trim, [12.4, .17, .45], [5, 1.93, -1.07]);
  box(ink, [1.9, .58, .09], [5, 1.37, -.94]);
  const sign = document.createElement('canvas');
  sign.width = 384;
  sign.height = 112;
  const ctx = sign.getContext('2d')!;
  ctx.strokeStyle = '#aa8b59';
  ctx.lineWidth = 3;
  ctx.strokeRect(5, 5, 374, 102);
  ctx.fillStyle = '#f1d7a2';
  ctx.font = '48px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(['河 津 渡 口', '石 嶺 山 門', '臨 川 會 武', '無 心 道 場'][venue], 192, 58);
  const texture = new THREE.CanvasTexture(sign);
  texture.colorSpace = THREE.SRGBColorSpace;
  const lettering = new THREE.Mesh(new THREE.PlaneGeometry(1.84, .54), new THREE.MeshBasicMaterial({ map: texture, transparent: true }));
  lettering.position.set(5, 1.37, -.89);
  scene.add(lettering);

  for (const x of [-.99, 10.99]) {
    for (const z of [-.53, 2.1, 4.9, 8.45]) {
      box(trim, [.18, .26, .18], [x, .13, z]);
      box(wood, [.13, .43, .13], [x, .26, z]);
    }
    box(wood, [.11, .09, 9], [x, .45, 3.95]);
    const lantern = part(scene, cylinderGeometry, 0xdf994f, [.22, .36, .22], [x, .79, -.49]);
    lantern.material.emissive.setHex(0xbf6025);
    lantern.material.emissiveIntensity = .65;
  }
  if (venue === 0) {
    for (const x of [-.9, 10.9]) {
      for (let i = 0; i < 3; i++) {
        part(scene, cylinderGeometry, 0x8e724e, [.23, .43, .23], [x, .21, 6.4 + i * .48]);
        part(scene, cylinderGeometry, trim, [.24, .055, .24], [x, .37, 6.4 + i * .48]);
      }
    }
  } else if (venue === 1) {
    for (const x of [-.94, 10.94]) {
      for (let i = 0; i < 4; i++) {
        const z = 2 + i * 1.6;
        const stem = part(scene, cylinderGeometry, 0x6f864d, [.035, 1.34 + i * .1, .035], [x, .67 + i * .05, z]);
        stem.rotation.z = (i % 2 ? 1 : -1) * .14;
        for (const offset of [-.15, .12]) {
          const leaf = part(scene, sphereGeometry, 0x586f45, [.20, .045, .12], [x + offset, .99 + i * .12, z]);
          leaf.rotation.z = offset * 2;
        }
      }
    }
  } else if (venue === 2) {
    for (const x of [1.15, 3.05, 6.95, 8.85]) {
      box(0x594b76, [.52, .97, .052], [x, 1.26, -.87]);
      box(0xe0c395, [.57, .06, .08], [x, 1.72, -.86]);
      box(0x9d79b0, [.055, .47, .06], [x, 1.29, -.83]);
    }
  } else {
    for (const x of [1.2, 8.8]) {
      box(0x884233, [.18, 2.44, .29], [x, 1.22, -.82]);
      box(0x382628, [.27, .21, .36], [x, .1, -.82]);
      const lamp = part(scene, cylinderGeometry, 0xf2aa52, [.16, .31, .16], [x, 1.85, -.57]);
      lamp.material.emissive.setHex(0xd5793c);
      lamp.material.emissiveIntensity = .85;
    }
    box(0x884233, [7.9, .19, .34], [5, 2.32, -.82]);
  }

}

function buildFighter(color: number, player: boolean) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(.35, 24),
    new THREE.MeshBasicMaterial({ color: 0x312416, transparent: true, opacity: .23, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(.07, .009, .08);
  shadow.scale.set(1.35, .87, 1);
  root.add(shadow, body);
  const skin = 0xd8ab82;
  const box = (c: number, s: [number, number, number], p: [number, number, number]) => part(body, boxGeometry, c, s, p);
  part(body, new THREE.CylinderGeometry(.24, .36, .46, 8), color, [1, 1, .78], [0, .38, 0]);
  box(color, [.48, .3, .32], [0, .66, 0]);
  box(0xc0a475, [.49, .07, .34], [0, .51, 0]);
  for (const x of [-.14, .14]) box(0x253030, [.17, .12, .26], [x, .09, .035]);
  part(body, sphereGeometry, skin, [.165, .18, .155], [0, .92, 0]);
  part(body, sphereGeometry, ink, [.17, .12, .16], [0, 1.02, -.03]);
  if (player) part(body, sphereGeometry, ink, [.085, .095, .085], [0, 1.14, -.045]);
  else part(body, new THREE.CylinderGeometry(.09, .30, .13, 12), 0x44372e, [1, 1, 1], [0, 1.065, 0]);
  box(color, [.16, .28, .21], [-.29, .63, .04]).rotation.z = -.25;
  const swordArm = new THREE.Group();
  swordArm.position.set(.28, .68, .05);
  body.add(swordArm);
  part(swordArm, boxGeometry, color, [.17, .22, .18], [0, -.07, .07]).rotation.x = -.6;
  part(swordArm, sphereGeometry, skin, [.072, .072, .072], [0, -.15, .16]);
  part(swordArm, boxGeometry, 0x312923, [.05, .16, .05], [0, -.14, .18]);
  part(swordArm, boxGeometry, 0xb49a68, [.17, .035, .08], [0, -.04, .18]);
  part(swordArm, boxGeometry, 0xf1eee2, [.056, .52, .035], [0, .23, .18]).rotation.z = -.10;
  return { root, body, swordArm };
}

function circle(p: Point, radius: number, start = 0, sweep = Math.PI * 2) {
  return Array.from({ length: 65 }, (_, i) => {
    const angle = start + i / 64 * sweep;
    return { x: p.x + radius * Math.cos(angle), y: p.y + radius * Math.sin(angle) };
  });
}

function disposeDrawing(group: THREE.Group) {
  group.traverse(object => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
      object.geometry.dispose();
      object.material.dispose();
    }
  });
  group.clear();
}

type Motion = { start: number; duration: number; draw: (t: number) => void; finish?: () => void };

export class DojoView {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-6.65, 6.65, 5.35, -5.35, .1, 50);
  private ray = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private rooms = new Map<number, THREE.Group>();
  private drawings = new THREE.Group();
  private effects = new THREE.Group();
  private hud = document.createElement('div');
  private units = new Map<string, ReturnType<typeof buildFighter> & { label: HTMLDivElement }>();
  private ghost = buildFighter(0x8bc5d1, true);
  private motions = new Set<Motion>();
  private fallen = new Set<string>();
  private moving = new Set<string>();
  private frame = 0;
  private reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private resize: ResizeObserver;
  private sun = new THREE.DirectionalLight(0xffdfaa, 2.2);

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.localClippingEnabled = true;
    this.canvas = this.renderer.domElement;
    this.hud.className = 'board-hud';
    this.host.replaceChildren(this.canvas, this.hud);
    this.scene.background = new THREE.Color(0x182729);
    this.scene.add(new THREE.HemisphereLight(0xffebcd, 0x617780, 2));
    this.sun.position.set(-4, 10, 1);
    this.scene.add(this.sun, this.drawings, this.effects, this.ghost.root);
    this.camera.position.set(5, 12, 13);
    this.camera.lookAt(5, 0, 3.35);
    this.camera.updateMatrixWorld();
    this.setVenue(0);
    this.ghost.root.traverse(object => {
      if (object instanceof THREE.Mesh) {
        object.material.transparent = true;
        object.material.opacity = .44;
        object.material.depthWrite = false;
      }
    });
    this.resize = new ResizeObserver(() => {
      this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      this.renderer.setSize(host.clientWidth, host.clientHeight, false);
      this.invalidate();
    });
    this.resize.observe(host);
  }

  setVenue(index: number) {
    for (const room of this.rooms.values()) room.visible = false;
    let room = this.rooms.get(index);
    if (!room) {
      room = new THREE.Group();
      buildRoom(room, index);
      this.rooms.set(index, room);
      this.scene.add(room);
    }
    room.visible = true;
    this.scene.background = new THREE.Color([0x182729, 0x1e2926, 0x242332, 0x2a2020][index]);
    this.sun.color.setHex([0xffdfaa, 0xd7eace, 0xc9d2ff, 0xffae80][index]);
    this.invalidate();
  }

  point(event: PointerEvent): Point {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(
      (event.clientX - r.left) / r.width * 2 - 1,
      1 - (event.clientY - r.top) / r.height * 2,
    ), this.camera);
    const hit = this.ray.ray.intersectPlane(this.plane, new THREE.Vector3())!;
    return { x: hit.x, y: hit.z };
  }

  private place(element: HTMLElement, p: Point, height: number, offset = 0) {
    const v = ground(p, height).project(this.camera);
    element.style.left = `${(v.x + 1) * 50}%`;
    element.style.top = `calc(${(1 - v.y) * 50}% + ${offset}px)`;
  }

  private invalidate() {
    if (!this.frame) this.frame = requestAnimationFrame(this.render);
  }

  private render = (now: number) => {
    this.frame = 0;
    for (const motion of this.motions) {
      const t = THREE.MathUtils.clamp((now - motion.start) / motion.duration, 0, 1);
      motion.draw(t);
      if (t === 1) {
        this.motions.delete(motion);
        motion.finish?.();
      }
    }
    this.renderer.render(this.scene, this.camera);
    if (this.motions.size) this.invalidate();
  };

  private animate(duration: number, draw: Motion['draw'], finish?: Motion['finish']) {
    this.motions.add({ start: performance.now(), duration, draw, finish });
    this.invalidate();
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
      let unit = this.units.get(f.id);
      if (!unit) {
        const model = buildFighter(({ player: 0x3b7491, ronin1: 0x943e33, ronin2: 0x48445e, ronin3: 0x606b53 })[f.id] ?? 0x943e33, f.id === 'player');
        const label = document.createElement('div');
        label.className = `board-unit ${f.id === 'player' ? 'board-player' : 'board-enemy'}`;
        this.scene.add(model.root);
        this.hud.append(label);
        unit = { ...model, label };
        this.units.set(f.id, unit);
      }
      unit.root.visible = true;
      unit.root.rotation.y = Math.PI / 2 - f.facing;
      if (!this.moving.has(f.id)) unit.root.position.copy(ground(f));
      unit.label.hidden = false;
      const name = f.id === 'player' ? '你' : f.name.split('·').at(-1);
      unit.label.textContent = `${name} · ${f.hp}${tells[f.id] ? `  ${tells[f.id]}` : ''}`;
      const overlap = fighters.filter(other => Math.hypot(f.x - other.x, f.y - other.y) < .6);
      if (!this.moving.has(f.id)) this.place(unit.label, f, 1.32, -overlap.indexOf(f) * 17);
      const color = f.id === 'player' ? blue : red;
      this.ring(f, .32 + overlap.indexOf(f) * .055, color);
      this.arrow(f, f.facing, color);
    }
    this.invalidate();
  }

  private line(points: Point[], color: number, group = this.drawings, height = .025) {
    const geometry = new THREE.BufferGeometry().setFromPoints(points.map(p => ground(p, height)));
    const material = new THREE.LineBasicMaterial({ color, clippingPlanes: floorClip });
    group.add(new THREE.Line(geometry, material));
  }

  private area(points: Point[], color: number, opacity: number, group = this.drawings, height = .018) {
    const shape = new THREE.Shape(points.map(p => new THREE.Vector2(p.x, -p.y)));
    const material = new THREE.MeshBasicMaterial({
      color, opacity, transparent: true, depthWrite: false, side: THREE.DoubleSide, clippingPlanes: floorClip,
    });
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = height;
    group.add(mesh);
    this.line([...points, points[0]], color, group, height + .008);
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
    this.area(points, color, .22, this.drawings, .014);
    for (let t = -.2; t < (axis === 'x' ? ROWS : COLS) - .5; t += .42) {
      const start = { x: center - halfWidth, y: t };
      const end = { x: center + halfWidth, y: Math.min(t + .4, (axis === 'x' ? ROWS : COLS) - .51) };
      this.line(axis === 'x' ? [start, end] : [{ x: start.y, y: start.x }, { x: end.y, y: end.x }], color, this.drawings, .02);
    }
  }

  path(from: Point, to: Point, color: number) {
    this.line([from, to], color);
  }

  arrow(p: Point, facing: number, color: number) {
    const tip = this.local(p, facing, .74, 0);
    this.area([
      tip, this.local(p, facing, .52, -.12), this.local(p, facing, .52, -.035),
      this.local(p, facing, .30, -.035), this.local(p, facing, .30, .035),
      this.local(p, facing, .52, .035), this.local(p, facing, .52, .12),
    ], color, .9, this.drawings, .045);
  }

  private local(p: Point, angle: number, forward: number, side: number): Point {
    return {
      x: p.x + Math.cos(angle) * forward - Math.sin(angle) * side,
      y: p.y + Math.sin(angle) * forward + Math.cos(angle) * side,
    };
  }

  range(p: Point, facing: number, action: Action, color: number, opacity = .25, group = this.drawings) {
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

  reveal(p: Point, facing: number, action: Action, color: number) {
    const group = new THREE.Group();
    this.effects.add(group);
    this.range(p, facing, action, color, .28, group);
    this.animate(200, () => {}, () => { disposeDrawing(group); group.removeFromParent(); });
  }

  move(id: string, from: Point, to: Point) {
    const unit = this.units.get(id);
    if (!unit) return;
    this.moving.add(id);
    unit.label.hidden = true;
    const a = ground(from), b = ground(to);
    unit.root.position.copy(a);
    this.animate(this.reducedMotion.matches ? 1 : 190, t => {
      const ease = .5 - .5 * Math.cos(t * Math.PI);
      unit.root.position.lerpVectors(a, b, ease);
      this.place(unit.label, { x: unit.root.position.x, y: unit.root.position.z }, 1.32);
      unit.body.position.y = a.distanceToSquared(b) > .001 ? Math.sin(t * Math.PI * 3) ** 2 * .07 : 0;
    }, () => {
      this.moving.delete(id);
      unit.body.position.y = 0;
    });
  }

  strike(event: ActionEvent) {
    const group = new THREE.Group();
    this.effects.add(group);
    const unit = this.units.get(event.id);
    const color = event.id === 'player' ? gold : red;
    this.range(event.at, event.facing, event.action, color, .38, group);
    const action = event.action;
    const circular = action === 'crescent' || event.action === 'sweep';
    const arc = event.action === 'thrust'
      ? [event.at, this.local(event.at, event.facing, ranges.thrust.length, 0)]
      : circle(event.at, circular ? ranges[action === 'sweep' ? 'sweep' : 'crescent'].radius : ranges.attack.radius,
        event.facing - Math.PI / 3, circular ? Math.PI * 2 : 2 * Math.PI / 3);
    const trail = new THREE.Group();
    group.add(trail);
    const width = event.action === 'thrust' ? .105 : .13;
    const outer = arc.map(p => ({ x: p.x + (p.x - event.at.x) * .055, y: p.y + (p.y - event.at.y) * .055 }));
    const inner = arc.map(p => ({ x: p.x - (p.x - event.at.x) * width, y: p.y - (p.y - event.at.y) * width }));
    if (event.action === 'thrust') {
      const side = this.local(event.at, event.facing, 0, width);
      const dx = side.x - event.at.x, dy = side.y - event.at.y;
      this.area([event.at, { x: arc[1].x + dx, y: arc[1].y + dy }, { x: arc[1].x - dx, y: arc[1].y - dy }], color, .8, trail, .32);
    } else {
      this.area([...outer, ...inner.reverse()], color, .8, trail, .32);
    }
    this.line(arc, 0xfff2cd, trail, .35);
    this.animate(285, t => {
      if (unit && !this.reducedMotion.matches) {
        unit.swordArm.rotation.y = Math.sin(t * Math.PI) * 1.45;
        unit.swordArm.rotation.z = -Math.sin(t * Math.PI) * 1.7;
      }
      group.traverse(object => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
          object.material.transparent = true;
          const brightness = object.parent === trail ? .95 : .38;
          object.material.opacity = brightness * (1 - t) ** 1.5;
        }
      });
    }, () => { disposeDrawing(group); group.removeFromParent(); });
  }

  impact(id: string, at: Point, defeated: boolean, style: 'hit' | 'guard' | 'borrowed' | 'hazard') {
    const unit = this.units.get(id);
    if (!unit) return;
    const reduced = this.reducedMotion.matches;
    const group = new THREE.Group();
    this.effects.add(group);
    const palettes = { hit: [0xffd893, 0xfff6d4], guard: [0x95dbff, 0xe5faff], borrowed: [0xffa26b, 0xffd0a0], hazard: [0xc096ff, 0xe9d2ff] };
    const palette = palettes[style];
    const sparks = Array.from({ length: defeated ? 16 : 10 }, (_, i) => {
      const angle = i * Math.PI * .764;
      const position = ground(at, .67);
      const geometry = new THREE.BufferGeometry().setFromPoints([position, position]);
      const material = new THREE.LineBasicMaterial({ color: palette[i % 2], transparent: true, depthTest: false });
      const line = new THREE.Line(geometry, material);
      group.add(line);
      return { line, dx: Math.cos(angle), dz: Math.sin(angle), dy: .15 + (i % 4) * .18 };
    });
    this.area(circle(at, style === 'guard' ? .6 : .42), palette[0], .32, group, .06);
    if (defeated) {
      this.fallen.add(id);
      unit.root.visible = true;
    }
    this.animate(reduced ? 90 : 300, t => {
      if (!reduced) {
        unit.body.rotation.x = defeated ? -1.45 * (1 - (1 - t) ** 3) : -.34 * Math.sin(t * Math.PI);
        unit.body.position.y = defeated ? -.08 * t : 0;
        unit.body.scale.setScalar(1 + .08 * Math.sin(t * Math.PI));
      }
      for (const effect of group.children) {
        if (effect instanceof THREE.Mesh) effect.material.opacity = .32 * (1 - t);
        if (effect instanceof THREE.Line) {
          effect.material.transparent = true;
          effect.material.opacity = 1 - t;
        }
      }
      for (const { line, dx, dy, dz } of sparks) {
        const points = line.geometry.getAttribute('position');
        const travel = reduced ? .3 : t * .85;
        points.setXYZ(0, at.x + dx * travel, .66 + dy * travel, at.y + dz * travel);
        points.setXYZ(1, at.x + dx * (travel + .14), .66 + dy * (travel + .14), at.y + dz * (travel + .14));
        points.needsUpdate = true;
        line.frustumCulled = false;
        line.material.opacity = 1 - t;
      }
    }, () => {
      if (defeated) {
        unit.root.visible = false;
        this.fallen.delete(id);
      }
      disposeDrawing(group);
      group.removeFromParent();
    });
  }

  popup(p: Point, value: string, color: string, offset = 0) {
    const label = document.createElement('span');
    label.className = 'board-popup';
    label.textContent = value;
    label.style.color = color;
    this.hud.append(label);
    this.animate(450, t => {
      this.place(label, p, 1.2, offset - (this.reducedMotion.matches ? 0 : t * 24));
      label.style.opacity = String(Math.min(1, (1 - t) * 3));
    }, () => label.remove());
  }

  reset() {
    this.motions.clear();
    this.moving.clear();
    this.fallen.clear();
    disposeDrawing(this.effects);
    for (const unit of this.units.values()) {
      unit.body.position.y = 0;
      unit.body.rotation.x = 0;
      unit.body.scale.setScalar(1);
      unit.swordArm.rotation.set(0, 0, 0);
    }
    this.hud.querySelectorAll('.board-popup').forEach(label => label.remove());
  }
}
