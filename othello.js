/**
 * othello.js - 棋樂無窮｜KaiGames Park：黑白棋模組 (Othello / Reversi 8x8)
 * 支援：單人對戰 4 級 AI (Kevin/Anna/Mom/Dad，220ms 硬時限) + 雙人面對面對戰 + 悔棋 + 合法落點提示
 */
const OthelloApp = (() => {
  const SIZE = 8;
  const EMPTY = 0, BLACK = 1, WHITE = 2; // 黑先手
  const DIRS = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
  const WEIGHTS = [
    120,-20, 20,  5,  5, 20,-20,120,
    -20,-40, -5, -5, -5, -5,-40,-20,
     20, -5, 15,  3,  3, 15, -5, 20,
      5, -5,  3,  3,  3,  3, -5,  5,
      5, -5,  3,  3,  3,  3, -5,  5,
     20, -5, 15,  3,  3, 15, -5, 20,
    -20,-40, -5, -5, -5, -5,-40,-20,
    120,-20, 20,  5,  5, 20,-20,120
  ];
  const PROFILES = {
    eric: { name: 'Boy(Kevin)', level: 1 },
    ana: { name: 'Girl(Anna)', level: 2 },
    michelle: { name: 'Mother(Mom)', level: 3 },
    davis: { name: 'Father(Dad)', level: 4 }
  };

  let board = new Int8Array(SIZE * SIZE);
  let turn = BLACK;
  let playType = 'single';
  let opponentKey = 'eric';
  let history = [];
  let isOver = false;
  let aiThinking = false;
  let lastMove = -1;
  let sessionId = 0;
  let aiTimer = null;
  let callbacks = { onExit: null, onSfx: null };

  const idx = (r, c) => r * SIZE + c;
  const inB = (r, c) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;
  const other = (p) => (p === BLACK ? WHITE : BLACK);

  function getFlips(b, r, c, player) {
    if (b[idx(r, c)] !== EMPTY) return [];
    const opp = other(player);
    const flips = [];
    for (const [dr, dc] of DIRS) {
      const line = [];
      let nr = r + dr, nc = c + dc;
      while (inB(nr, nc) && b[idx(nr, nc)] === opp) {
        line.push(idx(nr, nc));
        nr += dr; nc += dc;
      }
      if (line.length > 0 && inB(nr, nc) && b[idx(nr, nc)] === player) {
        for (const f of line) flips.push(f);
      }
    }
    return flips;
  }

  function legalMoves(b, player) {
    const out = [];
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const flips = getFlips(b, r, c, player);
        if (flips.length > 0) out.push({ r, c, flips });
      }
    }
    return out;
  }

  function applyOnBoard(b, r, c, player, flips) {
    const nb = b.slice();
    nb[idx(r, c)] = player;
    for (const f of flips) nb[f] = player;
    return nb;
  }

  function countDiscs(b) {
    let black = 0, white = 0;
    for (let i = 0; i < 64; i++) {
      if (b[i] === BLACK) black++;
      else if (b[i] === WHITE) white++;
    }
    return { black, white };
  }

  function evaluate(b, player) {
    const opp = other(player);
    let score = 0;
    for (let i = 0; i < 64; i++) {
      if (b[i] === player) score += WEIGHTS[i];
      else if (b[i] === opp) score -= WEIGHTS[i];
    }
    const myMob = legalMoves(b, player).length;
    const oppMob = legalMoves(b, opp).length;
    score += (myMob - oppMob) * 8;
    return score;
  }

  function chooseAiMove(b, player, level) {
    const moves = legalMoves(b, player);
    if (moves.length === 0) return null;
    if (moves.length === 1) return moves[0];

    if (level === 1) {
      return moves[(Math.random() * moves.length) | 0];
    }
    if (level === 2) {
      moves.sort((a, z) => (WEIGHTS[idx(z.r, z.c)] + z.flips.length * 4) - (WEIGHTS[idx(a.r, a.c)] + a.flips.length * 4));
      return Math.random() < 0.75 ? moves[0] : moves[Math.min(1, moves.length - 1)];
    }

    const nowFn = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const deadline = nowFn() + (level === 4 ? 220 : 120);
    const maxDepth = level === 4 ? 5 : 3;

    function negamax(state, depth, alpha, beta, side, passed) {
      if (nowFn() >= deadline) throw 'TIMEOUT';
      if (depth === 0) return evaluate(state, side);
      const ms = legalMoves(state, side);
      if (ms.length === 0) {
        if (passed) {
          const cnt = countDiscs(state);
          const diff = side === BLACK ? (cnt.black - cnt.white) : (cnt.white - cnt.black);
          return diff * 1000;
        }
        return -negamax(state, depth - 1, -beta, -alpha, other(side), true);
      }
      ms.sort((a, z) => WEIGHTS[idx(z.r, z.c)] - WEIGHTS[idx(a.r, a.c)]);
      let best = -Infinity;
      for (const m of ms) {
        const next = applyOnBoard(state, m.r, m.c, side, m.flips);
        const sc = -negamax(next, depth - 1, -beta, -alpha, other(side), false);
        if (sc > best) best = sc;
        if (sc > alpha) alpha = sc;
        if (alpha >= beta) break;
      }
      return best;
    }

    let bestMove = moves[0];
    for (let d = 1; d <= maxDepth; d++) {
      let iterBest = null, iterScore = -Infinity;
      try {
        for (const m of moves) {
          const next = applyOnBoard(b, m.r, m.c, player, m.flips);
          const sc = -negamax(next, d - 1, -Infinity, Infinity, other(player), false);
          if (sc > iterScore) { iterScore = sc; iterBest = m; }
        }
        if (iterBest) bestMove = iterBest;
      } catch (e) {
        if (e !== 'TIMEOUT') throw e;
        break;
      }
      if (nowFn() >= deadline) break;
    }
    return bestMove;
  }

  function start(opts = {}) {
    sessionId++;
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    playType = opts.playType || 'single';
    opponentKey = opts.opponentKey || 'eric';
    if (opts.onExit) callbacks.onExit = opts.onExit;
    if (opts.onSfx) callbacks.onSfx = opts.onSfx;

    board = new Int8Array(SIZE * SIZE);
    board[idx(3, 3)] = WHITE;
    board[idx(3, 4)] = BLACK;
    board[idx(4, 3)] = BLACK;
    board[idx(4, 4)] = WHITE;
    turn = BLACK;
    history = [];
    isOver = false;
    aiThinking = false;
    lastMove = -1;
    setStatus(playType === 'single' ? '⚫ 你執黑先手！點擊閃亮提示格翻轉白棋！' : '⚫ 黑方先手！雙人輪流點擊提示格！');
    render();
  }

  function sfx(name) { if (callbacks.onSfx) callbacks.onSfx(name); }
  function setStatus(txt) {
    const el = document.getElementById('ot-status-tip');
    if (el) el.textContent = txt;
  }

  function handleClick(r, c) {
    if (isOver || aiThinking) return;
    if (playType === 'single' && turn !== BLACK) return;
    const flips = getFlips(board, r, c, turn);
    if (flips.length === 0) return;
    makeMove(r, c, flips);
  }

  function finishGame() {
    isOver = true;
    const { black, white } = countDiscs(board);
    sfx('win');
    if (black > white) setStatus(`🎉 ⚫ 黑方獲勝！（黑 ${black} ： 白 ${white}）`);
    else if (white > black) setStatus(`🎉 ⚪ 白方獲勝！（白 ${white} ： 黑 ${black}）`);
    else setStatus(`🤝 平手！（黑 ${black} ： 白 ${white}）`);
    render();
  }

  function makeMove(r, c, flips) {
    history.push({ board: board.slice(), turn, lastMove });
    board[idx(r, c)] = turn;
    for (const f of flips) board[f] = turn;
    lastMove = idx(r, c);
    sfx('flip');

    const next = other(turn);
    let passMsg = '';
    if (legalMoves(board, next).length > 0) {
      turn = next;
    } else if (legalMoves(board, turn).length > 0) {
      passMsg = `${next === BLACK ? '⚫ 黑方' : '⚪ 白方'} 無步可走，自動跳過繼續由 ${turn === BLACK ? '⚫ 黑方' : '⚪ 白方'} 行動！`;
    } else {
      finishGame();
      return;
    }

    render();
    if (playType === 'single' && turn === WHITE) {
      aiThinking = true;
      const sid = sessionId;
      const prof = PROFILES[opponentKey] || PROFILES.eric;
      setStatus(passMsg ? `${passMsg} 🤔 ${prof.name} 正在思考中...` : `🤔 ${prof.name} 正在思考中...`);
      aiTimer = setTimeout(() => {
        aiTimer = null;
        if (sid !== sessionId || isOver) return;
        const m = chooseAiMove(board.slice(), WHITE, prof.level);
        aiThinking = false;
        if (m) makeMove(m.r, m.c, m.flips);
        else finishGame();
      }, 320);
    } else {
      setStatus(passMsg || (turn === BLACK ? '⚫ 輪到黑方落子。' : '⚪ 輪到白方落子。'));
    }
  }

  function undo() {
    if (aiThinking || history.length === 0) return;
    isOver = false;
    let h = history.pop();
    while (playType === 'single' && h && h.turn === WHITE && history.length > 0) {
      h = history.pop();
    }
    if (h) {
      board = h.board;
      turn = h.turn;
      lastMove = h.lastMove;
    }
    setStatus('↩️ 已悔棋。');
    render();
  }

  function restart() {
    start({ playType, opponentKey });
  }

  function exit() {
    sessionId++;
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    aiThinking = false;
    if (callbacks.onExit) callbacks.onExit();
  }

  function render() {
    const grid = document.getElementById('ot-board');
    if (!grid) return;
    const { black, white } = countDiscs(board);
    const scoreEl = document.getElementById('ot-score-label');
    if (scoreEl) scoreEl.textContent = `⚫ ${black}  ：  ⚪ ${white}`;
    const undoBtn = document.getElementById('ot-btn-undo');
    if (undoBtn) undoBtn.disabled = history.length === 0 || aiThinking;

    const legals = isOver ? [] : legalMoves(board, turn);
    const legalSet = new Set(legals.map(m => idx(m.r, m.c)));

    let html = '';
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const i = idx(r, c);
        const v = board[i];
        const isLegal = legalSet.has(i) && !(playType === 'single' && turn === WHITE);
        const isLast = i === lastMove;
        html += `<div class="ot-cell ${isLegal ? 'legal' : ''} ${isLast ? 'last' : ''}" onclick="OthelloApp.handleClick(${r},${c})">`;
        if (v === BLACK) html += '<div class="ot-disc black"></div>';
        else if (v === WHITE) html += '<div class="ot-disc white"></div>';
        else if (isLegal) html += '<div class="ot-hint"></div>';
        html += '</div>';
      }
    }
    grid.innerHTML = html;
  }

  return { start, handleClick, undo, restart, exit, chooseAiMove, legalMoves };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = OthelloApp;
}
