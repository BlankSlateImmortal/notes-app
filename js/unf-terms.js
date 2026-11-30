// Term names ("Fall 2026") as sortable keys. Pure (no storage) so the GPA math and its tests can use it under node.
const START = { spring: '01-07', summer: '05-10', fall: '08-17', autumn: '08-17', winter: '12-15' };

/** "Fall 2026" -> "2026-08-17"; '' when the name has no season and year. */
export function termStartOf(name) {
  const m = /(spring|summer|fall|autumn|winter)\D*(\d{4})/i.exec(name || '');
  return m ? `${m[2]}-${START[m[1].toLowerCase()]}` : '';
}

/** A key that sorts terms oldest to newest; unparsable names sort first. */
export const termKey = (name) => termStartOf(name) || '0000-00-00';
