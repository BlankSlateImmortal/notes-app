// Reads the title, artist, album, year and cover picture from an MP3's ID3v2 tag (v2.2–v2.4), so an imported song needs no typing
// (Music library, plan 2.3). Pure: give it the file's first bytes (a Uint8Array). Unknown or missing tags give an empty result.
const syncsafe = (b, i) => ((b[i] & 0x7f) << 21) | ((b[i + 1] & 0x7f) << 14) | ((b[i + 2] & 0x7f) << 7) | (b[i + 3] & 0x7f);
const u32 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;

function text(bytes, enc) {
  let s;
  if (enc === 1 || enc === 2) {
    let le = enc === 1;
    let i = 0;
    if (enc === 1 && bytes[0] === 0xfe && bytes[1] === 0xff) { le = false; i = 2; } else if (enc === 1 && bytes[0] === 0xff && bytes[1] === 0xfe) { le = true; i = 2; }
    const codes = [];
    for (; i + 1 < bytes.length; i += 2) codes.push(le ? bytes[i] | (bytes[i + 1] << 8) : (bytes[i] << 8) | bytes[i + 1]);
    s = String.fromCharCode(...codes);
  } else if (enc === 3) s = new TextDecoder('utf-8').decode(bytes);
  else s = String.fromCharCode(...bytes);
  return s.replace(/\0+$/, '').split('\0')[0].trim();
}

/** → { title, artist, album, year, cover: { mime, data: Uint8Array } | null } */
export function readID3(b) {
  const out = { title: '', artist: '', album: '', year: null, cover: null };
  if (!b || b.length < 10 || b[0] !== 0x49 || b[1] !== 0x44 || b[2] !== 0x33) return out; // "ID3"
  const ver = b[3];
  const flags = b[5];
  const end = Math.min(b.length, 10 + syncsafe(b, 6));
  let i = 10;
  if (flags & 0x40 && ver >= 3) i += ver === 4 ? syncsafe(b, 10) : u32(b, 10) + 4; // extended header
  const idLen = ver === 2 ? 3 : 4;
  const hdr = ver === 2 ? 6 : 10;
  const map = ver === 2 ? { TT2: 'title', TP1: 'artist', TAL: 'album', TYE: 'year', PIC: 'pic' } : { TIT2: 'title', TPE1: 'artist', TALB: 'album', TYER: 'year', TDRC: 'year', APIC: 'pic' };
  while (i + hdr <= end) {
    const id = String.fromCharCode(...b.subarray(i, i + idLen));
    if (!/^[A-Z0-9]+$/.test(id)) break; // padding
    const size = ver === 2 ? (b[i + 3] << 16) | (b[i + 4] << 8) | b[i + 5] : ver === 4 ? syncsafe(b, i + 4) : u32(b, i + 4);
    const body = b.subarray(i + hdr, Math.min(end, i + hdr + size));
    const key = map[id];
    if (key === 'pic' && !out.cover && body.length > 4) {
      const enc = body[0];
      let j = 1;
      let mime;
      if (ver === 2) { mime = { JPG: 'image/jpeg', PNG: 'image/png' }[String.fromCharCode(...body.subarray(1, 4))] || 'image/jpeg'; j = 4; } else {
        const z = body.indexOf(0, 1); mime = String.fromCharCode(...body.subarray(1, z)) || 'image/jpeg'; j = z + 1;
      }
      j += 1; // picture type
      if (enc === 1 || enc === 2) { while (j + 1 < body.length && !(body[j] === 0 && body[j + 1] === 0)) j += 2; j += 2; } else { while (j < body.length && body[j] !== 0) j++; j += 1; }
      if (!mime.includes('/')) mime = `image/${mime.toLowerCase() === 'jpg' ? 'jpeg' : mime.toLowerCase()}`;
      out.cover = { mime, data: body.slice(j) };
    } else if (key && key !== 'pic' && body.length > 1) {
      const v = text(body.subarray(1), body[0]);
      if (key === 'year') { const y = parseInt(v, 10); if (y > 1000) out.year = y; } else if (v && !out[key]) out[key] = v;
    }
    i += hdr + size;
  }
  return out;
}
