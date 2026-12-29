/**
 * gomoku.js - 棋樂無窮｜KaiGames Park：五子棋模組 (15x15)
 * 支援：單人對戰 4 級 AI (Kevin/Anna/Mom/Dad，220ms 上限) + 雙人面對面對戰 + 悔棋 + 獲勝連線高亮
 */
const GomokuApp = (() => {
  const SIZE = 15;
  const EMPTY = 0, BLACK = 1, WHITE = 2; // 黑先手
  const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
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
  let winLine = [];
  let sessionId = 0;
  let aiTimer = null;
  let callbacks = { onExit: null, onSfx: null };

  const idx = (r, c) => r * SIZE + c;
  const inB = (r, c) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;
  const other = (p) => (p === BLACK ? WHITE : BLACK);

  function checkWinAt(b, r, c, player) {
    for (const [dr, dc] of DIRS) {
      const line = [[r, c]];
      for (const s of [1, -1]) {
        let nr = r + dr * s, nc = c + dc * s;
        while (inB(nr, nc) && b[idx(nr, nc)] === player) {
          line.push([nr, nc]);
          nr += dr * s; nc += dc * s;
        }
      }
      if (line.length >= 5) return line;
    }
    return null;
  }

  function scorePoint(b, r, c, player) {
    let total = 0;
    for (const [dr, dc] of DIRS) {
      let count = 1, openEnds = 0;
      for (const s of [1, -1]) {
        let nr = r + dr * s, nc = c + dc * s;
        while (inB(nr, nc) && b[idx(nr, nc)] === player) {
          count++;
          nr += dr * s; nc += dc * s;
        }
        if (inB(nr, nc) && b[idx(nr, nc)] === EMPTY) openEnds++;
      }
      if (count >= 5) total += 1000000;
      else if (count === 4 && openEnds === 2) total += 120000;
      else if (count === 4 && openEnds === 1) total += 15000;
      else if (count === 3 && openEnds === 2) total += 12000;
      else if (count === 3 && openEnds === 1) total += 1200;
      else if (count === 2 && openEnds === 2) total += 800;
      else if (count === 2 && openEnds === 1) total += 100;
      else if (count === 1 && openEnds === 2) total += 20;
    }
    // 中心距離微加分
    const center = (SIZE - 1) / 2;
    total += Math.max(0, 14 - Math.abs(r - center) - Math.abs(c - center));
    return total;
  }

  function getCandidates(b, radius = 2) {
    const seen = new Uint8Array(SIZE * SIZE);
    let any = false;
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (b[idx(r, c)] === EMPTY) continue;
        any = true;
        for (let dr = -radius; dr <= radius; dr++) {
          for (let dc = -radius; dc <= radius; dc++) {
            const nr = r + dr, nc = c + dc;
            if (inB(nr, nc) && b[idx(nr, nc)] === EMPTY) seen[idx(nr, nc)] = 1;
          }
        }
      }
    }
    if (!any) return [[7, 7]];
    const out = [];
    for (let i = 0; i < SIZE * SIZE; i++) {
      if (seen[i]) out.push([(i / SIZE) | 0, i % SIZE]);
    }
    return out;
  }

  function evalMoveHeuristic(b, r, c, player, defWeight = 0.92) {
    const opp = other(player);
    b[idx(r, c)] = player;
    const atk = scorePoint(b, r, c, player);
    b[idx(r, c)] = opp;
    const def = scorePoint(b, r, c, opp);
    b[idx(r, c)] = EMPTY;
    return atk + def * defWeight;
  }

  function chooseAiMove(b, player, level) {
    const cands = getCandidates(b, 2);
    if (cands.length === 1) return cands[0];

    // 必勝 / 必擋檢查（Level 2+）
    const opp = other(player);
    if (level >= 2) {
      for (const [r, c] of cands) {
        b[idx(r, c)] = player;
        const w = checkWinAt(b, r, c, player);
        b[idx(r, c)] = EMPTY;
        if (w) return [r, c];
      }
      for (const [r, c] of cands) {
        b[idx(r, c)] = opp;
        const w = checkWinAt(b, r, c, opp);
        b[idx(r, c)] = EMPTY;
        if (w) return [r, c];
      }
    }

    const scored = cands.map(([r, c]) => ({
      r, c,
      score: evalMoveHeuristic(b, r, c, player, level >= 3 ? 0.96 : 0.85)
    }));
    scored.sort((a, z) => z.score - a.score);

    if (level === 1) {
      const pool = scored.slice(0, Math.min(8, scored.length));
      const pick = pool[(Math.random() * pool.length) | 0];
      return [pick.r, pick.c];
    }
    if (level === 2) {
      const pool = scored.slice(0, Math.min(3, scored.length));
      const pick = pool[Math.random() < 0.7 ? 0 : (Math.random() * pool.length) | 0];
      return [pick.r, pick.c];
    }
    if (level === 3) {
      // Mom: 2-ply top-8 前瞻
      const top = scored.slice(0, Math.min(8, scored.length));
      let best = top[0], bestVal = -Infinity;
      for (const m of top) {
        b[idx(m.r, m.c)] = player;
        let oppMax = 0;
        for (const [or, oc] of getCandidates(b, 1).slice(0, 12)) {
          const s = evalMoveHeuristic(b, or, oc, opp, 0.9);
          if (s > oppMax) oppMax = s;
        }
        b[idx(m.r, m.c)] = EMPTY;
        const val = m.score - oppMax * 0.55 + Math.random() * 40;
        if (val > bestVal) { bestVal = val; best = m; }
      }
      return [best.r, best.c];
    }

    // Dad (Level 4): 220ms 硬時間上限多層搜尋
    const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const deadline = t0 + 220;
    const nowFn = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const top = scored.slice(0, Math.min(12, scored.length));
    let best = top[0], bestVal = -Infinity;

    for (const m of top) {
      if (nowFn() >= deadline) break;
      b[idx(m.r, m.c)] = player;
      const oppCands = getCandidates(b, 2).map(([or, oc]) => ({
        r: or, c: oc, s: evalMoveHeuristic(b, or, oc, opp, 0.98)
      })).sort((a, z) => z.s - a.s).slice(0, 6);

      let worstForUs = Infinity;
      for (const om of oppCands) {
        if (nowFn() >= deadline) break;
        b[idx(om.r, om.c)] = opp;
        if (checkWinAt(b, om.r, om.c, opp)) {
          worstForUs = -900000;
        } else {
          // 我方再反擊一步
          let replyMax = -Infinity;
          const myReplies = getCandidates(b, 2).map(([rr, rc]) => ({
            r: rr, c: rc, s: evalMoveHeuristic(b, rr, rc, player, 0.95)
          })).sort((a, z) => z.s - a.s).slice(0, 4);
          for (const rm of myReplies) {
            b[idx(rm.r, rm.c)] = player;
            const winNow = checkWinAt(b, rm.r, rm.c, player) ? 800000 : 0;
            const v = winNow + rm.s - om.s * 0.85;
            b[idx(rm.r, rm.c)] = EMPTY;
            if (v > replyMax) replyMax = v;
          }
          if (replyMax === -Infinity) replyMax = -om.s;
          if (replyMax < worstForUs) worstForUs = replyMax;
        }
        b[idx(om.r, om.c)] = EMPTY;
      }
      b[idx(m.r, m.c)] = EMPTY;
      const finalVal = (worstForUs === Infinity ? m.score : m.score * 0.4 + worstForUs * 0.6);
      if (finalVal > bestVal) { bestVal = finalVal; best = m; }
    }
    return [best.r, best.c];
  }

  function start(opts = {}) {
    sessionId++;
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    playType = opts.playType || 'single';
    opponentKey = opts.opponentKey || 'eric';
    if (opts.onExit) callbacks.onExit = opts.onExit;
    if (opts.onSfx) callbacks.onSfx = opts.onSfx;

    board = new Int8Array(SIZE * SIZE);
    turn = BLACK;
    history = [];
    isOver = false;
    aiThinking = false;
    winLine = [];
    setStatus(playType === 'single' ? '⚫ 你執黑先手！請點擊棋盤交叉點落子！' : '⚫ 黑方先手！雙人輪流點擊交叉點落子！');
    render();
  }

  function sfx(name) { if (callbacks.onSfx) callbacks.onSfx(name); }
  function setStatus(txt) {
    const el = document.getElementById('gm-status-tip');
    if (el) el.textContent = txt;
  }

  function handleClick(r, c) {
    if (isOver || aiThinking) return;
    if (playType === 'single' && turn !== BLACK) return;
    if (!inB(r, c) || board[idx(r, c)] !== EMPTY) return;
    placeStone(r, c);
  }

  function placeStone(r, c) {
    const player = turn;
    board[idx(r, c)] = player;
    history.push({ r, c, player });
    sfx('move');

    const line = checkWinAt(board, r, c, player);
    if (line) {
      winLine = line;
      isOver = true;
      sfx('win');
      const who = player === BLACK ? '⚫ 黑方' : '⚪ 白方';
      setStatus(`🎉 ${who} 五子連線獲勝！`);
      render();
      return;
    }
    if (history.length >= SIZE * SIZE) {
      isOver = true;
      setStatus('🤝 棋盤已滿，雙方平手和局！');
      render();
      return;
    }

    turn = other(player);
    render();

    if (playType === 'single' && turn === WHITE) {
      aiThinking = true;
      const sid = sessionId;
      const prof = PROFILES[opponentKey] || PROFILES.eric;
      setStatus(`🤔 ${prof.name} 正在思考中...`);
      aiTimer = setTimeout(() => {
        aiTimer = null;
        if (sid !== sessionId || isOver) return;
        const [ar, ac] = chooseAiMove(board.slice(), WHITE, prof.level);
        aiThinking = false;
        placeStone(ar, ac);
      }, 280);
    } else {
      setStatus(turn === BLACK ? '⚫ 輪到黑方落子。' : '⚪ 輪到白方落子。');
    }
  }

  function undo() {
    if (aiThinking || history.length === 0) return;
    isOver = false;
    winLine = [];
    const popOne = () => {
      const h = history.pop();
      board[idx(h.r, h.c)] = EMPTY;
      turn = h.player;
    };
    popOne();
    if (playType === 'single' && turn === WHITE && history.length > 0) popOne();
    setStatus('↩️ 已悔棋，請重新落子。');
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
    const wrap = document.getElementById('gm-board-wrap');
    if (!wrap) return;
    const turnEl = document.getElementById('gm-turn-label');
    if (turnEl) {
      const pName = (PROFILES[opponentKey] || PROFILES.eric).name;
      turnEl.textContent = playType === 'single'
        ? `⚫ 玩家 vs ⚪ ${pName}｜第 ${history.length + 1} 手`
        : `⚫ 黑方 vs ⚪ 白方｜第 ${history.length + 1} 手`;
    }
    const undoBtn = document.getElementById('gm-btn-undo');
    if (undoBtn) undoBtn.disabled = history.length === 0 || aiThinking;

    const pad = 26, step = 36;
    const dim = pad * 2 + step * (SIZE - 1);
    const last = history[history.length - 1];
    const winSet = new Set(winLine.map(([r, c]) => idx(r, c)));

    let svg = `<svg viewBox="0 0 ${dim} ${dim}" class="gm-svg" role="img" aria-label="五子棋 15x15 棋盤">`;
    svg += `<rect x="0" y="0" width="${dim}" height="${dim}" rx="12" fill="#e6be8a" stroke="#6d4c41" stroke-width="4"/>`;
    for (let i = 0; i < SIZE; i++) {
      const p = pad + i * step;
      svg += `<line x1="${pad}" y1="${p}" x2="${dim - pad}" y2="${p}" stroke="#5d4037" stroke-width="1.2"/>`;
      svg += `<line x1="${p}" y1="${pad}" x2="${p}" y2="${dim - pad}" stroke="#5d4037" stroke-width="1.2"/>`;
    }
    // 星位
    for (const [sr, sc] of [[3,3],[3,11],[7,7],[11,3],[11,11]]) {
      svg += `<circle cx="${pad + sc * step}" cy="${pad + sr * step}" r="3.6" fill="#4e342e"/>`;
    }
    // 落子與熱區
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const cx = pad + c * step, cy = pad + r * step;
        const v = board[idx(r, c)];
        if (v !== EMPTY) {
          const isWin = winSet.has(idx(r, c));
          const isLast = last && last.r === r && last.c === c;
          const fill = v === BLACK ? '#1f1f1f' : '#fdfdfd';
          const stroke = isWin ? '#ff5252' : (v === BLACK ? '#000' : '#8d6e63');
          svg += `<circle cx="${cx}" cy="${cy}" r="${step * 0.43}" fill="${fill}" stroke="${stroke}" stroke-width="${isWin ? 3.5 : 1.5}"/>`;
          if (isLast && !isWin) {
            svg += `<circle cx="${cx}" cy="${cy}" r="4.5" fill="${v === BLACK ? '#ffd54f' : '#e53935'}"/>`;
          }
        } else {
          svg += `<circle cx="${cx}" cy="${cy}" r="${step * 0.45}" fill="transparent" style="cursor:pointer;" onclick="GomokuApp.handleClick(${r},${c})"/>`;
        }
      }
    }
    svg += '</svg>';
    wrap.innerHTML = svg;
  }

  return { start, handleClick, undo, restart, exit, chooseAiMove, checkWinAt };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = GomokuApp;
}
