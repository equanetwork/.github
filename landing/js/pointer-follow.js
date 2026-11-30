// A short ease lets the coins trail the pointer without overshoot.
// Reusable GSAP tweens keep input out of the renderers and avoid per-event allocation.
export function createPointerFollow({ gsap, director }) {
  const options = { duration: .32, ease: 'power2.out' };
  const x = gsap.quickTo(director, 'mouseX', options);
  const y = gsap.quickTo(director, 'mouseY', options);
  let disposed = false;
  function reset() {
    x.tween.pause(); y.tween.pause();
    director.mouseX = director.mouseY = 0;
  }
  return {
    move(clientX, clientY, width, height, pointerType = 'mouse') {
      if (disposed) return;
      if (director.reduced || pointerType === 'touch' || !width || !height) { reset(); return; }
      x(Math.max(-1, Math.min(1, clientX / width * 2 - 1)), director.mouseX);
      y(Math.max(-1, Math.min(1, clientY / height * 2 - 1)), director.mouseY);
    },
    center() {
      if (disposed) return;
      if (director.reduced) reset();
      else { x(0, director.mouseX); y(0, director.mouseY); }
    },
    reset,
    dispose() { disposed = true; x.tween.kill(); y.tween.kill(); }
  };
}
