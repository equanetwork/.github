import { createDirector } from "./director.js";
import { createPointerFollow } from "./pointer-follow.js";
import { createCoinScene } from "./coin-scene.js";
import { createHeroGlobe } from "./hero-globe.js";

function loadScript(name) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `/landing/vendor/${name}.min.js`;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject(new Error(`The ${name} library could not be loaded.`));
    };
    document.head.appendChild(script);
  });
}

const noopSwapScene = {
  coinPose(_lead, source, ticker) {
    return { pose: source, ticker };
  },
  draw() {},
  setTokens() {},
};

export async function mountHero() {
  const root = document.documentElement;
  root.classList.add("has-js", "is-loading");
  root.dataset.landing = "true";
  root.dataset.fontCombo = "baseline";

  await loadScript("gsap");
  await loadScript("d3-array");
  await loadScript("d3-geo");

  const abort = new AbortController();
  const listen = (target, type, handler, options = {}) => {
    target.addEventListener(type, handler, { ...options, signal: abort.signal });
  };

  const director = createDirector();
  const media = matchMedia("(prefers-reduced-motion: reduce)");
  director.reduced = media.matches;
  director.heroTickerVisible = false;

  const canvas = document.getElementById("coins");
  const fallback = document.getElementById("coin-fallback");
  const globeCanvas = document.querySelector(".hero-globe__canvas");
  const globeFallback = document.querySelector(".hero-globe__fallback");

  const [scene, globe] = await Promise.all([
    createCoinScene(canvas, fallback, director, noopSwapScene, abort.signal),
    createHeroGlobe(globeCanvas, globeFallback, director, abort.signal),
  ]);

  director.reduced ||= !scene.gpu;
  root.dataset.motion = director.reduced ? "reduced" : "full";
  root.classList.remove("is-loading");

  const gsap = window.gsap;
  const introOffset = getComputedStyle(root).getPropertyValue("--sp-4").trim();
  const intro = gsap
    .timeline()
    .to(
      director,
      {
        intro: 1,
        duration: director.reduced ? 0.35 : 1.5,
        ease: "power2.out",
      },
      0,
    )
    .from(
      ".hero__eyebrow, .hero__title, .hero__foot",
      {
        opacity: 0,
        y: director.reduced ? 0 : introOffset,
        duration: 0.7,
        stagger: 0.1,
        ease: "power2.out",
      },
      0,
    );

  const pointerFollow = createPointerFollow({ gsap, director });
  listen(
    window,
    "pointermove",
    (event) => {
      pointerFollow.move(
        event.clientX,
        event.clientY,
        innerWidth,
        innerHeight,
        event.pointerType,
      );
    },
    { passive: true },
  );
  listen(document, "pointerleave", () => pointerFollow.center());
  listen(window, "blur", () => pointerFollow.reset());
  listen(media, "change", () => {
    director.reduced = media.matches || !scene.gpu;
    root.dataset.motion = director.reduced ? "reduced" : "full";
    if (director.reduced) {
      pointerFollow.reset();
      intro.progress(1);
    }
  });
  listen(document, "visibilitychange", () => {
    if (document.hidden) pointerFollow.reset();
    document.hidden ? intro.pause() : intro.resume();
  });

  let globeTime = null;
  const globeBounds = document.querySelector(".hero-globe");
  const draw = (time) => {
    director.time = time;
    const elapsed = Math.min(0.1, Math.max(0, time - (globeTime ?? time)));
    globeTime = time;
    if (document.hidden) return;
    const globeRect = globeBounds.getBoundingClientRect();
    if (
      !director.reduced &&
      globeRect.bottom > 0 &&
      globeRect.top < innerHeight &&
      globeRect.right > 0 &&
      globeRect.left < innerWidth
    ) {
      // Match Prop: a full revolution takes three minutes.
      director.globeLongitude =
        ((director.globeLongitude + elapsed * 2 + 180) % 360) - 180;
      director.globeConnectionTime += elapsed;
    }
    globe.updateConnections();
    globe.draw();
    scene.draw();
  };

  gsap.ticker.add(draw);

  return () => {
    abort.abort();
    gsap.ticker.remove(draw);
    intro.kill();
    pointerFollow.dispose();
    scene.dispose();
    globe.dispose();
  };
}
