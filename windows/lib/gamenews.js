'use strict';
// Game news for notifications: the board's game lists compared with the previous ones (android ChessNews.kt, DuelNews.kt).
const { t, pieces } = require('./i18n');
const n = v => Number(v) || 0;
const lastByThem = g => n(g.plies) > 0 && (n(g.plies) % 2 === 1 ? 'white' : 'black') !== (g.color ?? '');
function between(before, after, note) {
  const old = new Map(before.map(g => [g.id, g]));
  return after.map(g => note(old.get(g.id), g)).filter(Boolean);
}

/** K Q R B N in the notation of the app's language (Russian Кр Ф Л С К), as on the page. */
function san(s) { const p = pieces(); return [...String(s ?? '')].map((c, i, a) => { const k = 'KQRBN'.indexOf(c); return k >= 0 && (i === 0 || a[i - 1] === '=') ? p[k] : c; }).join(''); }
function chessState(g) {
  if (g.state === 'inviting') return t('Вызов отправлен, ждём ответа');
  if (g.state === 'invited') return t('Вызывает вас: вы играете ') + (g.color === 'white' ? t('белыми') : t('чёрными'));
  if (g.state === 'playing') return g.draw_offer === 'theirs' ? t('Предлагает ничью') : g.my_turn ? (g.check ? t('Ваш ход: шах!') : t('Ваш ход')) : t('Ход соперника');
  if (g.reason === 'declined') return t('Вызов отклонён');
  if (g.reason === 'cancelled') return t('Партия отменена');
  const won = !!g.result && g.result === g.color, lost = !!g.result && g.result !== 'draw' && !won;
  const why = { mate: t(': мат'), resigned: won ? t(': соперник сдался') : t(': вы сдались'), stalemate: t(': пат'), repetition: t(': троекратное повторение'),
    fifty: t(': 50 ходов без взятий'), material: t(': мало фигур для мата'), too_long: t(': предел ходов'), agreed: t(' по соглашению') }[g.reason] || '';
  return (won ? t('Победа') : lost ? t('Поражение') : t('Ничья')) + why;
}
const chessNews = (before, after) => between(before, after, (o, g) => {
  const text = !o ? (g.state === 'invited' ? chessState(g) : null)
    : n(g.plies) > n(o.plies) && lastByThem(g) ? san(g.last_san) + ' — ' + chessState(g).toLowerCase()
    : o.state !== 'over' && g.state === 'over' ? chessState(g)
    : o.state === 'inviting' && g.state === 'playing' ? t('Вызов принят') + (g.my_turn ? t(' — ваш ход') : '')
    : o.draw_offer !== 'theirs' && g.draw_offer === 'theirs' && g.state === 'playing' ? t('Предлагает ничью') : null;
  return text && { game: g.id, title: g.name?.trim() ? g.name : t('Соперник'), text };
});

function duelState(g) {
  if (g.reason === 'declined') return t('Вызов отклонён');
  if (g.reason === 'cancelled') return t('Партия отменена');
  const won = g.result === 'won', sea = g.kind === 'sea';
  const why = { rules: sea ? (won ? t(': флот соперника потоплен') : t(': ваш флот потоплен')) : won ? t(': у соперника нет ходов') : t(': у вас нет ходов'),
    resigned: won ? t(': соперник сдался') : t(': вы сдались'), agreed: t(' по соглашению'), quiet: t(': 15 ходов дамками без взятий') }[g.reason] || '';
  return (won ? t('Победа') : g.result === 'lost' ? t('Поражение') : t('Ничья')) + why;
}
const duelNews = (before, after) => between(before, after, (o, g) => {
  const who = g.name?.trim() ? g.name : t('Соперник'), sea = g.kind === 'sea'; let text = null;
  if (!o) { if (g.state === 'invited') text = sea ? t('{0} зовёт вас в морской бой', who) : t('{0} зовёт вас в шашки', who); }
  else if (sea && g.last_in && g.last_in !== o.last_in) {
    const c = g.last_in.toUpperCase();
    // A hit lets them shoot on: a notification once the turn comes back (or the game ends).
    if (g.my_turn || g.state === 'over') text = g.state === 'over' && g.result === 'lost' ? t('{0}: {1} — флот потоплен, вы проиграли', who, c)
      : n(g.ships_left) < n(o.ships_left) ? t('{0}: {1} — ваш корабль потоплен', who, c)
      : g.my_turn ? t('{0}: {1} — мимо, ваш выстрел', who, c) : t('{0}: {1} — попадание', who, c);
  } else if (!sea && n(g.plies) > n(o.plies) && lastByThem(g)) text = `${who}: ${g.last ?? ''}` + (g.state === 'over' ? ' — ' + duelState(g).toLowerCase() : t(' — ваш ход'));
  else if (o.state !== 'over' && g.state === 'over') text = `${who}: ` + duelState(g).toLowerCase();
  else if (o.state === 'inviting' && g.state === 'playing') text = t('{0} принял вызов', who) + (g.my_turn ? (sea ? t(' — ваш выстрел') : t(' — ваш ход')) : '');
  else if (!sea && o.draw_offer !== 'theirs' && g.draw_offer === 'theirs' && g.state === 'playing') text = t('{0} предлагает ничью', who);
  return text && { game: g.id, title: sea ? t('Морской бой') : t('Шашки'), text };
});
module.exports = { chessNews, duelNews, san };
