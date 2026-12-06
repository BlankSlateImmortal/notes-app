// The stealth flight into the private space (plan 9.1): after the code, the ship crosses the dark with its lights off. No beam, no
// title card, no sound. About 1.9 s; a click or a key skips it. The address changes when it ends (or at once with reduced motion).
const SHIP = '<svg viewBox="0 0 120 40" aria-hidden="true"><path d="M2 22 L40 14 L70 4 L118 20 L70 28 L40 30 Z"/><path d="M40 14 L52 20 L40 30" fill="none"/></svg>';

export function stealthTo(hash = '#/private') {
  return new Promise((resolve) => {
    const go = () => { location.hash = hash; resolve(); };
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { go(); return; }
    const el = document.createElement('div');
    el.className = 'stealth';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = Array.from({ length: 70 }, () => `<i style="left:${(Math.random() * 100).toFixed(1)}%;top:${(Math.random() * 100).toFixed(1)}%;opacity:${(0.3 + Math.random() * 0.6).toFixed(2)}"></i>`).join('') + '<svg class="st-trail" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M-5 70 C30 52 60 48 105 30" vector-effect="non-scaling-stroke"/></svg>' + SHIP + '<span>RUNNING DARK</span>';
    document.body.appendChild(el);
    let done = false;
    const end = () => { if (done) return; done = true; document.removeEventListener('keydown', end, true); go(); setTimeout(() => el.remove(), 350); };
    el.addEventListener('click', end);
    document.addEventListener('keydown', end, true);
    setTimeout(end, 1750);
  });
}
