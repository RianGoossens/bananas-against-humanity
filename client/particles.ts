// Particle effects on a canvas over the page. Idle when nothing is flying.
interface Particle {
  x: number; y: number; vx: number; vy: number;
  gravity: number; drag: number; sway: number;
  angle: number; spin: number; size: number;
  age: number; life: number;
  look: { color: string; round?: boolean } | { emoji: string };
  /** Part of a drawn line. */
  line?: boolean;
}

const MAX = 700;
const PARTY = ["#ffd23f", "#e63946", "#fff6dc", "#5ec48f", "#ff9f1c"];
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]!;
/** Sizes and speeds follow the screen, so a phone and a TV look alike. */
const unit = () => Math.max(0.55, Math.min(innerWidth, innerHeight * 1.6) / 1600);

/** Sharp on phones, but never more than 2 pixels per point. */
const density = Math.min(2, devicePixelRatio || 1);

let particles: Particle[] = [];
let canvas: HTMLCanvasElement | null = null;
let lineDots = 0;
let running = false;
let before = 0;

function layer(z: number) {
  const c = document.createElement("canvas");
  c.setAttribute("aria-hidden", "true");
  c.style.cssText = `position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:${z}`;
  const fit = () => { c.width = innerWidth * density; c.height = innerHeight * density; };
  fit();
  addEventListener("resize", fit);
  document.body.append(c);
  return c;
}

// Drawing emoji as text every frame is slow, so each one is drawn once.
const stamps = new Map<string, HTMLCanvasElement>();
function stamp(emoji: string) {
  let c = stamps.get(emoji);
  if (!c) {
    c = document.createElement("canvas");
    c.width = c.height = 96;
    const g = c.getContext("2d")!;
    g.font = "72px serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(emoji, 48, 52);
    stamps.set(emoji, c);
  }
  return c;
}

function frame(now: number) {
  const g = canvas!.getContext("2d")!;
  const dt = Math.min(0.05, (now - before) / 1000);
  before = now;
  g.setTransform(density, 0, 0, density, 0, 0);
  g.clearRect(0, 0, innerWidth, innerHeight);
  particles = particles.filter((p) => (p.age += dt) < p.life && p.y < innerHeight + 80);
  lineDots = particles.filter((p) => p.line).length;
  for (const p of particles) {
    const slow = Math.exp(-p.drag * dt);
    p.vx *= slow;
    p.vy = p.vy * slow + p.gravity * dt;
    p.x += (p.vx + Math.sin(p.age * 3 + p.spin) * p.sway) * dt;
    p.y += p.vy * dt;
    p.angle += p.spin * dt;
    g.save();
    g.globalAlpha = Math.min(1, (p.life - p.age) * 2.5);
    g.translate(p.x, p.y);
    g.rotate(p.angle);
    if ("emoji" in p.look) g.drawImage(stamp(p.look.emoji), -p.size / 2, -p.size / 2, p.size, p.size);
    else {
      g.fillStyle = p.look.color;
      if (p.look.round) {
        g.beginPath();
        g.arc(0, 0, p.size / 2, 0, 7);
        g.fill();
      } else {
        g.scale(1, Math.cos(p.age * 7 + p.spin)); // paper tumbling
        g.fillRect(-p.size / 2, -p.size * 0.3, p.size, p.size * 0.6);
      }
    }
    g.restore();
  }
  if (particles.length) requestAnimationFrame(frame);
  else running = false;
}

function add(p: Partial<Particle> & Pick<Particle, "x" | "y" | "look">) {
  // Lines stay in place and have their own limit, so drawing never uses up the confetti.
  if (p.line) lineDots++;
  else if (calm || particles.length - lineDots >= MAX) return;
  const particle: Particle = { vx: 0, vy: 0, gravity: 0, drag: 0, sway: 0, angle: rand(0, 6), spin: rand(-5, 5), size: 14, age: 0, life: 2, ...p };
  particles.push(particle);
  canvas ??= layer(40);
  if (!running) {
    running = true;
    before = performance.now();
    requestAnimationFrame(frame);
  }
  return particle;
}

const LINE_DOTS = 300;
const lines = new Map<string, { x: number; y: number; dots: Particle[] }>();
const fade = (p: Particle) => { p.life = Math.min(p.life, p.age + rand(0.4, 1.4)); };

