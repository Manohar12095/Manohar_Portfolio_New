import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Component, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { prefersReducedMotion } from "../hooks/useMotion";
import { useContent } from "../context/ContentContext";

/* ----------------------------------------------------------------------------
   THE 3D SCENE
   • Fixed WebGL canvas behind the whole page running smoothly at 60 FPS.
   • Glossy glass geometric field + deep wireframe silhouettes along scroll.
   • Multi-layer animated 3D particle system (deep stardust, colorful bokeh orbs,
     and interactive hero vortex swarm).
   • Hero orbital halo (3 rings + 4 glossy satellites) locked onto #hero-photo
     via MutationObserver + ResizeObserver (zero forced DOM reflow per frame).
   -------------------------------------------------------------------------- */

const CONFIG = {
  travel: 24,
  shapeCountDesktop: 20,
  shapeCountMobile: 10,
  ghostCount: 10,
  starParticlesDesktop: 280,
  starParticlesMobile: 140,
  orbParticlesDesktop: 160,
  orbParticlesMobile: 80,
  vortexParticlesDesktop: 110,
  vortexParticlesMobile: 55,
  density: { low: 0.6, normal: 1, high: 1.5 },
};

const input = {
  p: 0,
  scrollY: 0,
  mx: 0,
  my: 0,
  vw: 1280,
  vh: 720,
  heroDocTop: 0,
  heroLeft: 0,
  heroWidth: 0,
  heroHeight: 0,
  heroFound: false,
};

