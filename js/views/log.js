// The Log on the laptop (#/life/log, board DL1): the same reader as the phone, plus IMPORT.
import { setCard } from '../shell.js';
import { mount } from '../log/reader.js';
import { lifeLinks } from '../life/links.js';

export async function render(root) {
  const head = (title) => { setCard({ star: 'life', title: title === 'THE LOG' ? 'The log' : title, meta: 'Life // private · the design notes', actions: lifeLinks('log') }); return ''; };
  return mount(root, { phone: false, head });
}
