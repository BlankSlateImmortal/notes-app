// Loads the vendored GSAP + ScrambleText (assets/vendor, cached by sw.js) once, as classic scripts: both are UMD builds that
// set window.gsap / window.ScrambleTextPlugin. Resolves gsap with the plugin registered, or rejects if the files can't load.
const DIR = new URL('../../assets/vendor/', import.meta.url);
let ready = null;

const script = (name) => new Promise((res, rej) => {
  const s = document.createElement('script');
  s.src = new URL(name, DIR).href;
  s.onload = res;
  s.onerror = () => rej(new Error(`could not load ${name}`));
  document.head.appendChild(s);
});

export function loadGsap() {
  if (!ready) {
    ready = (async () => {
      if (!window.gsap) await script('gsap.min.js');
      if (!window.ScrambleTextPlugin) await script('ScrambleTextPlugin.min.js');
      window.gsap.registerPlugin(window.ScrambleTextPlugin);
      return window.gsap;
    })();
    ready.catch(() => { ready = null; });
  }
  return ready;
}

/** A 4-point star field as SVG circles; `seed` keeps it the same between visits. */
export function starsSVG(w, h, n, seed = 7) {
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  let out = '';
  for (let i = 0; i < n; i++) {
    const tw = rnd() < 0.18 ? ' class="tw"' : '';
    out += `<circle${tw} cx="${(rnd() * w).toFixed(0)}" cy="${(rnd() * h).toFixed(0)}" r="${[0.6, 0.8, 1, 1.2][Math.floor(rnd() * 4)]}" opacity="${(0.2 + rnd() * 0.5).toFixed(2)}"></circle>`;
  }
  return out;
}

/** A full-screen layer in `color` that fades away once the router has drawn the next screen (or after 1.5 s). */
export function bridge(color, { hold = 0 } = {}) {
  const v = document.createElement('div');
  v.className = 'sp-bridge';
  v.style.background = color;
  document.body.appendChild(v);
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    window.removeEventListener('vaults:routed', go);
    setTimeout(() => {
      v.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 500, easing: 'ease-out', fill: 'forwards' }).finished
        .catch(() => {}).then(() => v.remove());
    }, hold);
  };
  window.addEventListener('vaults:routed', go);
  setTimeout(go, 1500);
  return v;
}
