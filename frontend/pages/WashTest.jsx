import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import "./WashTest.css";

const tees = [
  {
    id: "standard",
    name: "STANDARD TEE",
    colourLoss: 11,
    shrinkage: 2.1,
    fadeStrength: 0.72,
  },
  {
    id: "ounce",
    name: "OUNCE TEE",
    colourLoss: 1,
    shrinkage: 0.2,
    fadeStrength: 0.12,
  },
];

function getMetrics(washes, tee) {
  const progress = (washes - 1) / 49;
  return {
    colourKept: (100 - tee.colourLoss * progress).toFixed(1),
    shrinkage: (tee.shrinkage * progress).toFixed(2),
  };
}

function TeeComparison({ tee, washes, onChange, fadeRef }) {
  const metrics = getMetrics(washes, tee);
  const progress = (washes - 1) / 49;

  return (
    <article className={`wash__tee wash__tee--${tee.id}`}>
      <header className="wash__tee-header">
        <h3 className={`wash__name wash__name--${tee.id}`}>{tee.name}</h3>
        <span className="wash__tag">{tee.id === "standard" ? "REFERENCE" : "GARMENT-DYED"}</span>
      </header>

      <div
        className="wash__shirt-stage"
        role="img"
        aria-label={`${tee.name}, after ${washes} washes`}
      >
        <img
          className={`wash__shirt-image wash__shirt-image--${tee.id}`}
          src="/wash1.webp"
          alt=""
          draggable="false"
        />
        <img
          ref={fadeRef}
          className={`wash__shirt-image wash__shirt-image--${tee.id} wash__shirt-image--faded`}
          src="/wash1.webp"
          alt=""
          aria-hidden="true"
          draggable="false"
          style={{ "--fade-strength": tee.fadeStrength }}
        />
      </div>

      <div className="wash__metrics" aria-live="polite">
        <p className="wash__stat">
          <span>Colour Kept</span>
          <b>{metrics.colourKept}<i>%</i></b>
        </p>
        <p className="wash__stat">
          <span>Shrinkage</span>
          <b>{metrics.shrinkage}<i>%</i></b>
        </p>
      </div>

      <div className="wash__slider">
        <div className="wash__count">
          <label htmlFor={`wash-slider-${tee.id}`}>WASH COUNT</label>
          <span><b>{String(washes).padStart(2, "0")}</b><i> / 50</i></span>
        </div>
        <input
          id={`wash-slider-${tee.id}`}
          min="1"
          max="50"
          step="1"
          type="range"
          value={washes}
          aria-label={`${tee.name} wash count`}
          aria-valuetext={`${washes} washes`}
          style={{ "--fill": `${progress * 100}%` }}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <div className="wash__range-labels" aria-hidden="true">
          <span>01</span>
          <span>50</span>
        </div>
      </div>
    </article>
  );
}

export default function WashTest() {
  const [washes, setWashes] = useState({ standard: 15, ounce: 15 });
  const standardFadeRef = useRef(null);
  const ounceFadeRef = useRef(null);

  useEffect(() => {
    const standardFade = gsap.to(standardFadeRef.current, {
      opacity: ((washes.standard - 1) / 49) * tees[0].fadeStrength,
      duration: 0.2,
      ease: "power1.out",
      overwrite: true,
    });
    const ounceFade = gsap.to(ounceFadeRef.current, {
      opacity: ((washes.ounce - 1) / 49) * tees[1].fadeStrength,
      duration: 0.2,
      ease: "power1.out",
      overwrite: true,
    });
    return () => {
      standardFade.kill();
      ounceFade.kill();
    };
  }, [washes]);

  const updateWashes = (type, count) => {
    setWashes((current) => ({ ...current, [type]: count }));
  };

  return (
    <section className="wash" id="wash" aria-label="The wash test">
      <div className="wash__copy">
        <p className="wash__eyebrow">THE DURABILITY TEST</p>
        <h2 className="h2">Fifty washes <em className="accent">later</em>.</h2>
        <p className="lead">
          Compare how colour and shape hold up, wash by wash. Move each slider
          independently to see the difference.
        </p>
      </div>

      <div className="wash__comparisons">
        {tees.map((tee) => (
          <TeeComparison
            key={tee.id}
            tee={tee}
            washes={washes[tee.id]}
            onChange={(count) => updateWashes(tee.id, count)}
            fadeRef={tee.id === "standard" ? standardFadeRef : ounceFadeRef}
          />
        ))}
      </div>
    </section>
  );
}
