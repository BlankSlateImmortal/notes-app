// THE LOG on the phone (#log, board DL1): read-only; the text comes from the laptop through the Life sync.
import { titleCard } from './app.js';
import { mount } from '../js/log/reader.js';

export function render(root) {
  return mount(root, { phone: true, head: (title, meta) => titleCard('log', title, meta) });
}
