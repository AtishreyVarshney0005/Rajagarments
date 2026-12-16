import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import "./NextDrop.css";

export default function NextDrop() {
  const tagZoneRef = useRef(null);
  const hangerRef = useRef(null);
  const swingKickRef = useRef(0);
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    const zone = tagZoneRef.current;
    const hanger = hangerRef.current;

    if (!zone || !hanger || prefersReducedMotion) {
      return undefined;
    }

    gsap.set(hanger, { transformPerspective: 900, transformOrigin: "50% 0%" });
    const motion = { angle: 0, velocity: 0, pitch: 0, yaw: 0 };
    const pointer = { targetAngle: 0, lastX: null };
    const startTime = performance.now();
    let previousTime = 0;

    const handlePointerMove = (event) => {
      if (event.pointerType !== "mouse") return;

      const bounds = zone.getBoundingClientRect();
      const anchorX = bounds.left + bounds.width / 2;
      const dx = Math.max(bounds.left - event.clientX, 0, event.clientX - bounds.right);
      const dy = Math.max(bounds.top - event.clientY, 0, event.clientY - bounds.bottom);
      const proximity = 1 - gsap.utils.clamp(0, 1, Math.hypot(dx, dy) / 220);
      const horizontal = gsap.utils.clamp(
        -1,
        1,
        (event.clientX - anchorX) / Math.max(bounds.width * 0.48, 1),
      );

      pointer.targetAngle = horizontal * 0.12 * proximity;
      if (pointer.lastX !== null) {
        const pointerImpulse = (event.clientX - pointer.lastX) / Math.max(bounds.width, 1) * 1.5;
        motion.velocity += gsap.utils.clamp(pointerImpulse, -0.35, 0.35) * proximity;
      }
      pointer.lastX = event.clientX;
    };
    const handlePointerLeave = () => {
      pointer.targetAngle = 0;
      pointer.lastX = null;
    };

    const tick = () => {
      const now = performance.now();
      const delta = previousTime ? Math.min((now - previousTime) / 1000, 0.05) : 0;
      previousTime = now;

      const elapsed = (now - startTime) / 1000;
      const idleAngle = Math.sin(elapsed * 0.8) * 0.022;
      const targetAngle = idleAngle + pointer.targetAngle;
      const acceleration = 17.64 * (targetAngle - motion.angle) - 1.55 * motion.velocity;
      motion.velocity += acceleration * delta + swingKickRef.current;
      swingKickRef.current = 0;
      motion.angle += motion.velocity * delta;

      const tilt = motion.angle * 180 / Math.PI;
      const easing = 1 - Math.exp(-delta * 5);
      const targetPitch = Math.sin(elapsed * 1.15 + motion.angle * 2) * 1.2
        + tilt * 0.08 + pointer.targetAngle * 12;
      const targetYaw = pointer.targetAngle * 35 + motion.velocity * 5;
      motion.pitch += (targetPitch - motion.pitch) * easing;
      motion.yaw += (targetYaw - motion.yaw) * easing;
      gsap.set(hanger, {
        rotation: tilt,
        rotationX: motion.pitch,
        rotationY: motion.yaw,
      });
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerleave", handlePointerLeave);
    gsap.ticker.add(tick);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerleave", handlePointerLeave);
      gsap.ticker.remove(tick);
      gsap.killTweensOf(hanger);
    };
  }, []);

  return (
    <section className="drop" id="drop" aria-label="Next drop">
      <div className="drop__copy">
        <p className="eyebrow">NEXT DROP</p>
        <h2 className="h2 h2--xl">Drop 02 lands <em className="accent">soon</em>.</h2>
        <p className="lead">
          A new collection is on the way. Check back soon for launch details.
        </p>
        <div className="count" aria-live="off">
          <p className="count__live">Launch details coming soon</p>
        </div>
        <div className="drop__form" aria-describedby="drop-signup-note">
          <label className="sr-only" htmlFor="drop-email">Email</label>
          <input
            id="drop-email"
            type="email"
            placeholder="you@email.com"
            autoComplete="email"
            disabled
          />
          <button type="button" className="btn btn--ink" disabled>
            Notify me
          </button>
        </div>
        <p className="drop__note" id="drop-signup-note">
          Email signups are not available yet. No email address is collected.
        </p>
      </div>
      <div className="drop__tagzone" ref={tagZoneRef}>
        <span className="drop__rail" aria-hidden="true" />
        <div className="drop__hanger" ref={hangerRef}>
          <span className="drop__string" />
          <button
            className="drop__tag"
            type="button"
            onClick={() => {
              swingKickRef.current += 0.32;
            }}
            disabled={prefersReducedMotion}
            aria-label="Nudge the RAJA DROP 02 clothing tag"
          >
            <div className="drop__card">
              <span className="drop__hole" />
              <p className="drop__t1">OUNCE</p>
              <p className="drop__t2">DROP 02</p>
              <p className="drop__date">21.11</p>
              <p className="drop__t3">300 PCS · 8.5 OZ</p>
              <span className="drop__barcode" />
            </div>
          </button>
        </div>
      </div>
    </section>
  );
}
