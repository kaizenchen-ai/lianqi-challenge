/**
 * ai-dad.js - Level 4 Father (Dad) 終極特級大師搜尋引擎
 * 架構：Time-Bounded Iterative Deepening + Alpha-Beta / Expectimax (*-Minimax) + Star1 + Quiescence Search + Zobrist TT
 * 嚴格遵守資訊隱藏公平性：絕不讀取未翻開棋子的真實身分，僅使用公開盤面與剩餘牌池機率分布。
 */
const DadEngine = (() => {
  const HIDDEN = 99;
  const EMPTY = 0;
  const BASE_VAL = [0, 12, 38, 22, 32, 48, 68, 100]; // 1:兵/卒, 2:炮, 3:馬, 4:車, 5:象, 6:士, 7:帥/將
  const V_MAX = 4000;
  const MATE_SCORE = 10000;
  const TT_MAX_SIZE = 65536;

  // ── 規則等價判斷（與 game.js canCapture 100% 一致） ──
  // code: +1..+7 紅方, -1..-7 黑方
  function canCaptureCode(attCode, defCode) {
    if (attCode === 0 || defCode === 0 || attCode === HIDDEN || defCode === HIDDEN) return false;
    if ((attCode > 0) === (defCode > 0)) return false;
    const attRank = Math.abs(attCode);
    const defRank = Math.abs(defCode);
    if (attRank === 2) return true; // 炮隔子可吃任何敵棋
    if (attRank === 1 && defRank === 7) return true; // 兵/卒吃帥/將
    if (attRank === 7 && defRank === 1) return false; // 帥/將不吃兵/卒
    if (attRank === 6 && defRank === 7) return false; // 士不吃將
    return attRank >= defRank; // 同階互吃 + 高吃低
  }

  // ── 拓樸快取（依 rows x cols 預建鄰格與四向射線） ──
  const topoCache = new Map();
  function getTopology(rows, cols) {
    const key = `${rows}x${cols}`;
    if (topoCache.has(key)) return topoCache.get(key);
    const size = rows * cols;
    const neighbors = new Array(size);
    const rays = new Array(size);
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const nb = [];
        const rDirs = [];
        for (let d = 0; d < 4; d++) {
          const [dr, dc] = dirs[d];
          const ray = [];
          let step = 1;
          while (true) {
            const nr = r + dr * step;
            const nc = c + dc * step;
            if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) break;
            const nIdx = nr * cols + nc;
            if (step === 1) nb.push(nIdx);
            ray.push(nIdx);
            step++;
          }
          rDirs.push(new Int16Array(ray));
        }
        neighbors[idx] = new Int16Array(nb);
        rays[idx] = rDirs;
      }
    }

    // 預建 Zobrist 亂數表（確定性 PRNG 保證每次可重現）
    let seed = 0x9E3779B9 ^ (rows * 131 + cols * 17);
    function nextRand32() {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return seed >>> 0;
    }
    // pieceCode 映射到 0..15: 0=empty, 1..7=red, 8..14=black, 15=hidden
    const zPiece = new Uint32Array(size * 16);
    for (let i = 0; i < zPiece.length; i++) zPiece[i] = nextRand32();
    const zTurn = nextRand32();
    const zRule = nextRand32();

    const topo = { rows, cols, size, neighbors, rays, zPiece, zTurn, zRule };
    topoCache.set(key, topo);
    return topo;
  }

  function codeToZIndex(code) {
    if (code === 0) return 0;
    if (code === HIDDEN) return 15;
    return code > 0 ? code : 7 - code; // -1..-7 -> 8..14
  }

  // pool 索引: 0..6 紅 1..7, 7..13 黑 1..7
  function codeToPoolIdx(code) {
    return code > 0 ? code - 1 : 6 - code;
  }

  function poolIdxToCode(pIdx) {
    return pIdx < 7 ? pIdx + 1 : -(pIdx - 6);
  }

  // ── 棋盤編碼（只讀公開資訊） ──
  function buildStateFromSnapshot(snapshot) {
    const { rows, cols, ruleMode, aiColor, playerColor, publicBoard, hiddenCounts } = snapshot;
    const topo = getTopology(rows, cols);
    const cells = new Int8Array(topo.size);
    let hash = ruleMode === 'lianqi' ? topo.zRule : 0;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const cell = publicBoard[r][c];
        let code = EMPTY;
        if (cell.hasPiece) {
          if (!cell.revealed) {
            code = HIDDEN;
          } else if (cell.color && cell.rank) {
            code = cell.color === 'red' ? cell.rank : -cell.rank;
          }
        }
        cells[idx] = code;
        hash ^= topo.zPiece[idx * 16 + codeToZIndex(code)];
      }
    }

    const pool = new Int16Array(14);
    let totalHidden = 0;
    for (let i = 0; i < 14; i++) {
      const cnt = hiddenCounts[i] || 0;
      pool[i] = cnt;
      totalHidden += cnt;
    }

    const aiSign = aiColor === 'red' ? 1 : -1;
    return {
      topo,
      cells,
      pool,
      totalHidden,
      hash,
      ruleMode,
      aiSign
    };
  }

  // ── 走法與回合（Macro-move）生成 ──
  function getAttackedMask(cells, topo, attackerSign) {
    // 快速計算某方攻擊威脅
    const { size, neighbors, rays } = topo;
    const threatened = new Uint8Array(size);
    for (let idx = 0; idx < size; idx++) {
      const code = cells[idx];
      if (code === EMPTY || code === HIDDEN) continue;
      if ((code > 0 ? 1 : -1) !== attackerSign) continue;
      const rank = Math.abs(code);
      if (rank !== 2) {
        const nb = neighbors[idx];
        for (let k = 0; k < nb.length; k++) {
          const tIdx = nb[k];
          const tCode = cells[tIdx];
          if (tCode !== EMPTY && tCode !== HIDDEN && canCaptureCode(code, tCode)) {
            threatened[tIdx] = 1;
          }
        }
      } else {
        const rDirs = rays[idx];
        for (let d = 0; d < 4; d++) {
          const ray = rDirs[d];
          let screens = 0;
          for (let s = 0; s < ray.length; s++) {
            const tIdx = ray[s];
            const tCode = cells[tIdx];
            if (tCode !== EMPTY) {
              screens++;
              if (screens === 2) {
                if (tCode !== HIDDEN && (tCode > 0 ? 1 : -1) !== attackerSign) {
                  threatened[tIdx] = 1;
                }
                break;
              }
            }
          }
        }
      }
    }
    return threatened;
  }

  // 生成單步連吃候選（僅用於連棋連吃鏈展開）
  function genComboCaptures(cells, topo, fromIdx, pieceCode, includeUnrevealed) {
    const out = [];
    const rank = Math.abs(pieceCode);
    const sideSign = pieceCode > 0 ? 1 : -1;

    if (rank !== 2) {
      const nb = topo.neighbors[fromIdx];
      for (let k = 0; k < nb.length; k++) {
        const toIdx = nb[k];
        const tCode = cells[toIdx];
        if (tCode === EMPTY) continue;
        if (tCode === HIDDEN) {
          if (includeUnrevealed) {
            out.push({ kind: 'blind_capture', from: fromIdx, to: toIdx, targetVal: 20 });
          }
        } else if ((tCode > 0 ? 1 : -1) !== sideSign && canCaptureCode(pieceCode, tCode)) {
          out.push({ kind: 'capture', from: fromIdx, to: toIdx, targetVal: BASE_VAL[Math.abs(tCode)] });
        }
      }
    } else {
      const rDirs = topo.rays[fromIdx];
      for (let d = 0; d < 4; d++) {
        const ray = rDirs[d];
        let screens = 0;
        for (let s = 0; s < ray.length; s++) {
          const toIdx = ray[s];
          const tCode = cells[toIdx];
          if (tCode !== EMPTY) {
            screens++;
            if (screens === 2) {
              if (tCode === HIDDEN) {
                if (includeUnrevealed) {
                  out.push({ kind: 'cannon_unrevealed', from: fromIdx, to: toIdx, targetVal: 24 });
                }
              } else if ((tCode > 0 ? 1 : -1) !== sideSign) {
                out.push({ kind: 'capture', from: fromIdx, to: toIdx, targetVal: BASE_VAL[Math.abs(tCode)] });
              }
              break;
            }
          }
        }
      }
    }
    out.sort((a, b) => b.targetVal - a.targetVal);
    return out;
  }

  // 展開連吃序列（Macro-move）：每一步明吃後可選擇「在此停手」或繼續連吃（限長 6 步、每步最多 Top-3 分支）
  function collectComboChains(cells, topo, startIdx, curIdx, pieceCode, stepsSoFar, chainsOut, depthLeft, maxChains) {
    if (chainsOut.length >= maxChains || depthLeft <= 0) return;
    const nexts = genComboCaptures(cells, topo, curIdx, pieceCode, false);
    const limit = Math.min(3, nexts.length);
    for (let i = 0; i < limit; i++) {
      if (chainsOut.length >= maxChains) break;
      const act = nexts[i];
      const savedTarget = cells[act.to];
      cells[act.to] = pieceCode;
      cells[curIdx] = EMPTY;

      const newSteps = stepsSoFar.concat([act]);
      chainsOut.push({
        type: 'combo_chain',
        steps: newSteps,
        from: startIdx,
        to: act.to,
        gainHint: newSteps.reduce((acc, s) => acc + s.targetVal, 0)
      });

      if (depthLeft > 1) {
        collectComboChains(cells, topo, startIdx, act.to, pieceCode, newSteps, chainsOut, depthLeft - 1, maxChains);
      }

      cells[curIdx] = pieceCode;
      cells[act.to] = savedTarget;
    }
  }

  // 生成一個完整回合（Macro-moves）
  function generateTurnMoves(state, sideSign, isRoot, maxFlips) {
    const { cells, topo, ruleMode } = state;
    const { size, neighbors, rays } = topo;
    const moves = [];
    const isLianqi = ruleMode === 'lianqi';

    // 1. 收集明棋的吃子/連吃鏈、走步、盲吃/炮暗
    for (let idx = 0; idx < size; idx++) {
      const code = cells[idx];
      if (code === EMPTY || code === HIDDEN) continue;
      if ((code > 0 ? 1 : -1) !== sideSign) continue;
      const rank = Math.abs(code);

      // 走步（四鄰空格）
      const nb = neighbors[idx];
      for (let k = 0; k < nb.length; k++) {
        const toIdx = nb[k];
        if (cells[toIdx] === EMPTY) {
          moves.push({ type: 'move', from: idx, to: toIdx, pieceCode: code, orderHint: 10 });
        }
      }

      // 明吃 / 連吃序列
      if (isLianqi) {
        const chains = [];
        collectComboChains(cells, topo, idx, idx, code, [], chains, isRoot ? 6 : 4, isRoot ? 12 : 6);
        for (let c = 0; c < chains.length; c++) {
          const ch = chains[c];
          ch.pieceCode = code;
          ch.orderHint = 1000 + ch.gainHint * 10 - BASE_VAL[rank];
          moves.push(ch);
        }
      } else {
        const caps = genComboCaptures(cells, topo, idx, code, false);
        for (let c = 0; c < caps.length; c++) {
          const act = caps[c];
          moves.push({
            type: 'capture',
            from: idx,
            to: act.to,
            pieceCode: code,
            orderHint: 1000 + act.targetVal * 10 - BASE_VAL[rank]
          });
        }
      }

      // 連棋模式下：盲吃與炮翻山打暗棋
      if (isLianqi) {
        if (rank !== 2) {
          for (let k = 0; k < nb.length; k++) {
            const toIdx = nb[k];
            if (cells[toIdx] === HIDDEN) {
              moves.push({
                type: 'blind_capture',
                from: idx,
                to: toIdx,
                pieceCode: code,
                orderHint: rank <= 2 ? 180 : 60
              });
            }
          }
        } else {
          const rDirs = rays[idx];
          for (let d = 0; d < 4; d++) {
            const ray = rDirs[d];
            let screens = 0;
            for (let s = 0; s < ray.length; s++) {
              const toIdx = ray[s];
              const tCode = cells[toIdx];
              if (tCode !== EMPTY) {
                screens++;
                if (screens === 2) {
                  if (tCode === HIDDEN) {
                    moves.push({
                      type: 'cannon_unrevealed',
                      from: idx,
                      to: toIdx,
                      pieceCode: code,
                      orderHint: 240
                    });
                  }
                  break;
                }
              }
            }
          }
        }
      }
    }

    // 2. 翻暗棋（含等價類壓縮：若四鄰明子狀況相同且皆為純暗/邊界，合併代表，避免 8x8 開局 64 格全部重複展開）
    if (state.totalHidden > 0) {
      const flipCandidates = [];
      const seenIsoSig = new Set();
      for (let idx = 0; idx < size; idx++) {
        if (cells[idx] !== HIDDEN) continue;
        const nb = neighbors[idx];
        let enemyAdj = 0;
        let friendAdj = 0;
        let adjSig = 0;
        for (let k = 0; k < nb.length; k++) {
          const nc = cells[nb[k]];
          if (nc !== EMPTY && nc !== HIDDEN) {
            if ((nc > 0 ? 1 : -1) === sideSign) friendAdj++;
            else enemyAdj++;
            adjSig = (adjSig * 31) ^ (nc + 16);
          }
        }
        // 等價類簽名：鄰居數量（角2/邊3/內4）＋鄰近明棋簽名
        if (adjSig === 0) {
          const isoKey = nb.length;
          if (seenIsoSig.has(isoKey)) continue;
          seenIsoSig.add(isoKey);
        }
        const flipScore = 150 + friendAdj * 24 - enemyAdj * 38 + (nb.length <= 3 ? 8 : 0);
        flipCandidates.push({
          type: 'flip',
          to: idx,
          orderHint: flipScore
        });
      }
      flipCandidates.sort((a, b) => b.orderHint - a.orderHint);
      const keep = Math.min(maxFlips, flipCandidates.length);
      for (let i = 0; i < keep; i++) moves.push(flipCandidates[i]);
    }

    return moves;
  }

  // ── 靜態評估函式（動態子力 + 機動性 + 受威脅扣分 + 炮線 + 殘局追擊 + 暗棋池差） ──
  function evaluateState(state, perspectiveSign) {
    const { cells, topo, pool, totalHidden } = state;
    const { size, neighbors, rays } = topo;

    // 統計雙方明子與暗池剩餘種類，計算動態子力權重
    const activeRed = new Uint8Array(8);
    const activeBlack = new Uint8Array(8);
    for (let idx = 0; idx < size; idx++) {
      const code = cells[idx];
      if (code > 0 && code !== HIDDEN) activeRed[code]++;
      else if (code < 0) activeBlack[-code]++;
    }

    const totalRed = new Uint8Array(8);
    const totalBlack = new Uint8Array(8);
    for (let r = 1; r <= 7; r++) {
      totalRed[r] = activeRed[r] + pool[r - 1];
      totalBlack[r] = activeBlack[r] + pool[6 + r];
    }

    function dynamicVal(code) {
      const rank = Math.abs(code);
      const isRed = code > 0;
      const oppCounts = isRed ? totalBlack : totalRed;
      let canEatKinds = 0;
      let eatenByKinds = 0;
      for (let er = 1; er <= 7; er++) {
        if (oppCounts[er] === 0) continue;
        const enemyCode = isRed ? -er : er;
        if (canCaptureCode(code, enemyCode)) canEatKinds++;
        if (canCaptureCode(enemyCode, code)) eatenByKinds++;
      }
      return BASE_VAL[rank] * (1 + 0.08 * canEatKinds - 0.10 * eatenByKinds);
    }

    const redThreatened = getAttackedMask(cells, topo, -1);
    const blackThreatened = getAttackedMask(cells, topo, 1);

    let score = 0;
    let redCount = 0;
    let blackCount = 0;
    let redValSum = 0;
    let blackValSum = 0;
    const redPositions = [];
    const blackPositions = [];

    for (let idx = 0; idx < size; idx++) {
      const code = cells[idx];
      if (code === EMPTY || code === HIDDEN) continue;
      const isRed = code > 0;
      const val = dynamicVal(code);
      const nb = neighbors[idx];
      let mob = 0;
      let prot = 0;
      for (let k = 0; k < nb.length; k++) {
        const nc = cells[nb[k]];
        if (nc === EMPTY) mob++;
        else if (nc !== HIDDEN && (nc > 0) === isRed) prot++;
      }

      let pieceScore = val + mob * 2.5 + prot * 4;
      const isThreatened = isRed ? redThreatened[idx] : blackThreatened[idx];
      if (isThreatened) {
        pieceScore -= val * 0.55;
      }

      // 炮線加成
      if (Math.abs(code) === 2) {
        const rDirs = rays[idx];
        for (let d = 0; d < 4; d++) {
          const ray = rDirs[d];
          let screens = 0;
          for (let s = 0; s < ray.length; s++) {
            const tc = cells[ray[s]];
            if (tc !== EMPTY) {
              screens++;
              if (screens === 2) {
                if (tc !== HIDDEN && (tc > 0) !== isRed) pieceScore += 18;
                else if (tc === HIDDEN) pieceScore += 9;
                break;
              }
            }
          }
        }
      }

      if (isRed) {
        score += pieceScore;
        redCount++;
        redValSum += val;
        redPositions.push({ idx, code });
      } else {
        score -= pieceScore;
        blackCount++;
        blackValSum += val;
        blackPositions.push({ idx, code });
      }
    }

    // 暗子池未翻開剩餘戰力差（×0.45）
    if (totalHidden > 0) {
      let poolDiff = 0;
      for (let r = 1; r <= 7; r++) {
        poolDiff += (pool[r - 1] - pool[6 + r]) * BASE_VAL[r];
      }
      score += poolDiff * 0.45;
    }

    // 殘局無棋判勝負
    if (totalHidden === 0) {
      if (redCount === 0) return perspectiveSign === 1 ? -MATE_SCORE : MATE_SCORE;
      if (blackCount === 0) return perspectiveSign === 1 ? MATE_SCORE : -MATE_SCORE;
    }

    // 殘局優勢追擊距離（暗棋 <= 4 且優勢時主動縮短與可剋目標曼哈頓距離）
    if (totalHidden <= 4 && Math.abs(redValSum - blackValSum) > 30) {
      const leadIsRed = redValSum > blackValSum;
      const chasers = leadIsRed ? redPositions : blackPositions;
      const targets = leadIsRed ? blackPositions : redPositions;
      const cols = topo.cols;
      let distSum = 0;
      for (let i = 0; i < chasers.length; i++) {
        const ch = chasers[i];
        const r1 = (ch.idx / cols) | 0;
        const c1 = ch.idx % cols;
        let minD = 99;
        for (let j = 0; j < targets.length; j++) {
          const tg = targets[j];
          if (canCaptureCode(ch.code, tg.code)) {
            const r2 = (tg.idx / cols) | 0;
            const c2 = tg.idx % cols;
            const d = Math.abs(r1 - r2) + Math.abs(c1 - c2);
            if (d < minD) minD = d;
          }
        }
        if (minD < 99) distSum += minD;
      }
      score += (leadIsRed ? -1 : 1) * distSum * 3.5;
    }

    return score * perspectiveSign;
  }

  // ── 搜尋狀態執行與還原（make/unmake） ──
  function applyDeterministicMove(state, move) {
    const { cells, topo } = state;
    const oldHash = state.hash;
    if (move.type === 'move' || move.type === 'capture') {
      const savedTo = cells[move.to];
      const moving = cells[move.from];
      state.hash ^= topo.zPiece[move.from * 16 + codeToZIndex(moving)];
      state.hash ^= topo.zPiece[move.to * 16 + codeToZIndex(savedTo)];
      cells[move.from] = EMPTY;
      cells[move.to] = moving;
      state.hash ^= topo.zPiece[move.from * 16 + 0];
      state.hash ^= topo.zPiece[move.to * 16 + codeToZIndex(moving)];
      state.hash ^= topo.zTurn;
      return { savedTo, oldHash };
    }
    if (move.type === 'combo_chain') {
      const savedTargets = [];
      let cur = move.from;
      const moving = cells[cur];
      state.hash ^= topo.zPiece[cur * 16 + codeToZIndex(moving)];
      state.hash ^= topo.zPiece[cur * 16 + 0];
      for (let i = 0; i < move.steps.length; i++) {
        const st = move.steps[i];
        const tgt = cells[st.to];
        savedTargets.push({ pos: st.to, code: tgt });
        state.hash ^= topo.zPiece[st.to * 16 + codeToZIndex(tgt)];
        if (i === move.steps.length - 1) {
          state.hash ^= topo.zPiece[st.to * 16 + codeToZIndex(moving)];
        } else {
          state.hash ^= topo.zPiece[st.to * 16 + 0];
        }
        cells[cur] = EMPTY;
        cells[st.to] = moving;
        cur = st.to;
      }
      state.hash ^= topo.zTurn;
      return { savedTargets, oldHash };
    }
    return { oldHash };
  }

  function undoDeterministicMove(state, move, undo) {
    const { cells } = state;
    if (move.type === 'move' || move.type === 'capture') {
      cells[move.from] = cells[move.to];
      cells[move.to] = undo.savedTo;
      state.hash = undo.oldHash;
    } else if (move.type === 'combo_chain') {
      const moving = cells[move.to];
      cells[move.from] = moving;
      for (let i = 0; i < undo.savedTargets.length; i++) {
        const item = undo.savedTargets[i];
        cells[item.pos] = item.code;
      }
      state.hash = undo.oldHash;
    }
  }

  // ── 搜尋控制器 ──
  function createSearchContext(deadlineMs, nodeCap, clockFn) {
    return {
      deadline: deadlineMs,
      nodeCap,
      nodes: 0,
      aborted: false,
      clock: clockFn,
      tt: new Map(),
      killers: Array.from({ length: 16 }, () => [null, null])
    };
  }

  function checkTime(ctx) {
    ctx.nodes++;
    if ((ctx.nodes & 511) === 0) {
      if (ctx.nodes >= ctx.nodeCap || ctx.clock() >= ctx.deadline) {
        ctx.aborted = true;
        return true;
      }
    }
    return false;
  }

  // Quiescence Search：只展開吃明子，防止水平線效應
  function quiesce(state, alpha, beta, sideSign, qDepth, ctx) {
    if (ctx.aborted || checkTime(ctx)) return 0;
    const standPat = evaluateState(state, sideSign);
    if (qDepth <= 0) return standPat;
    if (standPat >= beta) return beta;
    if (standPat > alpha) alpha = standPat;

    const { cells, topo } = state;
    const capMoves = [];
    for (let idx = 0; idx < topo.size; idx++) {
      const code = cells[idx];
      if (code === EMPTY || code === HIDDEN || (code > 0 ? 1 : -1) !== sideSign) continue;
      const caps = genComboCaptures(cells, topo, idx, code, false);
      for (let c = 0; c < caps.length; c++) {
        const act = caps[c];
        // Delta pruning
        if (standPat + act.targetVal + 18 < alpha) continue;
        capMoves.push({
          type: 'capture',
          from: idx,
          to: act.to,
          pieceCode: code,
          orderHint: act.targetVal * 10 - BASE_VAL[Math.abs(code)]
        });
      }
    }
    if (capMoves.length === 0) return standPat;
    capMoves.sort((a, b) => b.orderHint - a.orderHint);

    const limit = Math.min(8, capMoves.length);
    for (let i = 0; i < limit; i++) {
      const mv = capMoves[i];
      const undo = applyDeterministicMove(state, mv);
      const score = -quiesce(state, -beta, -alpha, -sideSign, qDepth - 1, ctx);
      undoDeterministicMove(state, mv, undo);
      if (ctx.aborted) return 0;
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  // Expectimax Chance Node：依 hiddenPool 剩餘類別加權平均，含 Star1 上下界剪枝
  function evalChanceNode(state, move, alpha, beta, sideSign, depth, ply, ctx) {
    const { cells, topo, pool, totalHidden } = state;
    if (totalHidden <= 0) return evaluateState(state, sideSign);

    // 收集剩餘類別並按機率降序（低於 3% 且深度較深時以靜態估算合併）
    const outcomes = [];
    for (let pIdx = 0; pIdx < 14; pIdx++) {
      if (pool[pIdx] > 0) {
        outcomes.push({ pIdx, count: pool[pIdx], code: poolIdxToCode(pIdx) });
      }
    }
    outcomes.sort((a, b) => b.count - a.count);

    // 淺層或最後幾層才展開 chance；第 3 層以下直接用靜態期望
    const maxBranches = depth >= 2 ? (outcomes.length <= 8 ? outcomes.length : 6) : 4;
    let weightedSum = 0;
    let coveredCount = 0;
    const targetIdx = move.to;
    const oldHash = state.hash;

    for (let i = 0; i < Math.min(maxBranches, outcomes.length); i++) {
      if (ctx.aborted) return 0;
      const { pIdx, count, code } = outcomes[i];
      const prob = count / totalHidden;

      // Star1 安全上下界檢查
      const remProb = (totalHidden - coveredCount) / totalHidden;
      const minPossible = weightedSum - remProb * V_MAX;
      const maxPossible = weightedSum + remProb * V_MAX;
      if (maxPossible <= alpha) return maxPossible;
      if (minPossible >= beta) return minPossible;

      pool[pIdx]--;
      state.totalHidden--;

      let childScore;
      if (move.type === 'flip') {
        cells[targetIdx] = code;
        state.hash ^= topo.zPiece[targetIdx * 16 + 15] ^ topo.zPiece[targetIdx * 16 + codeToZIndex(code)] ^ topo.zTurn;
        childScore = -negamax(state, -beta, -alpha, -sideSign, depth - 1, ply + 1, ctx);
        cells[targetIdx] = HIDDEN;
      } else if (move.type === 'cannon_unrevealed') {
        const isEnemy = (code > 0 ? 1 : -1) !== sideSign;
        if (isEnemy) {
          const moving = cells[move.from];
          cells[move.from] = EMPTY;
          cells[targetIdx] = moving;
          state.hash ^= topo.zPiece[move.from * 16 + codeToZIndex(moving)] ^ topo.zPiece[move.from * 16 + 0];
          state.hash ^= topo.zPiece[targetIdx * 16 + 15] ^ topo.zPiece[targetIdx * 16 + codeToZIndex(moving)] ^ topo.zTurn;
          childScore = -negamax(state, -beta, -alpha, -sideSign, depth - 1, ply + 1, ctx);
          cells[move.from] = moving;
          cells[targetIdx] = HIDDEN;
        } else {
          // 炮打友軍暗棋：揭曉並彈回原位換手
          cells[targetIdx] = code;
          state.hash ^= topo.zPiece[targetIdx * 16 + 15] ^ topo.zPiece[targetIdx * 16 + codeToZIndex(code)] ^ topo.zTurn;
          childScore = -negamax(state, -beta, -alpha, -sideSign, depth - 1, ply + 1, ctx);
          cells[targetIdx] = HIDDEN;
        }
      } else {
        // blind_capture
        const moving = cells[move.from];
        const isEnemy = (code > 0 ? 1 : -1) !== sideSign;
        if (isEnemy && canCaptureCode(moving, code)) {
          cells[move.from] = EMPTY;
          cells[targetIdx] = moving;
          state.hash ^= topo.zPiece[move.from * 16 + codeToZIndex(moving)] ^ topo.zPiece[move.from * 16 + 0];
          state.hash ^= topo.zPiece[targetIdx * 16 + 15] ^ topo.zPiece[targetIdx * 16 + codeToZIndex(moving)] ^ topo.zTurn;
          childScore = -negamax(state, -beta, -alpha, -sideSign, depth - 1, ply + 1, ctx);
          cells[move.from] = moving;
          cells[targetIdx] = HIDDEN;
        } else {
          // 盲吃失敗（揭曉對方或友軍，攻方留原位）
          cells[targetIdx] = code;
          state.hash ^= topo.zPiece[targetIdx * 16 + 15] ^ topo.zPiece[targetIdx * 16 + codeToZIndex(code)] ^ topo.zTurn;
          childScore = -negamax(state, -beta, -alpha, -sideSign, depth - 1, ply + 1, ctx);
          cells[targetIdx] = HIDDEN;
        }
      }

      state.hash = oldHash;
      pool[pIdx]++;
      state.totalHidden++;

      weightedSum += prob * childScore;
      coveredCount += count;
    }

    // 剩餘長尾未展開部分用目前盤面靜態分數補齊期望
    if (coveredCount < totalHidden) {
      const remProb = (totalHidden - coveredCount) / totalHidden;
      weightedSum += remProb * evaluateState(state, sideSign);
    }

    return weightedSum;
  }

  function moveKey(mv) {
    return `${mv.type}:${mv.from ?? -1}:${mv.to}:${mv.steps ? mv.steps.length : 0}`;
  }

  function negamax(state, alpha, beta, sideSign, depth, ply, ctx) {
    if (ctx.aborted || checkTime(ctx)) return 0;

    // 置換表查詢（整數 key 取代字串配置，降低 GC 開銷）
    const ttKey = (state.hash * 2) + (sideSign > 0 ? 1 : 0);
    const ttEntry = ctx.tt.get(ttKey);
    if (ttEntry && ttEntry.depth >= depth) {
      if (ttEntry.flag === 0) return ttEntry.score;
      if (ttEntry.flag === 1 && ttEntry.score > alpha) alpha = ttEntry.score;
      else if (ttEntry.flag === 2 && ttEntry.score < beta) beta = ttEntry.score;
      if (alpha >= beta) return ttEntry.score;
    }

    if (depth <= 0) {
      return quiesce(state, alpha, beta, sideSign, 4, ctx);
    }

    const maxFlips = state.topo.size >= 48 ? 4 : 5;
    const moves = generateTurnMoves(state, sideSign, false, maxFlips);
    if (moves.length === 0) {
      return -MATE_SCORE + ply;
    }

    // Move Ordering
    const ttBestKey = ttEntry ? ttEntry.bestKey : null;
    const killers = ctx.killers[ply] || [];
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      const k = moveKey(m);
      if (k === ttBestKey) m.orderHint += 50000;
      else if (killers[0] === k) m.orderHint += 500;
      else if (killers[1] === k) m.orderHint += 300;
    }
    moves.sort((a, b) => b.orderHint - a.orderHint);

    // 寬度保護（大棋盤深層僅展開前 14 個高優候選 + 所有吃子）
    const limit = Math.min(moves.length, state.topo.size >= 48 ? 14 : 18);
    let bestScore = -Infinity;
    let bestKey = null;
    const origAlpha = alpha;

    for (let i = 0; i < limit; i++) {
      const mv = moves[i];
      let score;
      if (mv.type === 'flip' || mv.type === 'blind_capture' || mv.type === 'cannon_unrevealed') {
        if (depth <= 1) {
          // 葉層 chance 直接用靜態微調，避免爆發
          score = evaluateState(state, sideSign) + (mv.orderHint - 150) * 0.25;
        } else {
          score = evalChanceNode(state, mv, alpha, beta, sideSign, depth, ply, ctx);
        }
      } else {
        const undo = applyDeterministicMove(state, mv);
        // LMR：深度 >= 3 且非吃子排序靠後者降 1 層
        if (depth >= 3 && i >= 6 && mv.type === 'move') {
          score = -negamax(state, -alpha - 1, -alpha, -sideSign, depth - 2, ply + 1, ctx);
          if (!ctx.aborted && score > alpha) {
            score = -negamax(state, -beta, -alpha, -sideSign, depth - 1, ply + 1, ctx);
          }
        } else {
          score = -negamax(state, -beta, -alpha, -sideSign, depth - 1, ply + 1, ctx);
        }
        undoDeterministicMove(state, mv, undo);
      }

      if (ctx.aborted) return 0;

      if (score > bestScore) {
        bestScore = score;
        bestKey = moveKey(mv);
      }
      if (score > alpha) alpha = score;
      if (alpha >= beta) {
        if (mv.type === 'move' && ctx.killers[ply]) {
          const k = moveKey(mv);
          if (ctx.killers[ply][0] !== k) {
            ctx.killers[ply][1] = ctx.killers[ply][0];
            ctx.killers[ply][0] = k;
          }
        }
        break;
      }
    }

    // 寫入 TT
    if (ctx.tt.size >= TT_MAX_SIZE) ctx.tt.clear();
    let flag = 0; // EXACT
    if (bestScore <= origAlpha) flag = 2; // UPPER
    else if (bestScore >= beta) flag = 1; // LOWER
    ctx.tt.set(ttKey, { depth, score: bestScore, flag, bestKey });

    return bestScore;
  }

  function idxToRC(idx, cols) {
    return { r: (idx / cols) | 0, c: idx % cols };
  }

  function formatReturnMove(mv, cols) {
    const toRC = idxToRC(mv.to, cols);
    if (mv.type === 'flip') {
      return { type: 'flip', r: toRC.r, c: toRC.c };
    }
    if (mv.type === 'combo_chain') {
      const first = mv.steps[0];
      const fromRC = idxToRC(first.from, cols);
      const firstToRC = idxToRC(first.to, cols);
      const comboPlan = mv.steps.slice(1).map(s => {
        const sTo = idxToRC(s.to, cols);
        return { r: sTo.r, c: sTo.c, type: s.kind };
      });
      return {
        type: 'move',
        fromR: fromRC.r,
        fromC: fromRC.c,
        action: { r: firstToRC.r, c: firstToRC.c, type: first.kind },
        comboPlan
      };
    }
    const fromRC = idxToRC(mv.from, cols);
    return {
      type: 'move',
      fromR: fromRC.r,
      fromC: fromRC.c,
      action: { r: toRC.r, c: toRC.c, type: mv.type },
      comboPlan: []
    };
  }

  // ── 公開 API：決策整回合最佳手（Iterative Deepening + 220ms 硬上限） ──
  function chooseTurn(snapshot, options = {}) {
    const clock = options.clock || (() => performance.now());
    const budgetMs = options.deadlineMs || 220;
    const t0 = clock();
    const deadline = t0 + budgetMs;
    const state = buildStateFromSnapshot(snapshot);
    const { topo, aiSign } = state;

    const maxRootFlips = topo.size >= 48 ? 10 : 8;
    const rootMoves = generateTurnMoves(state, aiSign, true, maxRootFlips);
    if (rootMoves.length === 0) return null;

    rootMoves.sort((a, b) => b.orderHint - a.orderHint);

    // 立刻準備一個合法的安全 fallback
    let bestMove = rootMoves[0];
    let bestScore = -Infinity;
    let completedDepth = 0;

    const maxDepth = topo.size >= 64 ? 6 : (topo.size >= 48 ? 8 : 10);
    const ctx = createSearchContext(deadline, options.nodeCap || 350000, clock);

    for (let depth = 1; depth <= maxDepth; depth++) {
      if (clock() >= deadline) break;
      let iterBestMove = null;
      let iterBestScore = -Infinity;
      let alpha = -Infinity;
      const beta = Infinity;

      for (let i = 0; i < rootMoves.length; i++) {
        const mv = rootMoves[i];
        let score;
        if (mv.type === 'flip' || mv.type === 'blind_capture' || mv.type === 'cannon_unrevealed') {
          if (depth === 1) {
            score = evaluateState(state, aiSign) + (mv.orderHint - 150) * 0.35;
          } else {
            score = evalChanceNode(state, mv, alpha, beta, aiSign, depth, 0, ctx);
          }
        } else {
          const undo = applyDeterministicMove(state, mv);
          // 偵測歷史重複局面，領先時主動避免繞圈
          const histCount = (snapshot.historyHashes && snapshot.historyHashes[state.hash]) || 0;
          score = -negamax(state, -beta, -alpha, -aiSign, depth - 1, 1, ctx);
          if (histCount > 0 && score > 0) score -= 55 * histCount;
          undoDeterministicMove(state, mv, undo);
        }

        if (ctx.aborted) break;

        if (score > iterBestScore) {
          iterBestScore = score;
          iterBestMove = mv;
        }
        if (score > alpha) alpha = score;
      }

      if (ctx.aborted) break;

      if (iterBestMove) {
        bestMove = iterBestMove;
        bestScore = iterBestScore;
        completedDepth = depth;
        // PV-first：將本層最佳手置頂以提升下一層 Alpha-Beta 剪枝效率
        const idx = rootMoves.indexOf(iterBestMove);
        if (idx > 0) {
          rootMoves.splice(idx, 1);
          rootMoves.unshift(iterBestMove);
        }
      }

      if (Math.abs(bestScore) >= MATE_SCORE - 50) break;
      if (clock() - t0 > budgetMs * 0.55) break;
    }

    const res = formatReturnMove(bestMove, topo.cols);
    res.score = bestScore;
    res.depth = completedDepth;
    res.nodes = ctx.nodes;
    res.elapsedMs = clock() - t0;
    return res;
  }

  // ── 公開 API：連吃中途重新評估「繼續吃 or 主動煞車」 ──
  function chooseComboContinuation(snapshot, comboR, comboC, options = {}) {
    const clock = options.clock || (() => performance.now());
    const budgetMs = options.deadlineMs || 110;
    const t0 = clock();
    const deadline = t0 + budgetMs;
    const state = buildStateFromSnapshot(snapshot);
    const { cells, topo, aiSign } = state;

    const startIdx = comboR * topo.cols + comboC;
    const pieceCode = cells[startIdx];
    if (pieceCode === EMPTY || pieceCode === HIDDEN) return { stop: true };

    // 選項 1：立刻煞車（換對手走 1-ply 回應）
    const ctx = createSearchContext(deadline, 100000, clock);
    const stopScore = -negamax(state, -Infinity, Infinity, -aiSign, 2, 1, ctx);

    let bestAct = null;
    let bestScore = stopScore;

    // 選項 2：繼續吃（包含連吃鏈或安全暗棋目標）
    const chains = [];
    collectComboChains(cells, topo, startIdx, startIdx, pieceCode, [], chains, 5, 10);
    for (let i = 0; i < chains.length; i++) {
      if (ctx.aborted || clock() >= deadline) break;
      const ch = chains[i];
      const undo = applyDeterministicMove(state, ch);
      const sc = -negamax(state, -Infinity, Infinity, -aiSign, 2, 1, ctx);
      undoDeterministicMove(state, ch, undo);
      if (!ctx.aborted && sc > bestScore) {
        bestScore = sc;
        bestAct = ch;
      }
    }

    if (!bestAct) {
      return { stop: true, score: stopScore, elapsedMs: clock() - t0 };
    }
    const formatted = formatReturnMove(bestAct, topo.cols);
    formatted.stop = false;
    formatted.score = bestScore;
    formatted.elapsedMs = clock() - t0;
    return formatted;
  }

  function computeHash(snapshot) {
    const st = buildStateFromSnapshot(snapshot);
    return (st.hash ^ st.topo.zTurn) >>> 0;
  }

  return {
    chooseTurn,
    chooseComboContinuation,
    canCaptureCode,
    computeHash
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = DadEngine;
}