/** Draws the line of this owner on to a point. It stays until fadeTrail, but the oldest part of a long line goes. */
export function trail(owner: string, x: number, y: number, color: string) {
  const u = unit();
  let line = lines.get(owner);
  const steps = line ? Math.floor(Math.hypot(x - line.x, y - line.y) / (10 * u)) : 1;
  if (!steps) return;
  if (!line) lines.set(owner, (line = { x, y, dots: [] }));
  for (let i = 1; i <= steps; i++) {
    const dot = add({
      line: true, life: 8, size: rand(9, 20) * u, vx: rand(-6, 6) * u, vy: rand(-6, 6) * u,
      x: line.x + ((x - line.x) * i) / steps + rand(-3, 3) * u, y: line.y + ((y - line.y) * i) / steps + rand(-3, 3) * u,
      look: Math.random() < 0.05 ? { emoji: "✨" } : { color: Math.random() < 0.25 ? "#fff6dc" : color, round: true },
    });
    if (dot) line.dots.push(dot);
  }
  Object.assign(line, { x, y });
  line.dots.splice(0, Math.max(0, line.dots.length - LINE_DOTS)).forEach(fade);
}

export function fadeTrail(owner: string) {
  lines.get(owner)?.dots.forEach(fade);
  lines.delete(owner);
}

/** Emoji flying out of a point or element. */
export function burst(at: { x: number; y: number } | Element | null | undefined, emoji: readonly string[], count = 14, power = 1) {
  if (!at) return;
  const u = unit();
  const box = at instanceof Element ? at.getBoundingClientRect() : null;
  const x = box ? box.x + box.width / 2 : (at as { x: number }).x;
  const y = box ? box.y + box.height / 2 : (at as { y: number }).y;
  for (let i = 0; i < count; i++) {
    const a = rand(0, Math.PI * 2), v = rand(180, 520) * u * power;
    add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 220 * u, gravity: 900 * u, drag: 1, size: rand(26, 46) * u, life: rand(0.9, 1.6), look: { emoji: pick(emoji) } });
  }
}

/** Two confetti cannons from the bottom corners. */
export function cannons(count = 110) {
  const u = unit(), h = innerHeight;
  for (const side of [0, 1])
    for (let i = 0; i < count; i++) {
      const a = rand(0.95, 1.42), v = rand(0.7, 1.75) * h;
      add({
        x: side * innerWidth, y: h, vx: Math.cos(a) * v * (side ? -1 : 1) * 1.5, vy: -Math.sin(a) * v,
        gravity: 0.75 * h, drag: 0.9, sway: 60 * u, size: rand(12, 24) * u, life: rand(3, 5.5),
        look: { color: pick(PARTY) },
      });
    }
}

export function firework(at?: { x: number; y: number }) {
  const u = unit();
  const x = at?.x ?? rand(0.12, 0.88) * innerWidth, y = at?.y ?? rand(0.12, 0.45) * innerHeight;
  const color = pick(PARTY);
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2, v = (i % 2 ? 420 : 250) * u * rand(0.9, 1.1);
    add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, gravity: 170 * u, drag: 1.6, size: rand(5, 10) * u, life: rand(1, 1.7), look: { color: i % 2 ? color : "#fff6dc", round: true } });
  }
}

/** Emoji floating up over the whole screen. */
export function floatUp(emoji: string, count = 26) {
  const u = unit();
  for (let i = 0; i < count; i++)
    add({ x: rand(0, innerWidth), y: innerHeight + rand(0, 60), vy: -rand(0.22, 0.45) * innerHeight, sway: 70 * u, angle: 0, spin: rand(-0.4, 0.4), size: rand(34, 80) * u, life: rand(3, 5), look: { emoji } });
}

/** Quiet snow behind the page. Returns a function that stops it. */
export function snow() {
  if (calm) return () => {};
  const c = layer(-1);
  const g = c.getContext("2d")!;
  const flakes = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), r: rand(1.5, 4.5), v: rand(0.02, 0.06), p: rand(0, 6) }));
  let id = 0, last = performance.now();
  const draw = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000), u = unit();
    last = now;
    g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = "#fff6dc";
    for (const f of flakes) {
      f.y += f.v * dt;
      if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
      g.globalAlpha = 0.12 + f.r * 0.07;
      g.beginPath();
      g.arc((f.x + Math.sin(now / 2500 + f.p) * 0.012) * c.width, f.y * c.height, f.r * u * density, 0, 7);
      g.fill();
    }
    id = requestAnimationFrame(draw);
  };
  id = requestAnimationFrame(draw);
  return () => { cancelAnimationFrame(id); c.remove(); };
}
