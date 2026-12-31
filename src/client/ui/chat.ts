import { h, key, text } from './dom.ts';

/** Typed messages. Everyone hears "everyone", however far off; crew talk stays aboard. */
export class ChatBox {
  root: HTMLElement; to: 'all' | 'crew' = 'all'; isOpen = false; onSay: (to: 'all' | 'crew', text: string) => void = () => {}; onClose: () => void = () => {};
  private lines = h('div.lines', { 'aria-live': 'polite', role: 'log' }); private box = h<HTMLInputElement>('input', { type: 'text', maxlength: 200, 'aria-label': 'Message', placeholder: 'Say something' }); private who = h('button.who', { type: 'button' }); private bar: HTMLElement; private fixed = false; private hint = h('div.hint', key('Enter'), 'to chat');
  constructor() {
    this.bar = h('form.say', { onsubmit: (e: Event) => { e.preventDefault(); this.submit(); } }, this.who, this.box); this.root = h('div.chat', { hidden: true }, this.lines, this.hint, this.bar); this.who.onclick = () => { this.flip(); this.box.focus(); };
    this.box.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); this.close(); } if (e.key === 'Tab') { e.preventDefault(); this.flip(); } }); this.root.addEventListener('focusout', (e) => { if (!this.fixed && !this.root.contains(e.relatedTarget as Node | null)) this.close(); }); this.draw();
  }
  private flip() { this.to = this.to === 'all' ? 'crew' : 'all'; this.draw(); }
  private draw() { text(this.who, this.to === 'all' ? 'Everyone' : 'Crew'); this.who.title = 'Tab switches between everyone and your crew'; this.who.classList.toggle('crew', this.to === 'crew'); this.root.classList.toggle('open', this.isOpen || this.fixed); this.bar.hidden = !(this.isOpen || this.fixed); this.hint.hidden = this.isOpen || this.fixed; this.root.classList.toggle('lobby', this.fixed); }
  /** in the lobby the box is always there; at sea it opens with Enter */
  place(fixed: boolean) { this.fixed = fixed; this.isOpen = false; this.draw(); }
  open() { this.isOpen = true; this.draw(); this.box.focus(); this.lines.scrollTop = 1e6; }
  close() { if (!this.isOpen) return; this.isOpen = false; this.box.value = ''; this.box.blur(); this.draw(); this.onClose(); }
  private submit() { const t = this.box.value.trim(); this.box.value = ''; if (t) this.onSay(this.to, t); if (!this.fixed) this.close(); }
  /** always as text, never as HTML: these words come from other people */
  add(m: { name: string; colour: string; to: 'all' | 'crew' | 'room'; text: string }) {
    const line = h('p' + (m.to === 'room' ? '.room' : m.to === 'crew' ? '.mates' : ''), m.to === 'room' ? null : h('b', { style: 'color:' + m.colour }, m.name + (m.to === 'crew' ? ' (crew)' : '')), m.text), low = this.lines.scrollHeight - this.lines.scrollTop - this.lines.clientHeight < 40;
    this.lines.append(line); while (this.lines.children.length > 60) this.lines.firstChild!.remove(); if (low || !this.isOpen) this.lines.scrollTop = 1e6; setTimeout(() => line.classList.add('old'), 11000);
  }
  clear() { this.lines.replaceChildren(); }
}
