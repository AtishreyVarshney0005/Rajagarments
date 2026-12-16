import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { cropTransparentImage } from "../imageUtils.js";
import "./WeightTest.css";

const shirtImages = {
  black: "/New%20Product%20Image/4.webp",
  white: "/New%20Product%20Image/1.webp",
};

const weights = {
  black: {
    grams: 300,
    name: "Black tee",
  },
  white: {
    grams: 150,
    name: "White tee",
  },
};
const shirtTypes = Object.keys(weights);

function makeTick(grams) {
  const angle = (180 + (grams / 500) * 180) * (Math.PI / 180);
  const major = grams % 100 === 0;
  const innerRadius = major ? 78 : 84;
  const outerRadius = 94;
  const x1 = Math.cos(angle) * innerRadius;
  const y1 = Math.sin(angle) * innerRadius;
  const x2 = Math.cos(angle) * outerRadius;
  const y2 = Math.sin(angle) * outerRadius;
  const labelRadius = 65;

  return (
    <g key={grams}>
      <line
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        className={`dial__tick${major ? " dial__tick--major" : ""}`}
      />
      {major && (
        <text
          x={Math.cos(angle) * labelRadius}
          y={Math.sin(angle) * labelRadius + 4}
          className="dial__num"
        >
          {grams}
        </text>
      )}
    </g>
  );
}

function ShirtImage({ type, className = "", style }) {
  return (
    <span className={`weight__shirt weight__shirt--${type} ${className}`} style={style}>
      <img
        src={shirtImages[type]}
        alt=""
        draggable="false"
        onLoad={(event) => {
          const image = event.currentTarget;
          if (image.dataset.cropped) return;
          try {
            const { canvas } = cropTransparentImage(image);
            image.dataset.cropped = "true";
            image.src = canvas.toDataURL("image/png");
          } catch (error) {
            console.error(`Could not crop the ${weights[type].name} weight-test image.`, error);
          }
        }}
        onError={() => {
          console.error(`Could not load the ${weights[type].name} weight-test image.`);
        }}
      />
    </span>
  );
}

