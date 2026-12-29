// Film scores to read by, in the Log's story. Plays the official YouTube uploads in YouTube's own player: nothing is downloaded,
// and nothing loads from YouTube until a film is picked. The player sits outside the page text, so it plays on between chapters.
export const SCORES = [
  { id: 'dune', name: 'Dune', src: 'uTmBeR32GRA' },
  { id: 'dune2', name: 'Dune: Part Two', list: 'OLAK5uy_n7XC2b7RGlYFwWtXrFrKoARDZScip1GpQ' },
  { id: 'dune3', name: 'Dune: Part Three', src: 'rns9x15b2Ug' },
  { id: 'interstellar', name: 'Interstellar', src: 'YF1eYbfbH5k' },
  { id: 'oppenheimer', name: 'Oppenheimer', list: 'OLAK5uy_mILURVALxTqJ_zGiItm1omaSNWl28HCkw' },
  { id: 'reze', name: 'Chainsaw Man: Reze Arc', list: 'PLRW80bBvVD3WHPtbMNZ6mZyCsTdZgB3CY' },
  { id: 'doomsday', name: 'Avengers: Doomsday', list: 'OLAK5uy_ncQYtIBPqlLR6upMN62EDyk1Cwe8Kc50k' },
];

export function embedUrl(s) {
  const base = 'https://www.youtube-nocookie.com/embed/';
  return s.list ? `${base}videoseries?list=${s.list}&autoplay=1&playsinline=1` : `${base}${s.src}?autoplay=1&playsinline=1`;
}

/** Put the picker and player in el. Returns { show(on) }: the picker shows only in the story; a playing score stays. */
export function mountMusic(el) {
  let on = null, story = false;
  el.className = 'lg-music';
  el.innerHTML = `<label>Music <select aria-label="Film score to read by"><option value="">Off</option>${SCORES.map((s) => `<option value="${s.id}">${s.name}</option>`).join('')}</select></label><div class="lg-player"></div>`;
  const player = el.querySelector('.lg-player');
  const draw = () => { el.hidden = !story && !on; };
  el.querySelector('select').addEventListener('change', (e) => {
    on = SCORES.find((s) => s.id === e.target.value) || null;
    player.textContent = '';
    if (on && !navigator.onLine) { player.textContent = 'Music needs a connection.'; on = null; e.target.value = ''; }
    else if (on) {
      const f = document.createElement('iframe');
      f.src = embedUrl(on); f.title = `${on.name}, on YouTube`; f.allow = 'autoplay; encrypted-media; picture-in-picture'; f.allowFullscreen = true;
      f.referrerPolicy = 'strict-origin-when-cross-origin'; // YouTube refuses to play without it
      player.append(f);
    }
    draw();
  });
  draw();
  return { show(v) { story = v; draw(); } };
}
