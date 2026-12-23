'use strict';
// Notification settings of the page and its rules (android Alerts.kt).
const { parse } = require('./util');
/** Public is "ALL", channels "FF" and 14 hex digits (node IDs never start with FF), as on the page. */
const isChannel = id => id === 'ALL' || /^FF[0-9A-F]{14}$/.test(id);
const kind = id => (id === 'ALL' ? 'pub' : isChannel(id) ? 'chan' : 'dm');
/** The conversation of a received message: its channel, else its sender. */
function conversation(m) {
  const d = m.destination ?? '';
  return d === 'FFFFFFFFFFFFFFFF' || d === 'ALL' ? 'ALL' : isChannel(d) ? d : m.source ?? '';
}
const minutes = s => { const [h, m] = String(s).split(':'); return (parseInt(h) || 0) * 60 + (parseInt(m) || 0); };
class Alerts {
  constructor(json) {
    const o = this.o = parse(json || '{}', {}) || {};
    this.per = o.per || {}; this.words = (o.words || []).filter(w => String(w).trim());
    this.chess = o.chess ?? true; this.nodes = o.nodes ?? false; this.lost = o.lost ?? true; this.sound = o.sound ?? true; this.quiet = o.quiet ?? false;
    this.from = minutes(o.from || '23:00'); this.to = minutes(o.to || '07:00');
  }
  mode(id) { return this.per[id] || this.o[kind(id)] || (kind(id) === 'pub' ? 'mention' : 'all'); }
  mentioned(text, me) { const s = text.toLowerCase(); return (!!me && s.includes(`@[${me.toLowerCase()}]`)) || this.words.some(w => s.includes(String(w).toLowerCase())); }
  /** "mention", "message" or null (no notification) for a received message in this conversation. */
  forMessage(id, text, me) { const m = this.mode(id); return m === 'off' ? null : this.mentioned(text, me) ? 'mention' : m === 'all' ? 'message' : null; }
  /** Quiet hours by the computer's clock: notifications come without sound. */
  quietAt(d = new Date()) {
    if (!this.quiet) return false;
    const n = d.getHours() * 60 + d.getMinutes();
    return this.from <= this.to ? n >= this.from && n < this.to : n >= this.from || n < this.to;
  }
}
module.exports = { Alerts, conversation, isChannel };
