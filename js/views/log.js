// The Log on the laptop (#/life/log, board DL1): the same reader as the phone, plus IMPORT.
import { setCard } from '../shell.js';
import { mount } from '../log/reader.js';

export async function render(root) {
  const head = (title) => { setCard({ star: 'life', title: title === 'THE LOG' ? 'The log' : title, meta: 'Life // private · the design notes', actions: '<a class="dash" href="#/life">◂ LIFE</a><a href="#/life/401">SKILL HOURS</a><a href="#/life/stats">SKILLS + STATS</a><a href="#/life/log" aria-current="page">THE LOG</a>' }); return ''; };
  return mount(root, { phone: false, head });
}
