'use strict';
// Lines of the board's command protocol (android link/Lines.kt).

/** Splits a byte stream into UTF-8 lines; a multi-byte character may arrive split across chunks. */
class LineAssembler {
  #parts = []; #size = 0;
  constructor(maxLine = 4 * 1024 * 1024) { this.maxLine = maxLine; }
  feed(bytes) {
    const lines = []; let from = 0;
    for (let at = bytes.indexOf(10); at >= 0; at = bytes.indexOf(10, from)) {
      this.#keep(bytes.subarray(from, at)); from = at + 1;
      lines.push(Buffer.concat(this.#parts).toString('utf8').replace(/\r+$/, ''));
      this.#parts = []; this.#size = 0;
    }
    this.#keep(bytes.subarray(from));
    return lines;
  }
  #keep(part) {
    const room = this.maxLine - this.#size; if (!part.length || room <= 0) return;
    const p = Buffer.from(part.subarray(0, room)); this.#parts.push(p); this.#size += p.length;
  }
}

const JSON_COMMANDS = new Set(['status', 'config', 'key', 'messages', 'nodes', 'ui', 'navigation', 'connections', 'clock',
  'bleprobe', 'wifiprobe', 'map info', 'map areas', 'radar', 'radar web', 'internet', 'internet info',
  'chess', 'chess web', 'chess rating', 'channels', 'pet', 'dice', 'quick', 'people', 'wardrive', 'tour', 'server', 'pins', 'pins check', 'pins radio']);
/** Commands that answer only JSON: a cut JSON line is a garbled answer, not a log line. */
const expectsJson = c => JSON_COMMANDS.has(c) || c.startsWith('chess show ') || c.startsWith('wardrive log ');
const isError = line => line.startsWith('ERR') || line.startsWith('Commands:');
const arduinoLog = /^\[\s*\d+]\[[VDIWEN]]/; // "[  1234][E][WiFiGeneric.cpp:1062] …"
function looksLikeJson(line) {
  const t = line.trimEnd();
  return (t.startsWith('{') && t.endsWith('}')) || (t.startsWith('[') && t.endsWith(']') && !arduinoLog.test(t));
}
/** True when the line answers the command: the firmware answers each command with exactly one line. */
const answers = (command, line) => isError(line) || looksLikeJson(line) || (!expectsJson(command) && line.startsWith('OK'));
/** True for any line that is some command's answer (used to drop late answers). */
const anyAnswer = line => line.startsWith('OK') || isError(line) || looksLikeJson(line);
module.exports = { LineAssembler, expectsJson, answers, anyAnswer };
