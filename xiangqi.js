/**
 * 🏛️ 中國象棋・楚河漢界（9×10 交叉點全盤明棋）獨立模組
 * - 完整標準規則：帥將九宮、王見王禁止、仕士斜行、相象田字塞象眼不過河、
 *   俥車直行、傌馬日字蹩馬腳、炮砲隔子吃、兵卒過河可橫走、禁止送將／必須應將
 * - 勝負：將死（絕殺）、困斃、連續 60 回合（120 步）無吃子判和
 * - 單人 4 級 AI（Kevin / Anna / Mom / Dad）與雙人面對面
 * 依賴：GameApp（game.js）提供畫面切換、音效與語音；核心規則引擎可於 Node 獨立載入測試。
 */
const XiangqiGame = (() => {
  const ROWS = 10;
  const COLS = 9;
  const NAMES = {
    r: { K: '帥', A: '仕', B: '相', R: '俥', N: '傌', C: '炮', P: '兵' },
    b: { K: '將', A: '士', B: '象', R: '車', N: '馬', C: '砲', P: '卒' }
  };
  const VALUES = { K: 0, A: 200, B: 200, R: 900, N: 400, C: 450, P: 100 };
  const MATE = 100000;
  const DRAW_PLIES = 120; // 連續 60 回合（雙方各 60 步）無吃子判和
  const DAD_TIME_MS = 220;
  const STATS_KEY = 'xiangqi_stats_v1';

  const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  // [dr, dc, 馬腳 dr, 馬腳 dc]
  const KNIGHT = [[-2, -1, -1, 0], [-2, 1, -1, 0], [2, -1, 1, 0], [2, 1, 1, 0],
    [-1, -2, 0, -1], [1, -2, 0, -1], [-1, 2, 0, 1], [1, 2, 0, 1]];

  const PROFILES = {
    eric: { name: 'Boy(Kevin)', avatar: '👦', level: 1, tip: '💡 Kevin 偶爾會吃子，大多隨意走，試著用車馬炮圍攻他的將！' },
    ana: { name: 'Girl(Anna)', avatar: '👧', level: 2, tip: '💡 Anna 會吃子也會躲避危險，記得保護自己的大子！' },
    michelle: { name: 'Mother(Mom)', avatar: '👩', level: 3, tip: '💡 Mom 會往後想兩步並重視棋子位置，試試雙重威脅！' },
    davis: { name: 'Father(Dad)', avatar: '👨', level: 4, tip: '💡 Dad 會深算 3～4 步並延伸吃子交換，穩紮穩打別送子！' }
  };

  // ───────────────────── 規則引擎（純函式，可於 Node 測試） ─────────────────────
  const idx = (r, c) => r * 9 + c;
  const inBoard = (r, c) => r >= 0 && r < ROWS && c >= 0 && c < COLS;
  const inPalace = (color, r, c) => c >= 3 && c <= 5 && (color === 'r' ? (r >= 7 && r <= 9) : (r >= 0 && r <= 2));
  const ownSide = (color, r) => (color === 'r' ? r >= 5 : r <= 4);
  const other = (color) => (color === 'r' ? 'b' : 'r');

  function initialBoard() {
    const b = new Array(90).fill(null);
    const back = ['R', 'N', 'B', 'A', 'K', 'A', 'B', 'N', 'R'];
    for (let c = 0; c < 9; c++) {
      b[idx(0, c)] = 'b' + back[c];
      b[idx(9, c)] = 'r' + back[c];
    }
    b[idx(2, 1)] = 'bC'; b[idx(2, 7)] = 'bC';
    b[idx(7, 1)] = 'rC'; b[idx(7, 7)] = 'rC';
    for (const c of [0, 2, 4, 6, 8]) {
      b[idx(3, c)] = 'bP';
      b[idx(6, c)] = 'rP';
    }
    return b;
  }

  function pushMove(b, from, r, c, color, moves, capOnly) {
    const to = r * 9 + c;
    const t = b[to];
    if (t) {
      if (t[0] !== color) moves.push({ from, to, cap: t });
    } else if (!capOnly) {
      moves.push({ from, to, cap: null });
    }
  }

  function genPieceMoves(b, s, moves, capOnly) {
    const p = b[s];
    const color = p[0];
    const type = p[1];
    const r = (s / 9) | 0;
    const c = s % 9;
    switch (type) {
      case 'K':
        for (const [dr, dc] of ORTH) {
          if (inPalace(color, r + dr, c + dc)) pushMove(b, s, r + dr, c + dc, color, moves, capOnly);
        }
        break;
      case 'A':
        for (const [dr, dc] of DIAG) {
          if (inPalace(color, r + dr, c + dc)) pushMove(b, s, r + dr, c + dc, color, moves, capOnly);
        }
        break;
      case 'B':
        for (const [dr, dc] of DIAG) {
          const nr = r + 2 * dr, nc = c + 2 * dc;
          if (inBoard(nr, nc) && ownSide(color, nr) && !b[idx(r + dr, c + dc)]) {
            pushMove(b, s, nr, nc, color, moves, capOnly);
          }
        }
        break;
      case 'N':
        for (const [dr, dc, lr, lc] of KNIGHT) {
          const nr = r + dr, nc = c + dc;
          if (inBoard(nr, nc) && !b[idx(r + lr, c + lc)]) pushMove(b, s, nr, nc, color, moves, capOnly);
        }
        break;
      case 'R':
        for (const [dr, dc] of ORTH) {
          let nr = r + dr, nc = c + dc;
          while (inBoard(nr, nc)) {
            const t = b[nr * 9 + nc];
            if (!t) {
              if (!capOnly) moves.push({ from: s, to: nr * 9 + nc, cap: null });
            } else {
              if (t[0] !== color) moves.push({ from: s, to: nr * 9 + nc, cap: t });
              break;
            }
            nr += dr; nc += dc;
          }
        }
        break;
      case 'C':
        for (const [dr, dc] of ORTH) {
          let nr = r + dr, nc = c + dc;
          let screen = false;
          while (inBoard(nr, nc)) {
            const t = b[nr * 9 + nc];
            if (!screen) {
              if (!t) {
                if (!capOnly) moves.push({ from: s, to: nr * 9 + nc, cap: null });
              } else {
                screen = true;
              }
            } else if (t) {
              if (t[0] !== color) moves.push({ from: s, to: nr * 9 + nc, cap: t });
              break;
            }
            nr += dr; nc += dc;
          }
        }
        break;
      case 'P': {
        const fwd = color === 'r' ? -1 : 1;
        if (inBoard(r + fwd, c)) pushMove(b, s, r + fwd, c, color, moves, capOnly);
        const crossed = color === 'r' ? r <= 4 : r >= 5;
        if (crossed) {
          if (inBoard(r, c - 1)) pushMove(b, s, r, c - 1, color, moves, capOnly);
          if (inBoard(r, c + 1)) pushMove(b, s, r, c + 1, color, moves, capOnly);
        }
        break;
      }
      default:
        break;
    }
  }

  function genPseudo(b, color, capOnly) {
    const moves = [];
    for (let s = 0; s < 90; s++) {
      const p = b[s];
      if (p && p[0] === color) genPieceMoves(b, s, moves, capOnly);
    }
    return moves;
  }

  function findKing(b, color) {
    const k = color + 'K';
    for (let s = 0; s < 90; s++) if (b[s] === k) return s;
    return -1;
  }

  // 是否被將軍（含「王見王」飛將）
  function inCheck(b, color, kingSq) {
    const ks = kingSq === undefined ? findKing(b, color) : kingSq;
    if (ks < 0) return true;
    const kr = (ks / 9) | 0, kc = ks % 9;
    const en = other(color);

    for (const [dr, dc] of ORTH) {
      let r = kr + dr, c = kc + dc, seen = 0;
      while (inBoard(r, c)) {
        const t = b[r * 9 + c];
        if (t) {
          if (seen === 0) {
            if (t[0] === en && (t[1] === 'R' || (t[1] === 'K' && dc === 0))) return true;
            seen = 1;
          } else {
            if (t[0] === en && t[1] === 'C') return true;
            break;
          }
        }
        r += dr; c += dc;
      }
    }

    for (const [dr, dc, lr, lc] of KNIGHT) {
      const nr = kr - dr, nc = kc - dc; // 敵馬所在位置（以 (dr,dc) 跳到將帥）
      if (!inBoard(nr, nc) || b[nr * 9 + nc] !== en + 'N') continue;
      if (!b[idx(nr + lr, nc + lc)]) return true;
    }

    const pr = en === 'r' ? kr + 1 : kr - 1; // 敵兵在將帥「前方」
    if (inBoard(pr, kc) && b[pr * 9 + kc] === en + 'P') return true;
    const enemyCrossed = en === 'r' ? kr <= 4 : kr >= 5;
    if (enemyCrossed) {
      if (inBoard(kr, kc - 1) && b[kr * 9 + kc - 1] === en + 'P') return true;
      if (inBoard(kr, kc + 1) && b[kr * 9 + kc + 1] === en + 'P') return true;
    }
    return false;
  }

  function makeMove(b, m) { b[m.to] = b[m.from]; b[m.from] = null; }
  function unmakeMove(b, m) { b[m.from] = b[m.to]; b[m.to] = m.cap; }

  function legalMoves(b, color) {
    const out = [];
    const ks = findKing(b, color);
    for (const m of genPseudo(b, color, false)) {
      makeMove(b, m);
      if (!inCheck(b, color, m.from === ks ? m.to : ks)) out.push(m);
      unmakeMove(b, m);
    }
    return out;
  }

  function isAttacked(b, sq, byColor) {
    return genPseudo(b, byColor, true).some(m => m.to === sq);
  }

  // ───────────────────── 評估：子力 + 位置價值表 (PST) ─────────────────────
  function pstValue(type, color, r, c) {
    const rr = color === 'r' ? r : 9 - r; // 9 = 己方底線
    const adv = 9 - rr; // 前進程度 0～9
    const cd = Math.abs(c - 4);
    switch (type) {
      case 'P':
        if (adv >= 5) return (adv === 9 ? 30 : 60 + (adv - 5) * 12) + (4 - cd) * 6;
        return (adv >= 4 && c === 4) ? 10 : 0;
      case 'N': return (4 - cd) * 8 + Math.min(adv, 7) * 6 - ((c === 0 || c === 8) ? 20 : 0);
      case 'R': return adv * 4 + (cd <= 1 ? 10 : 0) + (adv >= 6 ? 15 : 0);
      case 'C': return (c === 4 ? 20 : 0) + ((adv >= 2 && adv <= 4) ? 8 : 0);
      case 'K': return (c === 4 ? 10 : 0) - adv * 10;
      case 'A':
      case 'B': return c === 4 ? 8 : 0;
      default: return 0;
    }
  }

  const PST = { r: {}, b: {} };
  for (const color of ['r', 'b']) {
    for (const type of ['K', 'A', 'B', 'R', 'N', 'C', 'P']) {
      const arr = new Array(90);
      for (let s = 0; s < 90; s++) arr[s] = VALUES[type] + pstValue(type, color, (s / 9) | 0, s % 9);
      PST[color][type] = arr;
    }
  }

  // 以 color 方視角的分數
  function evaluate(b, color) {
    let score = 0;
    for (let s = 0; s < 90; s++) {
      const p = b[s];
      if (!p) continue;
      const v = PST[p[0]][p[1]][s];
      score += (p[0] === color) ? v : -v;
    }
    return score;
  }

  function orderMoves(moves, b) {
    for (const m of moves) {
      m.ord = m.cap ? (VALUES[m.cap[1]] * 10 + (m.cap[1] === 'K' ? 100000 : 0) - VALUES[b[m.from][1]]) : 0;
    }
    moves.sort((x, y) => y.ord - x.ord);
    return moves;
  }

  // ───────────────────── 搜尋：Alpha-Beta + 靜態吃子延伸 ─────────────────────
  const TIMEOUT = { timeout: true };
  let nodes = 0;
  let deadline = Infinity;

  function tick() {
    nodes++;
    if ((nodes & 511) === 0 && now() > deadline) throw TIMEOUT;
  }

  function now() {
    return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  }

  function quiesce(b, alpha, beta, color, qd) {
    tick();
    const checked = inCheck(b, color);
    if (!checked) {
      const stand = evaluate(b, color);
      if (stand >= beta) return stand;
      if (stand > alpha) alpha = stand;
      if (qd >= 6) return stand;
    } else if (qd >= 6) {
      return evaluate(b, color);
    }
    const candidates = orderMoves(genPseudo(b, color, !checked), b);
    const ks = findKing(b, color);
    let legal = 0;
    for (const m of candidates) {
      makeMove(b, m);
      if (inCheck(b, color, m.from === ks ? m.to : ks)) { unmakeMove(b, m); continue; }
      legal++;
      const score = -quiesce(b, -beta, -alpha, other(color), qd + 1);
      unmakeMove(b, m);
      if (score >= beta) return score;
      if (score > alpha) alpha = score;
    }
    if (checked && legal === 0) return -MATE + qd;
    return alpha;
  }

  function negamax(b, depth, alpha, beta, color, ply, useQ) {
    tick();
    if (depth <= 0) return useQ ? quiesce(b, alpha, beta, color, 0) : evaluate(b, color);
    const moves = orderMoves(genPseudo(b, color, false), b);
    const ks = findKing(b, color);
    let best = -Infinity;
    let legal = 0;
    for (const m of moves) {
      makeMove(b, m);
      if (inCheck(b, color, m.from === ks ? m.to : ks)) { unmakeMove(b, m); continue; }
      legal++;
      const score = -negamax(b, depth - 1, -beta, -alpha, other(color), ply + 1, useQ);
      unmakeMove(b, m);
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }
    if (legal === 0) return -MATE + ply; // 將死或困斃皆負
    return best;
  }

  function searchRoot(b, color, depth, useQ, rootMoves, jitter) {
    let bestMove = null;
    let bestScore = -Infinity;
    let alpha = -Infinity;
    for (const m of rootMoves) {
      makeMove(b, m);
      // 有隨機擾動時改用全窗口，確保每步分數為精確值（擾動不可加在 alpha-beta 界值上）
      let score = -negamax(b, depth - 1, -Infinity, jitter ? Infinity : -alpha, other(color), 1, useQ);
      unmakeMove(b, m);
      if (jitter) score += Math.random() * jitter;
      m.score = score;
      if (score > bestScore) { bestScore = score; bestMove = m; }
      if (score > alpha) alpha = score;
    }
    return { move: bestMove, score: bestScore };
  }

  function chooseAiMove(b, color, level) {
    const moves = legalMoves(b, color);
    if (moves.length === 0) return null;
    if (moves.length === 1) return moves[0];

    if (level <= 1) {
      // Kevin：偶爾吃子＋隨機合法步
      const caps = moves.filter(m => m.cap);
      if (caps.length && Math.random() < 0.4) return caps[(Math.random() * caps.length) | 0];
      return moves[(Math.random() * moves.length) | 0];
    }

    const opp = other(color);
    if (level === 2) {
      // Anna：1-ply 吃子評估＋基本避險（扣除被對手反吃的最大損失）
      let best = null, bestScore = -Infinity;
      for (const m of moves) {
        makeMove(b, m);
        let score = evaluate(b, color);
        if (legalMoves(b, opp).length === 0) score += MATE;
        let maxThreat = 0;
        for (const t of genPseudo(b, opp, true)) {
          if (t.cap[1] !== 'K') maxThreat = Math.max(maxThreat, VALUES[t.cap[1]]);
        }
        score -= maxThreat * 0.7;
        if (inCheck(b, opp)) score += 30;
        unmakeMove(b, m);
        score += Math.random() * 25;
        if (score > bestScore) { bestScore = score; best = m; }
      }
      return best;
    }

    nodes = 0;
    if (level === 3) {
      // Mom：2-ply Alpha-Beta + PST（葉節點附加輕量吃子延伸，避免看不到對方回吃）
      deadline = now() + 1500; // 安全上限
      try {
        return searchRoot(b, color, 2, true, orderMoves(moves, b), 12).move || moves[0];
      } catch (e) {
        if (e !== TIMEOUT) throw e;
        return orderMoves(moves, b)[0];
      }
    }

    // Dad：Iterative Deepening Alpha-Beta（最高 6 ply）+ Quiescence + PST + 220ms 硬時限
    deadline = now() + DAD_TIME_MS;
    let rootMoves = orderMoves(moves, b);
    let bestMove = rootMoves[0];
    for (let depth = 1; depth <= 6; depth++) {
      try {
        const res = searchRoot(b, color, depth, true, rootMoves, 0);
        if (res.move) bestMove = res.move;
        rootMoves = rootMoves.slice().sort((x, y) => y.score - x.score);
        if (res.score >= MATE - 100) break; // 已找到絕殺
      } catch (e) {
        if (e !== TIMEOUT) throw e;
        // 逾時：搜尋中斷時盤面可能未復原，需由呼叫端以副本搜尋
        break;
      }
      if (now() > deadline) break;
    }
    return bestMove;
  }

  // ───────────────────── 遊戲狀態 ─────────────────────
  let board = initialBoard();
  let turn = 'r';
  let playType = 'single';
  let opponentKey = 'eric';
  let history = []; // { m, noCap, lastMove }
  let noCapture = 0;
  let lastMove = null;
  let selected = -1;
  let targets = [];
  let isOver = false;
  let aiThinking = false;
  let sessionId = 0;
  let listenerBound = false;

  const $ = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
  const app = () => (typeof GameApp !== 'undefined' ? GameApp : null);
  const sfx = (type) => { const a = app(); if (a && a.playSfx) a.playSfx(type); };
  const pieceName = (p) => NAMES[p[0]][p[1]];
  const sideLabel = (color) => (color === 'r' ? '🔴 紅方' : '⚫ 黑方');

  function start(opts) {
    playType = (opts && opts.playType) === 'dual' ? 'dual' : 'single';
    opponentKey = (opts && PROFILES[opts.opponentKey]) ? opts.opponentKey : 'eric';
    restart();
  }

  function restart() {
    sessionId++;
    board = initialBoard();
    turn = 'r';
    history = [];
    noCapture = 0;
    lastMove = null;
    selected = -1;
    targets = [];
    isOver = false;
    aiThinking = false;
    closeGameOver();
    bindBoardListener();
    const a = app();
    if (a && a.showScreen) a.showScreen('screen-xiangqi');
    const tip = playType === 'single' ? `｜${PROFILES[opponentKey].tip}` : '｜紅方先走，雙方輪流在同一台裝置對弈';
    setStatus(`🏛️ 楚河漢界開戰！紅方先手${tip}`);
    render();
  }

  function stop() {
    sessionId++;
    aiThinking = false;
    closeGameOver();
  }

  function bindBoardListener() {
    if (listenerBound) return;
    const container = $('xq-board');
    if (!container) return;
    container.addEventListener('click', (e) => {
      const svg = container.querySelector('svg');
      if (!svg || !svg.getScreenCTM) return;
      const pt = svg.createSVGPoint();
      pt.x = e.clientX; pt.y = e.clientY;
      const p = pt.matrixTransform(svg.getScreenCTM().inverse());
      const c = Math.round((p.x - PAD) / CELL);
      const r = Math.round((p.y - PAD) / CELL);
      if (!inBoard(r, c)) return;
      const dx = p.x - (PAD + c * CELL), dy = p.y - (PAD + r * CELL);
      if (dx * dx + dy * dy > (CELL * 0.55) * (CELL * 0.55)) return;
      handleClick(r * 9 + c);
    });
    listenerBound = true;
  }

  function isHumanTurn() {
    return playType === 'dual' || turn === 'r';
  }

  function handleClick(sq) {
    if (isOver || aiThinking || !isHumanTurn()) return;
    const p = board[sq];

    if (selected >= 0) {
      const m = targets.find(t => t.to === sq);
      if (m) { applyMove(m); return; }
    }

    if (p && p[0] === turn) {
      if (selected === sq) {
        selected = -1; targets = [];
      } else {
        selected = sq;
        targets = legalMoves(board, turn).filter(m => m.from === sq);
        sfx('flip');
        if (targets.length === 0) {
          setStatus(`⚠️ 【${pieceName(p)}】目前沒有合法走法（可能被擋住，或移動會造成送將／王見王）。`);
        } else {
          setStatus(`👉 已選擇【${pieceName(p)}】，綠點為可走位置，綠圈為可吃的棋子。`);
        }
      }
      render();
      return;
    }

    if (selected >= 0) {
      const pseudo = [];
      genPieceMoves(board, selected, pseudo, false);
      if (pseudo.some(m => m.to === sq)) {
        setStatus('🚫 這一步會讓自己的帥／將被將軍或形成「王見王」，不合法！');
      }
      selected = -1; targets = [];
      render();
    }
  }

  function positionKey(b, sideToMove) {
    let s = sideToMove + ':';
    for (let i = 0; i < 90; i++) s += b[i] || '.';
    return s;
  }

  function applyMove(m) {
    const mover = board[m.from][0];
    const prevKey = positionKey(board, mover);
    history.push({ m, noCap: noCapture, lastMove, posKey: prevKey, checkedByMover: false });
    makeMove(board, m);
    noCapture = m.cap ? 0 : noCapture + 1;
    lastMove = { from: m.from, to: m.to };
    selected = -1; targets = [];
    turn = other(mover);
    sfx(m.cap ? 'capture' : 'move');

    const moverName = pieceName(board[m.to]);
    const moveText = m.cap ? `【${moverName}】吃掉了【${pieceName(m.cap)}】！` : `【${moverName}】走了一步。`;

    const replies = legalMoves(board, turn);
    const checked = inCheck(board, turn);
    history[history.length - 1].checkedByMover = checked;
    render();

    if (replies.length === 0) {
      const reason = checked
        ? `${sideLabel(mover)}將死對手（絕殺）！`
        : `${sideLabel(turn)}已無合法步可走（困斃）！`;
      setStatus(`${moveText} ${reason}`);
      endGame(mover, reason);
      return;
    }

    // 第 3 次重複局面判定（連續將軍判長將方負，否則判重複和棋）
    const curKey = positionKey(board, turn);
    let repCount = 1;
    let firstRepIdx = -1;
    for (let i = 0; i < history.length; i++) {
      if (history[i].posKey === curKey) {
        repCount++;
        if (firstRepIdx === -1) firstRepIdx = i;
      }
    }
    if (repCount >= 3) {
      let rAllCheck = true, bAllCheck = true;
      let rCount = 0, bCount = 0;
      for (let i = firstRepIdx; i < history.length; i++) {
        const entry = history[i];
        const mSide = entry.m.piece ? entry.m.piece[0] : (entry.posKey ? entry.posKey[0] : (i % 2 === 0 ? 'r' : 'b'));
        if (mSide === 'r') {
          rCount++;
          if (!entry.checkedByMover) rAllCheck = false;
        } else {
          bCount++;
          if (!entry.checkedByMover) bAllCheck = false;
        }
      }
      const rPerp = rCount > 0 && rAllCheck;
      const bPerp = bCount > 0 && bAllCheck;
      if (rPerp && !bPerp) {
        const msg = '⚠️ 🔴 紅方連續將軍造成 3 次重複局面，判長將負！';
        setStatus(msg);
        endGame('b', msg);
        return;
      }
      if (bPerp && !rPerp) {
        const msg = '⚠️ ⚫ 黑方連續將軍造成 3 次重複局面，判長將負！';
        setStatus(msg);
        endGame('r', msg);
        return;
      }
      const msg = '🤝 同一局面重複出現 3 次，依規則判定和棋！';
      setStatus(msg);
      endGame('draw', msg);
      return;
    }

    if (noCapture >= DRAW_PLIES) {
      setStatus('🤝 雙方連續 60 回合沒有吃子，依規則判定和棋。');
      endGame('draw', '雙方連續 60 回合沒有吃子，依規則判定和棋。');
      return;
    }
    if (checked) {
      sfx('combo');
      setStatus(`${moveText} ⚠️ 將軍！${sideLabel(turn)}必須應將！`);
    } else {
      setStatus(`${moveText} 輪到${sideLabel(turn)}。`);
    }

    if (playType === 'single' && turn === 'b') scheduleAi();
  }

  function scheduleAi() {
    aiThinking = true;
    const sid = sessionId;
    const prof = PROFILES[opponentKey];
    setStatus(`🤔 ${prof.name} 正在思考中...`);
    render();
    setTimeout(() => {
      if (sid !== sessionId || isOver) return;
      const m = chooseAiMove(board.slice(), 'b', prof.level);
      aiThinking = false;
      if (sid !== sessionId) return;
      if (!m) return;
      // 以實際盤面重新比對合法步，避免搜尋副本與實盤不一致
      const real = legalMoves(board, 'b').find(x => x.from === m.from && x.to === m.to);
      if (real) applyMove(real);
    }, 420);
  }

  function undo() {
    if (aiThinking || history.length === 0) return;
    const popOne = () => {
      const h = history.pop();
      unmakeMove(board, h.m);
      noCapture = h.noCap;
      lastMove = h.lastMove;
      turn = board[h.m.from][0];
    };
    popOne();
    if (playType === 'single' && turn === 'b' && history.length > 0) popOne();
    sessionId++;
    isOver = false;
    selected = -1; targets = [];
    closeGameOver();
    sfx('move');
    setStatus(`↩️ 已悔棋${playType === 'single' ? '（退回 2 步）' : '（退回 1 步）'}，輪到${sideLabel(turn)}。`);
    render();
  }

  // ───────────────────── 結算 ─────────────────────
  function loadStats() {
    try {
      const raw = JSON.parse(localStorage.getItem(STATS_KEY) || '{}');
      return (raw && typeof raw === 'object' && raw.opponents) ? raw : { opponents: {} };
    } catch (e) { return { opponents: {} }; }
  }

  function endGame(winner, reason) {
    isOver = true;
    aiThinking = false;
    const icon = $('xq-gameover-icon');
    const title = $('xq-gameover-title');
    const desc = $('xq-gameover-desc');
    const stat = $('xq-gameover-stat');
    const a = app();

    if (playType === 'dual') {
      if (winner === 'draw') {
        if (icon) icon.textContent = '🤝';
        if (title) title.textContent = '雙方握手言和！';
      } else {
        if (icon) icon.textContent = '🏆';
        if (title) title.textContent = `🎉 ${winner === 'r' ? 'Player 1（🔴 紅方）' : 'Player 2（⚫ 黑方）'} 獲勝！`;
      }
      sfx(winner === 'draw' ? 'move' : 'win');
      if (desc) desc.textContent = `${reason} 精彩的楚河漢界對決！`;
      if (stat) stat.textContent = '👥 雙人對戰不列入電腦戰績與排行榜';
    } else {
      const isWin = winner === 'r';
      const isDraw = winner === 'draw';
      const stats = loadStats();
      const op = stats.opponents[opponentKey] || { games: 0, wins: 0, losses: 0, draws: 0 };
      op.games++;
      if (isWin) op.wins++; else if (isDraw) op.draws++; else op.losses++;
      stats.opponents[opponentKey] = op;
      try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch (e) {}
      const rate = Math.round((op.wins / op.games) * 100);
      if (stat) stat.textContent = `🏛️ 象棋對【${PROFILES[opponentKey].name}】戰績：${op.games} 戰 ${op.wins} 勝 ${op.losses} 敗 ${op.draws} 和（勝率 ${rate}%）`;

      if (isDraw) {
        if (icon) icon.textContent = '🤝';
        if (title) title.textContent = '雙方握手言和！';
        if (desc) desc.textContent = `${reason} 精彩的攻防大戰！`;
        sfx('move');
      } else if (isWin) {
        if (icon) icon.textContent = '🎉';
        if (title) title.textContent = '🎉 你贏了！太棒了！ 🎉';
        if (desc) desc.textContent = `${reason} 你的戰術真是太精彩了！`;
        sfx('win');
        if (a && a.playResultVoice) a.playResultVoice(true);
      } else {
        if (icon) icon.textContent = '💪';
        if (title) title.textContent = '沒關係，再接再厲！';
        if (desc) desc.textContent = `${reason} 可以按「悔棋」回到前面重新思考喔！`;
        sfx('lose');
        if (a && a.playResultVoice) a.playResultVoice(false);
      }
    }
    const modal = $('modal-xq-gameover');
    const sid = sessionId;
    if (modal) setTimeout(() => { if (sid === sessionId && isOver) modal.classList.add('active'); }, 600);
  }

  function closeGameOver() {
    const modal = $('modal-xq-gameover');
    if (modal) modal.classList.remove('active');
  }

  // ───────────────────── SVG 繪製 ─────────────────────
  const CELL = 60;
  const PAD = 40;
  const W = PAD * 2 + CELL * 8;
  const H = PAD * 2 + CELL * 9;
  const X = (c) => PAD + c * CELL;
  const Y = (r) => PAD + r * CELL;

  function staticBoardSvg() {
    const g = [];
    const line = (x1, y1, x2, y2, w = 2) => g.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#5c3a21" stroke-width="${w}"/>`);
    g.push(`<rect x="4" y="4" width="${W - 8}" height="${H - 8}" rx="14" fill="#e8c48a" stroke="#6d4c2f" stroke-width="5"/>`);
    g.push(`<rect x="${PAD - 7}" y="${PAD - 7}" width="${CELL * 8 + 14}" height="${CELL * 9 + 14}" fill="none" stroke="#5c3a21" stroke-width="3.5"/>`);
    for (let r = 0; r < ROWS; r++) line(X(0), Y(r), X(8), Y(r));
    line(X(0), Y(0), X(0), Y(9)); line(X(8), Y(0), X(8), Y(9));
    for (let c = 1; c < 8; c++) { line(X(c), Y(0), X(c), Y(4)); line(X(c), Y(5), X(c), Y(9)); }
    line(X(3), Y(0), X(5), Y(2)); line(X(5), Y(0), X(3), Y(2));
    line(X(3), Y(7), X(5), Y(9)); line(X(5), Y(7), X(3), Y(9));
    const mark = (r, c) => {
      const x = X(c), y = Y(r), o = 5, l = 11;
      for (const sx of [-1, 1]) {
        if ((sx === -1 && c === 0) || (sx === 1 && c === 8)) continue;
        for (const sy of [-1, 1]) {
          g.push(`<polyline points="${x + sx * (o + l)},${y + sy * o} ${x + sx * o},${y + sy * o} ${x + sx * o},${y + sy * (o + l)}" fill="none" stroke="#5c3a21" stroke-width="1.8"/>`);
        }
      }
    };
    [[2, 1], [2, 7], [7, 1], [7, 7]].forEach(([r, c]) => mark(r, c));
    [0, 2, 4, 6, 8].forEach(c => { mark(3, c); mark(6, c); });
    const ry = Y(4) + CELL / 2 + 11;
    g.push(`<text x="${X(2)}" y="${ry}" text-anchor="middle" class="xq-river">楚　河</text>`);
    g.push(`<text x="${X(6)}" y="${ry}" text-anchor="middle" class="xq-river">漢　界</text>`);
    return g.join('');
  }
  let STATIC_SVG = null;

  function render() {
    const container = $('xq-board');
    if (!container) return;
    if (!STATIC_SVG) STATIC_SVG = staticBoardSvg();
    const parts = [`<svg class="xq-svg" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="中國象棋棋盤">`, STATIC_SVG];

    if (lastMove) {
      for (const s of [lastMove.from, lastMove.to]) {
        const x = X(s % 9), y = Y((s / 9) | 0);
        parts.push(`<rect x="${x - 29}" y="${y - 29}" width="58" height="58" rx="8" class="${s === lastMove.to ? 'xq-last-to' : 'xq-last-from'}"/>`);
      }
    }

    const checkedKing = inCheck(board, turn) ? findKing(board, turn) : -1;
    const flip = playType === 'dual';
    for (let s = 0; s < 90; s++) {
      const p = board[s];
      if (!p) continue;
      const x = X(s % 9), y = Y((s / 9) | 0);
      const cls = ['xq-piece', p[0] === 'r' ? 'red' : 'black'];
      if (s === selected) cls.push('selected');
      if (s === checkedKing) cls.push('in-check');
      const rot = (flip && p[0] === 'b') ? ` transform="rotate(180 ${x} ${y})"` : '';
      parts.push(`<g class="${cls.join(' ')}"><circle cx="${x}" cy="${y}" r="27" class="xq-disc"/><circle cx="${x}" cy="${y}" r="22.5" class="xq-ring"/><text x="${x}" y="${y + 1}" text-anchor="middle" dominant-baseline="central" class="xq-char"${rot}>${pieceName(p)}</text></g>`);
    }

    for (const m of targets) {
      const x = X(m.to % 9), y = Y((m.to / 9) | 0);
      if (m.cap) parts.push(`<circle cx="${x}" cy="${y}" r="30" class="xq-target-cap"/>`);
      else parts.push(`<circle cx="${x}" cy="${y}" r="9" class="xq-target"/>`);
    }
    parts.push('</svg>');
    container.innerHTML = parts.join('');

    renderHeader(checkedKing >= 0);
  }

  function renderHeader(isCheck) {
    const prof = PROFILES[opponentKey];
    const set = (id, txt) => { const el = $(id); if (el) el.textContent = txt; };
    if (playType === 'single') {
      set('xq-badge-p1', '🧑'); set('xq-name-p1', 'Player(You)');
      set('xq-badge-p2', prof.avatar); set('xq-name-p2', prof.name);
    } else {
      set('xq-badge-p1', '🔴'); set('xq-name-p1', 'Player 1');
      set('xq-badge-p2', '⚫'); set('xq-name-p2', 'Player 2');
    }
    const t1 = $('xq-turn-p1'), t2 = $('xq-turn-p2');
    if (t1) { t1.className = `turn-pill ${turn === 'r' && !isOver ? 'active-turn' : 'wait-turn'}`; t1.textContent = `🔴 Red ${turn === 'r' ? '(Active)' : '(Waiting)'}`; }
    if (t2) { t2.className = `turn-pill ${turn === 'b' && !isOver ? 'active-turn' : 'wait-turn'}`; t2.textContent = `⚫ Black ${turn === 'b' ? '(Active)' : '(Waiting)'}`; }

    const banner = $('xq-check-banner');
    if (banner) {
      banner.classList.toggle('visible', isCheck && !isOver);
      banner.textContent = `⚠️ 將軍！${sideLabel(turn)}必須應將！`;
    }

    const capRed = [], capBlack = [];
    for (const h of history) if (h.m.cap) (h.m.cap[0] === 'r' ? capRed : capBlack).push(pieceName(h.m.cap));
    const dr = $('xq-dead-red'), db = $('xq-dead-black');
    if (dr) dr.innerHTML = capRed.map(n => `<span class="dead-chip red">${n}</span>`).join('') || '<span class="xq-none">—</span>';
    if (db) db.innerHTML = capBlack.map(n => `<span class="dead-chip black">${n}</span>`).join('') || '<span class="xq-none">—</span>';
    set('xq-move-count', `第 ${Math.floor(history.length / 2) + 1} 回合｜無吃子 ${Math.floor(noCapture / 2)}/60`);
    const undoBtn = $('xq-btn-undo');
    if (undoBtn) undoBtn.disabled = history.length === 0 || aiThinking;
  }

  function setStatus(msg) {
    const el = $('xq-status');
    if (el) el.textContent = msg;
  }

  return {
    start,
    restart,
    stop,
    undo,
    // 測試接點（純規則引擎）
    _engine: { initialBoard, legalMoves, inCheck, genPseudo, makeMove, unmakeMove, evaluate, chooseAiMove, isAttacked, idx, DRAW_PLIES }
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = XiangqiGame;
