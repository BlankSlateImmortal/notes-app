// The loupe (plan 2.1), shared by the CSS cabinet (scene.js) and the rendered one (rendered.js).
// A steel loupe rests on a folder tab and glides to whichever tab is hovered or focused, magnifying its name.
// Folders are `.cab-folder` elements with a `.cab-tab` inside; `stage` is the positioned parent the loupe moves in.
export const LOUPE_HTML = `
    <div class="cab-loupe" aria-hidden="true">
      <span class="cab-loupe-handle"></span>
      <span class="cab-loupe-glass"><span class="cab-loupe-text"><b></b><span></span></span></span>
    </div>`;

/**
 * `isSettled()` says whether folders may be pointed at yet. With `manual`, the caller decides which folder is pointed at and
 * calls aim(folder) (the rendered cabinet does, from its physics hit test); otherwise the loupe follows pointerover itself.
 * Returns { show(), rest(), aim(folder), destroy() }.
 */
export function mountLoupe(stage, list, isSettled, { manual = false } = {}) {
  const loupe = stage.querySelector('.cab-loupe');
  const lText = loupe.querySelector('.cab-loupe-text');
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let target = null;
  let pos = null;
  let raf = 0;
  let still = 0;

  function aimAt(folder) {
    if (!folder || target === folder) return;
    target = folder;
    const st = folder.style;
    lText.querySelector('b').textContent = folder.querySelector('.cab-tab b')?.textContent || '';
    loupe.style.setProperty('--len', Math.max(4, lText.querySelector('b').textContent.length));
    lText.querySelector('span').textContent = folder.querySelector('.cab-tab > span')?.textContent || '';
    loupe.style.setProperty('--lface', st.getPropertyValue('--face') || '#1b2030');
    loupe.style.setProperty('--link', st.getPropertyValue('--fink') || '#e9edf2');
    still = 0;
    if (!raf) raf = requestAnimationFrame(follow);
  }
  // Follow the tab every frame while it moves (it lifts on hover), easing toward it.
  function follow() {
    raf = 0;
    if (!target || !target.isConnected) return;
    const s0 = stage.getBoundingClientRect();
    const r = target.querySelector('.cab-tab').getBoundingClientRect();
    const goal = { x: r.left + r.width / 2 - s0.left, y: r.top + r.height / 2 - s0.top };
    if (!pos || reduce) pos = { ...goal };
    else { pos.x += (goal.x - pos.x) * 0.2; pos.y += (goal.y - pos.y) * 0.2; }
    loupe.style.transform = `translate(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px)`;
    const d = Math.abs(goal.x - pos.x) + Math.abs(goal.y - pos.y);
    still = d < 0.3 ? still + 1 : 0;
    if (still < 30) raf = requestAnimationFrame(follow);
  }
  const pick = (e) => { const f = e.target.closest?.('.cab-folder'); if (f && isSettled()) aimAt(f); };
  if (!manual) {
    list.addEventListener('pointerover', pick);
    list.addEventListener('focusin', pick);
  }
  const rest = () => {
    const all = list.querySelectorAll('.cab-folder:not(.cab-folder--new)');
    if (all.length) { target = null; aimAt(all[all.length - 1]); }
  };
  const onResize = () => { if (target) { pos = null; still = 0; if (!raf) raf = requestAnimationFrame(follow); } };
  window.addEventListener('resize', onResize);
  return {
    show() { stage.classList.add('has-loupe'); rest(); },
    rest,
    aim: (folder) => { if (isSettled()) aimAt(folder); },
    destroy() { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); },
  };
}
