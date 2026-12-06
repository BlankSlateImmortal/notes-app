// Music vault: two sections. LIBRARY (the turntable, js/views/music-library.js) holds the songs you listen to; STUDIO · MY SONGS
// (js/views/music.js) is where you write your own. The last one used opens next time; a link to a studio song or playlist opens
// the studio.
import { getNote, getSetting, setSetting } from '../store.js';

export async function render(root, ctx) {
  // plan S12 step 12.2: a cabinet (board MU2), one song (MU3) and the sound bank (MU4) have their own pages in the room
  if (ctx.noteId === 'cabinet' && ctx.part) return (await import('./mu-cabinet.js')).render(root, { cabId: ctx.part });
  if (ctx.noteId === 'sounds') return (await import('./sound-bank.js')).render(root);
  if (ctx.noteId && ctx.part === 'song') return (await import('./mu-song.js')).render(root, { noteId: ctx.noteId });
  let cleanup = null;
  let token = 0;
  async function show(section, noteId = null) {
    const my = ++token;
    if (cleanup) { await cleanup(); cleanup = null; }
    if (my !== token) return;
    await setSetting('music.section', section);
    document.body.dataset.musicSection = section;
    root.innerHTML = '';
    if (section === 'studio') {
      const mod = await import('./music.js');
      cleanup = await mod.render(root, { ...ctx, noteId });
      const head = root.querySelector('.m-head');
      if (head && !head.querySelector('[data-to-library]')) {
        head.insertAdjacentHTML('afterbegin', '<button class="m-small m-tolib" data-to-library>◉ LIBRARY</button>');
        head.querySelector('[data-to-library]').addEventListener('click', () => show('library'));
      }
    } else {
      const mod = await import('./music-library.js');
      cleanup = await mod.render(root, { ...ctx, noteId }, { show });
    }
  }
  let section = (await getSetting('music.section', 'library')) || 'library';
  if (ctx.noteId) {
    const n = await getNote(ctx.noteId);
    const k = n?.meta?.kind || 'song';
    section = k === 'song' || k === 'playlist' ? 'studio' : 'library';
  }
  await show(section, ctx.noteId);
  return async () => { token++; delete document.body.dataset.musicSection; if (cleanup) await cleanup(); };
}