function rng(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KINDS = ["ico", "oct", "torus", "knot", "box", "sphere", "dodeca"];
const GHOST_KINDS = ["ico", "oct", "box", "dodeca"];

function Geometry({ kind, mobile }) {
  switch (kind) {
    case "ico":
      return <icosahedronGeometry args={[1, 0]} />;
    case "oct":
      return <octahedronGeometry args={[1, 0]} />;
    case "torus":
      return <torusGeometry args={mobile ? [1, 0.34, 12, 32] : [1, 0.34, 18, 48]} />;
    case "knot":
      return <torusKnotGeometry args={mobile ? [0.75, 0.24, 56, 10] : [0.75, 0.24, 96, 14]} />;
    case "box":
      return <boxGeometry args={[1.3, 1.3, 1.3]} />;
    case "dodeca":
      return <dodecahedronGeometry args={[1, 0]} />;
    default:
      return <sphereGeometry args={mobile ? [0.85, 18, 18] : [0.85, 32, 32]} />;
  }
}

/** Rough brightness (0 = black, 1 = white) of a #rrggbb colour. */
function luma(hex) {
  const n = parseInt(String(hex).replace("#", ""), 16);
  if (!Number.isFinite(n)) return 0.5;
  const f = (v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : (v / 255 + 0.055) / 1.055 ** 2.4);
  return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
}

/** Soft circular radial glow sprite so 3D particles render as glowing spheres instead of sharp squares. */
function createGlowSprite() {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255, 255, 255, 1)");
  grad.addColorStop(0.28, "rgba(255, 255, 255, 0.85)");
  grad.addColorStop(0.65, "rgba(255, 255, 255, 0.25)");
  grad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function Shape({ s, reduced, mobile }) {
  const ref = useRef();
  useFrame((state, dt) => {
    if (reduced || !ref.current) return;
    const clampedDt = Math.min(dt, 0.05);
    const m = ref.current;
    m.rotation.x += clampedDt * s.rot[0];
    m.rotation.y += clampedDt * s.rot[1];
    m.position.y = s.pos[1] + Math.sin(state.clock.elapsedTime * s.speed + s.phase) * 0.28;
  });
  return (
    <mesh ref={ref} position={s.pos} scale={s.scale} rotation={s.rotation}>
      <Geometry kind={s.kind} mobile={mobile} />
      {s.wire ? (
        <meshBasicMaterial color={s.color} wireframe transparent opacity={s.ghost ? s.opacity : 0.28} />
      ) : mobile ? (
        <meshStandardMaterial
          color={s.color}
          emissive={s.color}
          emissiveIntensity={0.34}
          roughness={0.22}
          metalness={0.04}
          transparent
          opacity={0.82}
        />
      ) : (
        <meshPhysicalMaterial
          color={s.color}
          emissive={s.color}
          emissiveIntensity={0.34}
          roughness={0.18}
          metalness={0.04}
          clearcoat={1}
          clearcoatRoughness={0.1}
          transparent
          opacity={0.8}
        />
      )}
    </mesh>
  );
}

function ShapeField({ reduced, palette, density, accent }) {
  const viewport = useThree((s) => s.viewport);
  const size = useThree((s) => s.size);
  const mobile = size.width < 820;
  const halfW = viewport.width / 2;
  const paletteKey = palette.join(",");

  const shapes = useMemo(() => {
    const rand = rng(2026);
    const mult = CONFIG.density[density] ?? 1;
    const count = Math.max(4, Math.round((mobile ? CONFIG.shapeCountMobile : CONFIG.shapeCountDesktop) * mult));
    const pick = () => palette[Math.floor(rand() * palette.length)];
    const solid = Array.from({ length: count }, (_, i) => {
      const side = i % 2 === 0 ? -1 : 1;
      const z = -6 + rand() * 6;
      const edge = (halfW * (10 - z)) / 10;
      const x = side * edge * (mobile ? 1.15 : 0.96 + rand() * 0.28);
      const y = 1.4 - (i / count) * (CONFIG.travel + 3.5) - rand() * 0.8;
      return {
        kind: KINDS[Math.floor(rand() * KINDS.length)],
        pos: [x, y, z],
        scale: mobile ? 0.36 + rand() * 0.36 : 0.56 + rand() * 0.62,
        rotation: [rand() * 3, rand() * 3, 0],
        rot: [(rand() - 0.5) * 0.55, (rand() - 0.5) * 0.65],
        speed: 0.45 + rand() * 0.65,
        phase: rand() * 6,
        color: pick(),
        wire: rand() > 0.74,
      };
    });

    const ghostN = mobile ? 5 : CONFIG.ghostCount;
    const ghostOpacity = luma(accent) < 0.1 ? 0.045 : 0.11;
    const ghosts = Array.from({ length: ghostN }, (_, i) => {
      const z = -15 + rand() * 5;
      const edge = (halfW * (10 - z)) / 10;
      return {
        kind: GHOST_KINDS[Math.floor(rand() * GHOST_KINDS.length)],
        pos: [(rand() * 2 - 1) * edge * 0.82, 1 - (i / ghostN) * (CONFIG.travel + 3) - rand() * 2, z],
        scale: 1.25 + rand() * 1.35,
        rotation: [rand() * 3, rand() * 3, 0],
        rot: [(rand() - 0.5) * 0.28, (rand() - 0.5) * 0.32],
        speed: 0.3 + rand() * 0.32,
        phase: rand() * 6,
        color: accent,
        wire: true,
        ghost: true,
        opacity: ghostOpacity,
      };
    });
    return [...solid, ...ghosts];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mobile, Math.round(halfW * 10), paletteKey, density, accent]);

  return shapes.map((s, i) => <Shape key={i} s={s} reduced={reduced} mobile={mobile} />);
}

/** Multi-layer animated 3D particle system: deep stardust + colorful energy orbs + interactive hero vortex. */
function Particles({ reduced, color, palette, dark, density, mobile }) {
  const starRef = useRef();
  const orbRef = useRef();
  const vortexRef = useRef();
  const mult = CONFIG.density[density] ?? 1;
  const paletteKey = palette.join(",");

  const sprite = useMemo(() => createGlowSprite(), []);
  useEffect(() => () => sprite?.dispose(), [sprite]);

  const starCount = Math.max(40, Math.round((mobile ? CONFIG.starParticlesMobile : CONFIG.starParticlesDesktop) * mult));
  const orbCount = Math.max(24, Math.round((mobile ? CONFIG.orbParticlesMobile : CONFIG.orbParticlesDesktop) * mult));
  const vortexCount = Math.max(20, Math.round((mobile ? CONFIG.vortexParticlesMobile : CONFIG.vortexParticlesDesktop) * mult));

  const starGeo = useMemo(() => {
    const rand = rng(7);
    const arr = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      arr[i * 3] = (rand() - 0.5) * 30;
      arr[i * 3 + 1] = 5 - rand() * (CONFIG.travel + 12);
      arr[i * 3 + 2] = -14 + rand() * 14;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    return g;
  }, [starCount]);

  const orbGeo = useMemo(() => {
    const rand = rng(42);
    const pos = new Float32Array(orbCount * 3);
    const col = new Float32Array(orbCount * 3);
    const threeColors = (palette.length ? palette : [color]).map((hex) => new THREE.Color(hex));
    for (let i = 0; i < orbCount; i++) {
      pos[i * 3] = (rand() - 0.5) * 24;
      pos[i * 3 + 1] = 4 - rand() * (CONFIG.travel + 10);
      pos[i * 3 + 2] = -8 + rand() * 9;
      const c = threeColors[Math.floor(rand() * threeColors.length)];
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orbCount, paletteKey, color]);

  const vortexGeo = useMemo(() => {
    const rand = rng(99);
    const pos = new Float32Array(vortexCount * 3);
    const col = new Float32Array(vortexCount * 3);
    const threeColors = (palette.length ? palette : [color]).map((hex) => new THREE.Color(hex));
    for (let i = 0; i < vortexCount; i++) {
      const angle = rand() * Math.PI * 2;
      const radius = 1.6 + rand() * 5.2;
      pos[i * 3] = Math.cos(angle) * radius;
      pos[i * 3 + 1] = (rand() - 0.5) * 5.4;
      pos[i * 3 + 2] = Math.sin(angle) * radius * 0.65 - 1.5;
      const c = threeColors[Math.floor(rand() * threeColors.length)];
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vortexCount, paletteKey, color]);

  useEffect(() => () => starGeo.dispose(), [starGeo]);
  useEffect(() => () => orbGeo.dispose(), [orbGeo]);
  useEffect(() => () => vortexGeo.dispose(), [vortexGeo]);

  useFrame((state, dt) => {
    if (reduced) return;
    const clampedDt = Math.min(dt, 0.05);
    const t = state.clock.elapsedTime;

    if (starRef.current) {
      starRef.current.rotation.y = Math.sin(t * 0.08) * 0.08;
      starRef.current.position.y = Math.sin(t * 0.25) * 0.35;
    }
    if (orbRef.current) {
      orbRef.current.rotation.y -= clampedDt * 0.035;
      orbRef.current.rotation.z = Math.cos(t * 0.14) * 0.05;
      orbRef.current.position.y = Math.cos(t * 0.32) * 0.4;
      orbRef.current.position.x += (input.mx * -0.08 - orbRef.current.position.x) * Math.min(1, clampedDt * 1.5);
    }
    if (vortexRef.current) {
      vortexRef.current.rotation.y += clampedDt * 0.11;
      vortexRef.current.rotation.z += clampedDt * 0.04;
      vortexRef.current.position.x += (input.mx * 0.16 - vortexRef.current.position.x) * Math.min(1, clampedDt * 1.4);
      vortexRef.current.position.y += (input.my * 0.1 - vortexRef.current.position.y) * Math.min(1, clampedDt * 1.4);
    }
  });

  const blend = dark ? THREE.AdditiveBlending : THREE.NormalBlending;

  return (
    <>
      <points ref={starRef} geometry={starGeo}>
        <pointsMaterial
          color={color}
          map={sprite}
          size={dark ? 0.11 : 0.095}
          transparent
          alphaTest={0.01}
          depthWrite={false}
          blending={blend}
          opacity={dark ? 0.78 : 0.52}
          sizeAttenuation
        />
      </points>
      <points ref={orbRef} geometry={orbGeo}>
        <pointsMaterial
          vertexColors
          map={sprite}
          size={dark ? 0.22 : 0.18}
          transparent
          alphaTest={0.01}
          depthWrite={false}
          blending={blend}
          opacity={dark ? 0.85 : 0.62}
          sizeAttenuation
        />
      </points>
      <points ref={vortexRef} geometry={vortexGeo} position={[0, 0.2, 0]}>
        <pointsMaterial
          vertexColors
          map={sprite}
          size={dark ? 0.16 : 0.14}
          transparent
          alphaTest={0.01}
          depthWrite={false}
          blending={blend}
          opacity={dark ? 0.82 : 0.58}
          sizeAttenuation
        />
      </points>
    </>
  );
}

/** Moves the camera smoothly with scroll + gentle mouse parallax (damped to prevent shake). */
function Rig({ reduced }) {
  const lookOffsetY = useRef(0);
  useFrame((state, dt) => {
    const clampedDt = Math.min(dt, 0.05);
    const cam = state.camera;
    const k = Math.min(1, clampedDt * (reduced ? 20 : 3.5));
    const mouseK = Math.min(1, clampedDt * 1.8);
    cam.position.y += (-input.p * CONFIG.travel - cam.position.y) * k;
    cam.position.x += ((reduced ? 0 : input.mx * 0.22) - cam.position.x) * mouseK;
    lookOffsetY.current += ((reduced ? 0 : input.my * 0.08) - lookOffsetY.current) * mouseK;
    cam.lookAt(cam.position.x * 0.25, cam.position.y + lookOffsetY.current, 0);
  });
  return null;
}

/** Rings + satellites locked onto cached hero photo coordinates (zero reflow in useFrame). */
function HeroHalo({ reduced, colors, palette, mobile }) {
  const group = useRef();
  const spin = useRef();
  const r1 = useRef();
  const r2 = useRef();
  const r3 = useRef();
  const viewport = useThree((s) => s.viewport);
  const camera = useThree((s) => s.camera);

  const sats = useMemo(
    () => [
      { a: 0, r: 1.0, size: 0.075, color: palette[0] },
      { a: 1.7, r: 1.12, size: 0.05, color: palette[2] },
      { a: 3.2, r: 0.94, size: 0.095, color: palette[1] },
      { a: 4.6, r: 1.08, size: 0.045, color: palette[3] },
    ],
    [palette]
  );

  useFrame((state, dt) => {
    const g = group.current;
    if (!g) return;
    if (!input.heroFound || input.heroWidth <= 0) {
      g.visible = false;
      return;
    }

    const top = input.heroDocTop - input.scrollY;
    const bottom = top + input.heroHeight;
    if (bottom < -50 || top > input.vh + 50) {
      g.visible = false;
      return;
    }

    g.visible = true;
    const cx = input.heroLeft + input.heroWidth / 2;
    const cy = top + input.heroHeight / 2;
    g.position.set(
      (cx / input.vw - 0.5) * viewport.width,
      camera.position.y - (cy / input.vh - 0.5) * viewport.height,
      0
    );
    g.scale.setScalar((input.heroWidth / input.vw) * viewport.width * 0.64);

    if (!reduced) {
      const clampedDt = Math.min(dt, 0.05);
      const t = state.clock.elapsedTime;
      r1.current.rotation.z += clampedDt * 0.25;
      r2.current.rotation.z -= clampedDt * 0.18;
      r3.current.rotation.z += clampedDt * 0.12;
      spin.current.rotation.z += clampedDt * 0.35;
      r1.current.rotation.x = 1.15 + Math.sin(t * 0.4) * 0.08;
      r2.current.rotation.x = 1.0 + Math.cos(t * 0.3) * 0.08;
    }
  });

  const ringSegs = mobile ? 80 : 160;
  const ringRadSegs = mobile ? 6 : 8;

  return (
    <group ref={group} visible={false}>
      <mesh ref={r1} rotation={[1.15, 0.3, 0]}>
        <torusGeometry args={[1, 0.006, ringRadSegs, ringSegs]} />
        <meshBasicMaterial color={colors.accent} transparent opacity={0.72} />
      </mesh>
      <mesh ref={r2} rotation={[1.0, -0.5, 0.6]} scale={1.16}>
        <torusGeometry args={[1, 0.005, ringRadSegs, ringSegs]} />
        <meshBasicMaterial color={colors.accent2} transparent opacity={0.62} />
      </mesh>
      <mesh ref={r3} rotation={[0.4, 0.9, 0]} scale={0.88}>
        <torusGeometry args={[1, 0.004, ringRadSegs, ringSegs]} />
        <meshBasicMaterial color={palette[1]} transparent opacity={0.58} />
      </mesh>
      <group ref={spin} rotation={[1.15, 0.3, 0]}>
        {sats.map((s, i) => (
          <mesh key={i} position={[Math.cos(s.a) * s.r, Math.sin(s.a) * s.r, 0]} scale={s.size}>
            <sphereGeometry args={[1, mobile ? 14 : 24, mobile ? 14 : 24]} />
            {mobile ? (
              <meshStandardMaterial color={s.color} emissive={s.color} emissiveIntensity={0.35} roughness={0.2} />
            ) : (
              <meshPhysicalMaterial color={s.color} emissive={s.color} emissiveIntensity={0.35} roughness={0.15} clearcoat={1} />
            )}
          </mesh>
        ))}
      </group>
    </group>
  );
}

function Scene({ reduced, theme, mobile }) {
  const { palette, density } = theme.scene;
  const dark = theme.mode === "dark";
  return (
    <>
      <ambientLight intensity={dark ? 0.78 : 0.98} />
      <directionalLight position={[5, 8, 6]} intensity={dark ? 1.15 : 1.35} />
      <pointLight position={[-6, -2, 4]} intensity={18} color={theme.colors.accent2} />
      <Rig reduced={reduced} />
      <ShapeField reduced={reduced} palette={palette} density={density} accent={theme.colors.accent} />
      <Particles
        reduced={reduced}
        color={dark ? theme.colors.accent2 : theme.colors.accent}
        palette={palette}
        dark={dark}
        density={density}
        mobile={mobile}
      />
      <HeroHalo reduced={reduced} colors={theme.colors} palette={palette} mobile={mobile} />
    </>
  );
}

class SceneBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export default function SceneBackground({ paused = false }) {
  const { themes } = useContent();
  const theme = themes.active;
  const reduced = useRef(prefersReducedMotion()).current;
  const ok = useMemo(() => webglAvailable(), []);
  const [tabVisible, setTabVisible] = useState(() =>
    typeof document === "undefined" ? true : document.visibilityState === "visible"
  );
  const [isMobile, setIsMobile] = useState(() =>
    typeof window === "undefined" ? false : window.innerWidth < 820
  );

  useEffect(() => {
    let maxScroll = 1;
    let observedHeroEl = null;
    let ro = null;
    let rafMeasureId = null;

    const measureLayout = () => {
      input.vw = window.innerWidth || 1280;
      input.vh = window.innerHeight || 720;
      maxScroll = Math.max(1, document.documentElement.scrollHeight - input.vh);
      input.scrollY = window.scrollY;
      input.p = Math.min(1, Math.max(0, input.scrollY / maxScroll));
      setIsMobile(input.vw < 820);

      const el = document.getElementById("hero-photo");
      if (el) {
        if (observedHeroEl !== el && ro) {
          if (observedHeroEl) ro.unobserve(observedHeroEl);
          ro.observe(el);
          observedHeroEl = el;
        }
        const rect = el.getBoundingClientRect();
        input.heroDocTop = rect.top + window.scrollY;
        input.heroLeft = rect.left;
        input.heroWidth = rect.width;
        input.heroHeight = rect.height;
        input.heroFound = rect.width > 0;
      } else {
        input.heroFound = false;
      }
    };

    const scheduleMeasure = () => {
      if (rafMeasureId !== null) return;
      rafMeasureId = window.requestAnimationFrame(() => {
        rafMeasureId = null;
        measureLayout();
      });
    };

    ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(scheduleMeasure) : null;

    const onScroll = () => {
      input.scrollY = window.scrollY;
      input.p = Math.min(1, Math.max(0, input.scrollY / maxScroll));
    };

    const onMove = (e) => {
      if (e.pointerType === "touch") return;
      input.mx = (e.clientX / input.vw - 0.5) * 2;
      input.my = -(e.clientY / input.vh - 0.5) * 2;
    };

    const onVisibility = () => {
      setTabVisible(document.visibilityState === "visible");
    };

    measureLayout();
    if (ro) ro.observe(document.documentElement);

    // Watch DOM changes via rAF-throttled measurement so WelcomeGate -> Home & route switches lock HeroHalo onto #hero-photo without layout thrashing
    const rootNode = document.getElementById("root") || document.body;
    const mo =
      typeof MutationObserver !== "undefined" && rootNode
        ? new MutationObserver(scheduleMeasure)
        : null;
    if (mo) mo.observe(rootNode, { childList: true, subtree: true });

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", scheduleMeasure, { passive: true });
    window.addEventListener("load", scheduleMeasure, { passive: true });
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);

    const settleTimer1 = setTimeout(scheduleMeasure, 250);
    const settleTimer2 = setTimeout(scheduleMeasure, 950);

    return () => {
      clearTimeout(settleTimer1);
      clearTimeout(settleTimer2);
      if (rafMeasureId !== null) window.cancelAnimationFrame(rafMeasureId);
      mo?.disconnect();
      ro?.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", scheduleMeasure);
      window.removeEventListener("load", scheduleMeasure);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  if (!ok || theme.scene.enabled === false) return null;
  const activeLoop = !paused && tabVisible;

  return (
    <div className="scene" aria-hidden="true">
      <SceneBoundary>
        <Canvas
          frameloop={activeLoop ? "always" : "never"}
          dpr={isMobile ? [1, 1.25] : [1, 1.5]}
          camera={{ position: [0, 0, 10], fov: 40, near: 0.1, far: 60 }}
          gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
          onCreated={({ gl }) => {
            gl.domElement.addEventListener("webglcontextlost", (e) => e.preventDefault(), false);
          }}
        >
          <Scene reduced={reduced} theme={theme} mobile={isMobile} />
        </Canvas>
      </SceneBoundary>
    </div>
  );
}
