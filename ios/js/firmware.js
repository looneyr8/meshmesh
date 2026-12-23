'use strict';
// In place of windows/lib/firmware.js: an iPhone gives apps no serial port, so firmware is written from a computer.
const { t } = require('../../windows/lib/i18n');
class TcpFlashPort { kind = 'tcp'; constructor(host, port) { this.host = host; this.port = port; } }
module.exports = { TcpFlashPort, envFor: () => 'none', langFor: async () => null, update: async () => { throw new Error(t('Прошивка ставится с компьютера')); } };