export default function WeightTest() {
  const [weighedItems, setWeighedItems] = useState([]);
  const [displayWeight, setDisplayWeight] = useState(0);
  const shelfRef = useRef(null);
  const hangerRefs = useRef({});
  const needleRef = useRef(null);
  const counterRef = useRef({ value: 0 });
  const grams = weighedItems.reduce((total, type) => total + weights[type].grams, 0);
  const needleAngle = (grams / 500) * 180 - 90;
  const pointerDraggedRef = useRef(false);

  useEffect(() => {
    gsap.to(counterRef.current, {
      value: grams,
      duration: 0.75,
      ease: "power3.out",
      onUpdate: () => setDisplayWeight(Math.round(counterRef.current.value)),
      overwrite: true,
    });
    gsap.to(needleRef.current, {
      attr: { transform: `rotate(${needleAngle} 0 0)` },
      duration: 0.85,
      ease: "back.out(1.35)",
      overwrite: true,
    });
    if (shelfRef.current) {
      gsap.to(shelfRef.current, {
        "--shelf-lift": grams ? `${grams / 75}px` : "0px",
        duration: 0.45,
        ease: "elastic.out(1, 0.55)",
        overwrite: true,
      });
    }
  }, [grams, needleAngle]);

  const toggleWeighed = (type) => {
    setWeighedItems((current) => (
      current.includes(type)
        ? current.filter((item) => item !== type)
        : [...current, type]
    ));
  };
  const resetScale = () => setWeighedItems([]);

  const handlePointerDown = (event, type, fromPlatform = false) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const item = event.currentTarget;
    const bounds = item.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    const offsetX = event.clientX - bounds.left;
    const offsetY = event.clientY - bounds.top;
    let dragged = false;
    pointerDraggedRef.current = false;
    gsap.set(item, {
      position: "fixed",
      left: bounds.left,
      top: bounds.top,
      width: bounds.width,
      zIndex: 100,
      margin: 0,
    });
    const restore = () => {
      gsap.to(item, {
        left: bounds.left,
        top: bounds.top,
        width: bounds.width,
        scale: 1,
        rotation: 0,
        duration: 0.45,
        ease: "back.out(1.4)",
        onComplete: () => gsap.set(item, { clearProps: "all" }),
      });
    };
    const move = (moveEvent) => {
      if (!dragged && Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) > 5) {
        dragged = true;
        pointerDraggedRef.current = true;
      }
      if (!dragged) return;
      gsap.set(item, {
        left: moveEvent.clientX - offsetX,
        top: moveEvent.clientY - offsetY,
        scale: 1.06,
        rotation: gsap.utils.clamp(-6, 6, (moveEvent.clientX - startX) / 18),
      });
    };
    const removeListeners = () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", end);
      document.removeEventListener("pointercancel", end);
    };
    const end = (endEvent) => {
      removeListeners();
      if (!dragged) {
        restore();
        return;
      }

      const shelfBounds = shelfRef.current?.getBoundingClientRect();
      const droppedOnShelf = shelfBounds
        && endEvent.clientX >= shelfBounds.left - 20
        && endEvent.clientX <= shelfBounds.right + 20
        && endEvent.clientY >= shelfBounds.top - 60
        && endEvent.clientY <= shelfBounds.bottom + 65;

      if (droppedOnShelf && !fromPlatform) {
        const targetWidth = shelfBounds.width * (
          window.matchMedia("(max-width: 600px)").matches ? 0.34 : 0.26
        );
        gsap.to(item, {
          left: shelfBounds.left + shelfBounds.width / 2 - targetWidth / 2,
          top: shelfBounds.top + 6 - targetWidth / 1.45,
          width: targetWidth,
          scale: 1,
          rotation: gsap.utils.random(-2, 2),
          duration: 0.55,
          ease: "power3.out",
          onComplete: () => {
            setWeighedItems((current) => current.includes(type) ? current : [...current, type]);
            gsap.set(item, { clearProps: "all" });
          },
        });
        return;
      }

      if (fromPlatform && !droppedOnShelf) {
        const hangerBounds = hangerRefs.current[type]?.getBoundingClientRect() ?? bounds;
        gsap.to(item, {
          left: hangerBounds.left,
          top: hangerBounds.top,
          width: hangerBounds.width,
          scale: 1,
          rotation: 0,
          duration: 0.55,
          ease: "back.out(1.3)",
          onComplete: () => {
            setWeighedItems((current) => current.filter((itemType) => itemType !== type));
            gsap.set(item, { clearProps: "all" });
          },
        });
        return;
      }

      restore();
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", end);
    document.addEventListener("pointercancel", end);
  };

  return (
    <section className="weight" id="weight" aria-label="The weight test">
      <div className="weight__copy" data-reveal="true" data-in="">
        <p className="eyebrow">TEST 05 · WEIGHT</p>
        <h2 className="h2">Heavy is the <em className="accent">point</em>.</h2>
        <p className="lead">
          Drop either tee onto the platform. The black tee weighs 300 g; add the
          150 g white tee to see the combined weight rise to 450 g.
        </p>
        <ul className="stats">
          <li><b>300 g</b><span>black tee</span></li>
          <li><b>150 g</b><span>white tee</span></li>
          <li><b>450 g</b><span>together</span></li>
        </ul>
        <div className="weight__btns">
          {shirtTypes.map((type) => (
            <button
              key={type}
              type="button"
              className="pill"
              aria-pressed={weighedItems.includes(type)}
              onClick={() => toggleWeighed(type)}
            >
              {weighedItems.includes(type) ? "Remove" : "Weigh"} {weights[type].name}
            </button>
          ))}
          <button type="button" className="pill pill--ghost" data-reset="true" onClick={resetScale}>
            Reset
          </button>
        </div>
      </div>

      <div
        className={`weight__stage${grams ? " is-weighed" : ""}`}
        role="region"
        aria-label="Interactive tee scale. Drag either tee onto the scale."
        data-reveal="true"
        data-in=""
      >
        <p className="weight__prompt">DRAG A TEE ONTO THE SCALE</p>
        <div className="weight__dial" aria-live="polite">
          <svg viewBox="-110 -110 220 130" aria-hidden="true">
            <path d="M-96 0 A96 96 0 0 1 96 0" className="dial__arc" />
            {Array.from({ length: 21 }, (_, index) => makeTick(index * 25))}
            <g
              ref={needleRef}
              data-needle="true"
              className="dial__needle"
              transform="rotate(-90 0 0)"
            >
              <line x1="0" y1="10" x2="0" y2="-88" />
              <circle r="6" />
            </g>
          </svg>
          <p className="dial__read"><b data-grams="true">{displayWeight}</b><i>g</i></p>
          <p className="dial__note" data-note="true">
            {grams === 450
              ? "Both tees · 450 g"
              : grams
                ? `${weighedItems.map((type) => weights[type].name).join(" + ")} · ${grams} g`
                : "Ready to weigh"}
          </p>
        </div>

        <div
          ref={shelfRef}
          className={`weight__shelf${grams ? " is-loaded" : ""}`}
          role="group"
          aria-label="Weighing platform"
        >
          {weighedItems.map((type) => (
            <button
              key={type}
              type="button"
              className={`weight__pan-item weight__pan-item--${type}`}
              aria-label={`Remove ${weights[type].name} from the scale`}
              onPointerDown={(event) => handlePointerDown(event, type, true)}
              onClick={() => {
                if (pointerDraggedRef.current) {
                  pointerDraggedRef.current = false;
                  return;
                }
                toggleWeighed(type);
              }}
            >
              <ShirtImage type={type} className="weight__pan-image" />
            </button>
          ))}
        </div>

        {shirtTypes.map((type) => (
          <button
            key={type}
            ref={(element) => { hangerRefs.current[type] = element; }}
            className={`weight__item weight__item--${type}${weighedItems.includes(type) ? " is-selected" : ""}`}
            type="button"
            aria-label={`Weigh ${weights[type].name}, ${weights[type].grams} grams`}
            aria-pressed={weighedItems.includes(type)}
            onPointerDown={(event) => handlePointerDown(event, type)}
            onClick={() => {
              if (pointerDraggedRef.current) {
                pointerDraggedRef.current = false;
                return;
              }
              toggleWeighed(type);
            }}
          >
            <ShirtImage type={type} />
            <span className="weight__label">{weights[type].name} · {weights[type].grams} g</span>
          </button>
        ))}
        <p className={`weight__hint${grams ? " is-hidden" : ""}`} data-hint="true">
          Drop either tee to compare its weight
        </p>
      </div>
    </section>
  );
}
