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
const sameName = (a, b) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
const minutes = s => { const [h, m] = String(s).split(':'); return (parseInt(h) || 0) * 60 + (parseInt(m) || 0); };
class Alerts {
  constructor(json) {
    const o = this.o = parse(json || '{}', {}) || {};
    this.per = o.per || {}; this.words = (o.words || []).filter(w => String(w).trim());
    this.chess = o.chess ?? true; this.nodes = o.nodes ?? false; this.lost = o.lost ?? true; this.sound = o.sound ?? true; this.quiet = o.quiet ?? false;
    // Blocked people and hidden words (host.js, "Safety").
    this.blocked = o.blocked || []; this.mask = null; if (o.mask) try { this.mask = new RegExp(o.mask, 'giu'); } catch { /* shown as it is */ }
    this.from = minutes(o.from || '23:00'); this.to = minutes(o.to || '07:00');
  }
  mode(id) { return this.per[id] || this.o[kind(id)] || (kind(id) === 'pub' ? 'mention' : 'all'); }
  mentioned(text, me) { const s = text.toLowerCase(); return (!!me && s.includes(`@[${me.toLowerCase()}]`)) || this.words.some(w => s.includes(String(w).toLowerCase())); }
  /** "mention", "message" or null (no notification) for a received message in this conversation. */
  forMessage(id, text, me) { const m = this.mode(id); return m === 'off' ? null : this.mentioned(text, me) ? 'mention' : m === 'all' ? 'message' : null; }
  /** Sent by a blocked person: by ID, by the author's name in a room, in channels by name as well. */
  hidden(m) { return this.blocked.some(b => (b.room ? m.source === b.room && sameName(m.name, b.name) : (b.ids || []).includes(m.source) || (isChannel(conversation(m)) && sameName(m.name, b.name)))); }
  hiddenId(id) { return this.blocked.some(b => !b.room && (b.ids || []).includes(id)); }
  /** Offensive words as asterisks. */
  clean(text) { return this.mask && text ? String(text).replace(this.mask, (all, before) => (before || '') + '*'.repeat([...all].length - [...(before || '')].length)) : text; }
  /** Quiet hours by the computer's clock: notifications come without sound. */
  quietAt(d = new Date()) {
    if (!this.quiet) return false;
    const n = d.getHours() * 60 + d.getMinutes();
    return this.from <= this.to ? n >= this.from && n < this.to : n >= this.from || n < this.to;
  }
}
module.exports = { Alerts, conversation, isChannel };
