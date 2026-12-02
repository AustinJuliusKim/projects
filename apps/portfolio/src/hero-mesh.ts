// The one 3D moment: a calm, undulating wave mesh in the site's --accent colour behind the
// /studio hero. Loaded with a dynamic import() after the page is interactive and only at
// desktop widths without reduced motion (see HeroMesh in pages/Studio.tsx), so three stays
// in its own lazy chunk (vite.config.ts). The canvas is transparent and fills an
// absolutely positioned host, so it causes no layout shift.
import { BufferAttribute, BufferGeometry, LineSegments, PerspectiveCamera, Scene, ShaderMaterial, Vector3, WebGLRenderer } from "three";

const MAX_DPR = 1.5;
const FALLBACK_ACCENT = "#b8482a";

const VERTEX = /* glsl */ `
  uniform float uTime;
  varying float vAlpha;
  float height(vec2 p, float t) {
    return 0.62 * sin(p.x * 0.34 + t * 0.55)
         + 0.38 * sin(p.y * 0.52 - t * 0.42 + p.x * 0.17)
         + 0.16 * sin((p.x + p.y) * 0.9 + t * 0.7);
  }
  void main() {
    vec3 p = position;
    p.y = height(p.xz, uTime);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float depth = clamp(1.0 - (-mv.z - 6.0) / 24.0, 0.0, 1.0);
    float crest = smoothstep(-0.9, 1.1, p.y);
    float edge = (1.0 - smoothstep(10.0, 15.0, abs(p.x))) * (1.0 - smoothstep(6.0, 9.0, abs(p.z)));
    vAlpha = depth * (0.3 + 0.7 * crest) * edge;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vAlpha;
  void main() {
    gl_FragColor = vec4(uColor, vAlpha * uOpacity);
  }
`;

function readAccent(): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim().toLowerCase();
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(v) ? v : FALLBACK_ACCENT;
}

function hexToVec3(hex: string, out: Vector3): Vector3 {
  const h = hex.length === 4 ? hex.replace(/[0-9a-f]/g, "$&$&").slice(1) : hex.slice(1);
  return out.set(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255);
}

function buildGrid(): BufferGeometry {
  const W = 34;
  const D = 20;
  const rows = 40;
  const cols = 64;
  const segX = 160;
  const segZ = 96;
  const pos: number[] = [];
  for (let r = 0; r < rows; r++) {
    const z = -D / 2 + (D * r) / (rows - 1);
    for (let i = 0; i < segX; i++) {
      pos.push(-W / 2 + (W * i) / segX, 0, z, -W / 2 + (W * (i + 1)) / segX, 0, z);
    }
  }
  for (let c = 0; c < cols; c++) {
    const x = -W / 2 + (W * c) / (cols - 1);
    for (let j = 0; j < segZ; j++) {
      pos.push(x, 0, -D / 2 + (D * j) / segZ, x, 0, -D / 2 + (D * (j + 1)) / segZ);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  return g;
}

/** Mounts the mesh into `host`. Returns a function that tears everything down. */
export function mountHeroMesh(host: HTMLElement): () => void {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
  } catch {
    return () => {}; // no WebGL: the page is simply without the decoration
  }
  const canvas = renderer.domElement;
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x000000, 0);
  canvas.setAttribute("aria-hidden", "true");
  canvas.dataset.frames = "0";
  canvas.dataset.dpr = String(dpr);
  canvas.style.cssText = "display:block;width:100%;height:100%";
  host.appendChild(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(36, 1, 0.1, 80);
  camera.position.set(0, 5.4, 11.5);
  camera.lookAt(0, -0.2, -2);

  const color = new Vector3();
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uColor: { value: color }, uOpacity: { value: 0.6 } },
  });
  const geometry = buildGrid();
  scene.add(new LineSegments(geometry, material));

  const scheme = window.matchMedia("(prefers-color-scheme: dark)");
  const applyScheme = () => {
    const accent = readAccent();
    hexToVec3(accent, color);
    material.uniforms.uOpacity.value = scheme.matches ? 0.75 : 0.6;
    canvas.dataset.accent = accent;
  };
  applyScheme();
  scheme.addEventListener("change", applyScheme);

  const resize = () => {
    const w = Math.max(host.clientWidth, 1);
    const h = Math.max(host.clientHeight, 1);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(() => {
    resize();
    renderer.render(scene, camera);
  });
  ro.observe(host);
  resize();

  // Render only while the hero is on screen and the tab is visible.
  let frames = 0;
  let raf = 0;
  let running = false;
  let inView = false;
  let last = 0;
  let t = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    t += Math.min((now - last) / 1000, 0.1);
    last = now;
    material.uniforms.uTime.value = t;
    renderer.render(scene, camera);
    canvas.dataset.frames = String(++frames);
  };
  const sync = () => {
    const want = inView && document.visibilityState === "visible";
    if (want && !running) {
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    } else if (!want && running) {
      running = false;
      cancelAnimationFrame(raf);
    }
  };
  const io = new IntersectionObserver((entries) => {
    inView = entries[entries.length - 1].isIntersecting;
    sync();
  });
  io.observe(host);
  document.addEventListener("visibilitychange", sync);
  renderer.render(scene, camera);

  return () => {
    running = false;
    cancelAnimationFrame(raf);
    io.disconnect();
    ro.disconnect();
    document.removeEventListener("visibilitychange", sync);
    scheme.removeEventListener("change", applyScheme);
    geometry.dispose();
    material.dispose();
    renderer.dispose();
    canvas.remove();
  };
}
