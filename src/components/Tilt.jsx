import { useRef } from "react";

/**
 * 3D tilt on hover (60 FPS rAF-throttled, zero reflow on touch devices).
 */
export default function Tilt({ children, max = 7, glare = true, className = "", as: Tag = "div", ...rest }) {
  const ref = useRef(null);
  const rafRef = useRef(0);
  const rectRef = useRef(null);

  const onEnter = (e) => {
    if (e.pointerType === "touch" || max === 0) return;
    if (ref.current) rectRef.current = ref.current.getBoundingClientRect();
  };

  const onMove = (e) => {
    if (e.pointerType === "touch" || max === 0) return;
    const el = ref.current;
    if (!el) return;
    const x = e.clientX;
    const y = e.clientY;
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      const r = rectRef.current || el.getBoundingClientRect();
      rectRef.current = r;
      if (!r.width || !r.height) return;
      const px = Math.min(1, Math.max(0, (x - r.left) / r.width));
      const py = Math.min(1, Math.max(0, (y - r.top) / r.height));
      el.style.setProperty("--rx", `${((0.5 - py) * max * 2).toFixed(2)}deg`);
      el.style.setProperty("--ry", `${((px - 0.5) * max * 2).toFixed(2)}deg`);
      el.style.setProperty("--gx", `${(px * 100).toFixed(1)}%`);
      el.style.setProperty("--gy", `${(py * 100).toFixed(1)}%`);
      el.dataset.hover = "1";
    });
  };

  const onLeave = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    rectRef.current = null;
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
    delete el.dataset.hover;
  };

  return (
    <Tag
      ref={ref}
      className={`tilt ${className}`}
      onPointerEnter={onEnter}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      {...rest}
    >
      {children}
      {glare ? <span className="tilt-glare" aria-hidden="true" /> : null}
    </Tag>
  );
}
