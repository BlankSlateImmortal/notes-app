// The shared rich-text editor every vault uses. It saves on its own a moment
// after you stop typing. Images live in IndexedDB; the note only stores
// <img data-blob="id">, and the real picture is filled in when shown.
import { saveNote, addBlob, nextName, blobURL } from './store.js';
import { debounce, countWords } from './ui.js';

const ALLOWED = new Set(['P', 'DIV', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'BLOCKQUOTE', 'IMG', 'SPAN', 'A', 'CODE', 'PRE']);
const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE', 'LINK', 'META']);

function walk(node) {
  for (const c of [...node.childNodes]) {
    if (c.nodeType === 1) {
      if (!ALLOWED.has(c.tagName)) {
        if (DROP.has(c.tagName)) c.remove();
        else { walk(c); c.replaceWith(...c.childNodes); }
        continue;
      }
      for (const a of [...c.attributes]) {
        const keep = (c.tagName === 'IMG' && (a.name === 'data-blob' || a.name === 'alt'))
          || (c.tagName === 'A' && a.name === 'href' && /^(https?:|#\/v\/)/i.test(a.value));
        if (!keep) c.removeAttribute(a.name);
      }
      walk(c);
    } else if (c.nodeType !== 3) {
      c.remove();
    }
  }
}

export function sanitize(html) {
  const t = document.createElement('template');
  t.innerHTML = html || '';
  walk(t.content);
  return t.innerHTML;
}

export function serialize(el) {
  const c = el.cloneNode(true);
  c.querySelectorAll('img').forEach((i) => i.removeAttribute('src'));
  return sanitize(c.innerHTML);
}

export function hydrate(el) {
  el.querySelectorAll('img[data-blob]:not([src])').forEach(async (img) => {
    img.src = await blobURL(img.dataset.blob);
  });
}

export function mountEditor(el, note, { onStatus = () => {}, onWords = () => {}, onBlobs = () => {}, onChange = () => {}, delay = 500 } = {}) {
  el.innerHTML = sanitize(note.html);
  el.contentEditable = 'true';
  el.classList.add('editor');
  el.setAttribute('role', 'textbox');
  el.setAttribute('aria-multiline', 'true');
  hydrate(el);

  let range = null;
  const onSel = () => {
    const s = getSelection();
    if (s.rangeCount && el.contains(s.anchorNode)) range = s.getRangeAt(0).cloneRange();
  };
  document.addEventListener('selectionchange', onSel);

  const save = debounce(async () => { await saveNote(note); onStatus('SAVED'); }, delay);
  const changed = () => {
    note.html = serialize(el);
    note.text = el.innerText.trim();
    onWords(countWords(note.text));
    onChange(note);
    onStatus('SAVING…');
    save();
  };
  el.addEventListener('input', changed);

  const restore = () => {
    el.focus();
    if (range) { const s = getSelection(); s.removeAllRanges(); s.addRange(range); }
  };

  const onPaste = async (e) => {
    const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
    e.preventDefault();
    if (files.length) {
      for (const f of files) {
        const b = await addBlob(note.id, f, { kind: 'image', name: await nextName(note.id, 'image') });
        api.insertImage(b.id, b.name);
      }
      onBlobs();
    } else {
      document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
    }
  };
  el.addEventListener('paste', onPaste);

  onWords(countWords(el.innerText));

  const api = {
    note,
    el,
    exec(cmd, val) { restore(); document.execCommand(cmd, false, val); changed(); },
    insertImage(id, name) {
      const img = document.createElement('img');
      img.dataset.blob = id;
      img.alt = name || '';
      restore();
      const s = getSelection();
      if (s.rangeCount && el.contains(s.anchorNode)) {
        const r = s.getRangeAt(0);
        r.deleteContents();
        r.insertNode(img);
        r.setStartAfter(img);
        r.collapse(true);
        s.removeAllRanges();
        s.addRange(r);
      } else {
        el.appendChild(img);
      }
      hydrate(el);
      changed();
    },
    removeImage(id) {
      el.querySelectorAll(`img[data-blob="${CSS.escape(id)}"]`).forEach((i) => i.remove());
      changed();
    },
    // Change other fields (title, meta) and save them with the same timer.
    patch(fields) {
      Object.assign(note, fields);
      onChange(note);
      onStatus('SAVING…');
      save();
    },
    flush() { return save.flush(); },
    destroy() {
      document.removeEventListener('selectionchange', onSel);
      el.removeEventListener('input', changed);
      el.removeEventListener('paste', onPaste);
      el.contentEditable = 'false';
    },
  };
  return api;
}
