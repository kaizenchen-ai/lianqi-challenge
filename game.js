/**
 * 象棋大對決 (Xiangqi Battle) - 連棋與傳統暗棋雙模式版 (V7.0)
 * 支援：
 * 1. 🔥 連棋模式（連吃 Combo 爽快版・支援同階互吃、士不吃將、卒吃帥、炮跳吃暗棋、連吃不限次數）
 * 2. 🎯 傳統暗棋（經典一步棋版・一回合一步、吃子即換手、炮跳吃明棋）
 * 3. 🤖 單人對戰 4 位個性化 AI (Eric, Ana, Davis, Michelle) + 👥 雙人面對面對局
 * 4. 8 Voice 雙語音揭曉 (先媽媽鼓勵 -> 後爸爸複盤引導)
 * 5. 🏛️ 中國象棋・楚河漢界（獨立模組 xiangqi.js，由 chooseRuleMode('xiangqi') 進入）
 */

const GameApp = (() => {
  // --- 棋子階級設定 ---
  // Rank: 7: 帥/將, 6: 仕/士, 5: 相/象, 4: 俥/車, 3: 傌/馬, 2: 炮/包, 1: 兵/卒
  const PIECE_DEFS = {
    red: [
      { name: '帥', rank: 7, count: 1, isCannon: false },
      { name: '仕', rank: 6, count: 2, isCannon: false },
      { name: '相', rank: 5, count: 2, isCannon: false },
      { name: '俥', rank: 4, count: 2, isCannon: false },
      { name: '傌', rank: 3, count: 2, isCannon: false },
      { name: '炮', rank: 2, count: 2, isCannon: true },
      { name: '兵', rank: 1, count: 5, isCannon: false }
    ],
    black: [
      { name: '將', rank: 7, count: 1, isCannon: false },
      { name: '士', rank: 6, count: 2, isCannon: false },
      { name: '象', rank: 5, count: 2, isCannon: false },
      { name: '車', rank: 4, count: 2, isCannon: false },
      { name: '馬', rank: 3, count: 2, isCannon: false },
      { name: '包', rank: 2, count: 2, isCannon: true },
      { name: '卒', rank: 1, count: 5, isCannon: false }
    ]
  };

  const OPPONENT_PROFILES = {
    eric: {
      name: 'Boy(Kevin)',
      avatar: '👦',
      desc: '入門練習・活潑開朗',
      tip: '💡 提示：Kevin 會隨機翻棋，先翻出大棋就能輕鬆壓制！',
      level: 1
    },
    ana: {
      name: 'Girl(Anna)',
      avatar: '👧',
      desc: '靈活機智・穩扎穩打',
      tip: '💡 提示：Anna 會保護高階棋並找 2 步連吃，注意別讓大棋落單！',
      level: 2
    },
    michelle: {
      name: 'Mother(Mom)',
      avatar: '👩',
      desc: '細心縝密・高手挑戰',
      tip: '💡 提示：Mom 會防範 4 步連吃與拆炮台，善用雙線威脅逼她露出破綻！',
      level: 3
    },
    davis: {
      name: 'Father(Dad)',
      avatar: '👨',
      desc: '沉著老練・頂尖棋藝',
      tip: '💡 提示：Dad 會預判 6 步連殺與敵方連吃反擊，切忌輕易送子！',
      level: 4
    }
  };

  // --- 語音音檔路徑 ---
  const AUDIO_FILES = {
    intro_zh: 'audio/hsiaochen_intro.mp3',
    intro_jenny: 'audio/jenny_intro.mp3',
    intro_guy: 'audio/guy_intro.mp3',
    ready_aria: 'audio/aria_ready.mp3',
    eric_win: 'audio/eric_win.mp3',
    eric_lose: 'audio/eric_lose.mp3',
    ana_win: 'audio/ana_win.mp3',
    ana_lose: 'audio/ana_lose.mp3',
    michelle_win: 'audio/michelle_win.mp3',
    michelle_lose: 'audio/michelle_lose.mp3',
    davis_win: 'audio/davis_win.mp3',
    davis_lose: 'audio/davis_lose.mp3'
  };

  // --- 遊戲狀態 ---
  let soundEnabled = true;
  let audioContext = null;
  let currentAudio = null;

  let ruleMode = 'lianqi'; // 'lianqi' (連棋/連吃) | 'banqi' (傳統暗棋/一步棋)
  let playType = 'single'; // 'single' (單人AI) | 'dual' (雙人)
  let opponentKey = 'eric';

  const BOARD_CONFIGS = {
    small_4x8: {
      rows: 4, cols: 8, decks: 1, fill: 'full',
      label: '🟫 4x8 經典小棋盤 (32子)', shortLabel: '4x8 經典',
      drawNoCaptureLimit: 100, scoreMult: 1.0, movesPar: 45
    },
    space_6x8: {
      rows: 6, cols: 8, decks: 1, fill: 'scatter',
      label: '🟩 6x8 留空大棋盤 (32子/16空)', shortLabel: '6x8 留空',
      drawNoCaptureLimit: 120, scoreMult: 1.15, movesPar: 55
    },
    large_8x8: {
      rows: 8, cols: 8, decks: 2, fill: 'full',
      label: '🟥 8x8 雙副大棋盤 (64子)', shortLabel: '8x8 雙副',
      drawNoCaptureLimit: 160, scoreMult: 1.35, movesPar: 90
    }
  };

  const DOUBLE_COUNTS = { 7: 2, 6: 4, 5: 4, 4: 4, 3: 4, 2: 4, 1: 10 };
  const BOARD_STORAGE_KEY = 'lianqi_board_mode_v1';

  let boardSizeMode = (typeof localStorage !== 'undefined' && BOARD_CONFIGS[localStorage.getItem(BOARD_STORAGE_KEY)])
    ? localStorage.getItem(BOARD_STORAGE_KEY)
    : 'small_4x8';
  let ROWS = 4;
  let COLS = 8;
  let ACTIVE_PIECE_DEFS = PIECE_DEFS;
  let TOTAL_PIECES = 32;
  let TOTAL_MATERIAL = 1036;
  let dadComboPlan = [];
  let turnHistoryHashes = {};

  function getActivePieceDefs(mode = boardSizeMode) {
    const cfg = BOARD_CONFIGS[mode] || BOARD_CONFIGS.small_4x8;
    if (cfg.decks === 1) return PIECE_DEFS;
    const out = { red: [], black: [] };
    ['red', 'black'].forEach(c => {
      out[c] = PIECE_DEFS[c].map(p => ({ ...p, count: (DOUBLE_COUNTS[p.rank] || p.count) }));
    });
    return out;
  }

  function applyBoardConfig() {
    const cfg = BOARD_CONFIGS[boardSizeMode] || BOARD_CONFIGS.small_4x8;
    ROWS = cfg.rows;
    COLS = cfg.cols;
    ACTIVE_PIECE_DEFS = getActivePieceDefs(boardSizeMode);
    TOTAL_PIECES = 32 * cfg.decks;
    TOTAL_MATERIAL = 1036 * cfg.decks;
  }
  let board = [];
  let playerColor = null;
  let opponentColor = null;
  let currentTurn = 'player';
  let selectedPos = null;
  let validTargets = [];
  let comboActive = false;
  let comboPos = null;
  let comboCount = 0;
  let consecutiveNoCapture = 0;
  let deadPieces = { red: [], black: [] };
  let isGameOver = false;
  let isActionLocked = false;
  let currentMatchMoves = 0;
  let currentMatchMaxCombo = 0;
  let lastCalculatedScore = 0;
  let gameSessionId = 0; // 每開新局／離開棋盤遞增，讓舊局延遲回呼失效

  // --- Web Audio 零延遲合成音效 ---
  function initAudioContext() {
    if (!audioContext) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        audioContext = new AudioCtx();
      }
    }
    if (audioContext && audioContext.state === 'suspended') {
      audioContext.resume();
    }
  }

  function playSynthSfx(type) {
    if (!soundEnabled) return;
    initAudioContext();
    if (!audioContext) return;

    try {
      const now = audioContext.currentTime;
      const osc = audioContext.createOscillator();
      const gain = audioContext.createGain();
      osc.connect(gain);
      gain.connect(audioContext.destination);

      if (type === 'flip') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(340, now);
        osc.frequency.exponentialRampToValueAtTime(160, now + 0.12);
        gain.gain.setValueAtTime(0.4, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.12);
        osc.start(now);
        osc.stop(now + 0.12);
      } else if (type === 'move') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(200, now);
        osc.frequency.exponentialRampToValueAtTime(90, now + 0.14);
        gain.gain.setValueAtTime(0.4, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.14);
        osc.start(now);
        osc.stop(now + 0.14);
      } else if (type === 'capture') {
        osc.type = 'square';
        osc.frequency.setValueAtTime(480, now);
        osc.frequency.exponentialRampToValueAtTime(140, now + 0.22);
        gain.gain.setValueAtTime(0.35, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.22);
        osc.start(now);
        osc.stop(now + 0.22);
      } else if (type === 'combo') {
        const freqs = [350, 440, 560, 700];
        freqs.forEach((freq, idx) => {
          const o = audioContext.createOscillator();
          const g = audioContext.createGain();
          o.connect(g);
          g.connect(audioContext.destination);
          o.type = 'triangle';
          o.frequency.setValueAtTime(freq, now + idx * 0.08);
          g.gain.setValueAtTime(0.35, now + idx * 0.08);
          g.gain.exponentialRampToValueAtTime(0.01, now + idx * 0.08 + 0.16);
          o.start(now + idx * 0.08);
          o.stop(now + idx * 0.08 + 0.16);
        });
      } else if (type === 'win') {
        const notes = [261.63, 329.63, 392.00, 523.25];
        notes.forEach((freq, idx) => {
          const o = audioContext.createOscillator();
          const g = audioContext.createGain();
          o.connect(g);
          g.connect(audioContext.destination);
          o.type = 'sine';
          o.frequency.setValueAtTime(freq, now + idx * 0.1);
          g.gain.setValueAtTime(0.3, now + idx * 0.1);
          g.gain.exponentialRampToValueAtTime(0.01, now + idx * 0.1 + 0.45);
          o.start(now + idx * 0.1);
          o.stop(now + idx * 0.1 + 0.45);
        });
      } else if (type === 'lose') {
        const notes = [392.00, 329.63, 261.63];
        notes.forEach((freq, idx) => {
          const o = audioContext.createOscillator();
          const g = audioContext.createGain();
          o.connect(g);
          g.connect(audioContext.destination);
          o.type = 'sine';
          o.frequency.setValueAtTime(freq, now + idx * 0.15);
          g.gain.setValueAtTime(0.25, now + idx * 0.15);
          g.gain.exponentialRampToValueAtTime(0.01, now + idx * 0.15 + 0.4);
          o.start(now + idx * 0.15);
          o.stop(now + idx * 0.15 + 0.4);
        });
      }
    } catch (e) {
      console.warn('Web Audio error:', e);
    }
  }

  // --- Edge-TTS 雙語音播放 ---
  function playAudioFile(url) {
    if (!soundEnabled) return Promise.resolve();
    return new Promise((resolve) => {
      try {
        if (currentAudio) {
          currentAudio.pause();
          currentAudio = null;
        }
        const audio = new Audio(url);
        currentAudio = audio;
        audio.onended = () => {
          currentAudio = null;
          resolve();
        };
        audio.onerror = () => {
          currentAudio = null;
          resolve();
        };
        const playPromise = audio.play();
        if (playPromise !== undefined) {
          playPromise.catch(() => resolve());
        }
      } catch (err) {
        resolve();
      }
    });
  }

  async function playVoiceSequence(fileList, statusCallback) {
    for (let i = 0; i < fileList.length; i++) {
      if (statusCallback) statusCallback(fileList[i].label);
      await playAudioFile(fileList[i].file);
      await new Promise(r => setTimeout(r, 250));
    }
    if (statusCallback) statusCallback('');
  }

  // --- 畫面導覽與模式切換 ---
  function showScreen(screenId) {
    document.querySelectorAll('.view-screen').forEach(el => el.classList.remove('active'));
    const target = document.getElementById(screenId);
    if (target) target.classList.add('active');
  }

  function showHome() {
    gameSessionId++;
    if (typeof XiangqiGame !== 'undefined') XiangqiGame.stop();
    closeModals();
    showScreen('screen-home');
  }

  function updateOpponentsIndicator() {
    const indicator = document.getElementById('opponents-rule-indicator');
    const cfg = BOARD_CONFIGS[boardSizeMode] || BOARD_CONFIGS.small_4x8;
    if (indicator) {
      if (ruleMode === 'xiangqi') {
        indicator.textContent = '當前玩法：🏛️ 中國象棋・楚河漢界 ｜ 9×10 全盤明棋';
        return;
      }
      if (ruleMode === 'gomoku') {
        indicator.textContent = '當前玩法：⚫⚪ 五子棋 ｜ 15×15 五子連線';
        return;
      }
      if (ruleMode === 'othello') {
        indicator.textContent = '當前玩法：🟢⚫ 黑白棋 ｜ 8×8 夾子翻轉';
        return;
      }
      const ruleText = (ruleMode === 'lianqi') ? '🔥 連棋大挑戰 (連吃版)' : '🎯 傳統經典暗棋 (一步棋版)';
      indicator.textContent = `當前玩法：${ruleText} ｜ ${cfg.shortLabel}`;
    }
  }

  function setBoardSize(mode) {
    if (!BOARD_CONFIGS[mode]) return;
    boardSizeMode = mode;
    if (typeof localStorage !== 'undefined') {
      try { localStorage.setItem(BOARD_STORAGE_KEY, mode); } catch (e) {}
    }
    initAudioContext();
    playSynthSfx('move');
    ['small_4x8', 'space_6x8', 'large_8x8'].forEach(m => {
      const btn = document.getElementById(`btn-board-${m}`);
      if (btn) btn.classList.toggle('active', m === mode);
    });
    updateOpponentsIndicator();
  }

  function chooseRuleMode(mode) {
    ruleMode = mode;
    initAudioContext();
    playSynthSfx('move');
    updateOpponentsIndicator();
    setBoardSize(boardSizeMode);

    // 非暗棋模式：隱藏 4x8/6x8/8x8 盤面切換列，並更新雙人說明文字
    const isDarkChess = (mode === 'lianqi' || mode === 'banqi');
    const sizeToggle = document.querySelector('.board-size-toggle');
    if (sizeToggle) sizeToggle.style.display = isDarkChess ? '' : 'none';
    const dualDesc = document.querySelector('#panel-dual-start .dual-start-desc');
    if (dualDesc) {
      if (mode === 'xiangqi') {
        dualDesc.innerHTML = '兩位玩家在同一台裝置上輪流走棋，<br>🔴 紅方先手、⚫ 黑方後手，將死對方即獲勝！';
      } else if (mode === 'gomoku') {
        dualDesc.innerHTML = '兩位玩家在同一台裝置上輪流落子，<br>⚫ 黑方先手、⚪ 白方後手，先連成 5 子獲勝！';
      } else if (mode === 'othello') {
        dualDesc.innerHTML = '兩位玩家在同一台裝置上輪流夾翻，<br>⚫ 黑方先手，最後棋子多的一方獲勝！';
      } else {
        dualDesc.innerHTML = '兩位玩家在同一台 iPad 上輪流翻棋與吃子，<br>第一位翻開的棋子決定陣營！';
      }
    }
    showOpponents();
  }

  function showOpponents() {
    gameSessionId++;
    if (typeof XiangqiGame !== 'undefined') XiangqiGame.stop();
    closeModals();
    renderStatsUI();
    showScreen('screen-opponents');
  }

  function setPlayType(type) {
    playType = type;
    initAudioContext();
    playSynthSfx('move');

    const btnSingle = document.getElementById('btn-tab-single');
    const btnDual = document.getElementById('btn-tab-dual');
    const pnlSingle = document.getElementById('panel-single-opponents');
    const pnlDual = document.getElementById('panel-dual-start');

    if (type === 'single') {
      if (btnSingle) btnSingle.classList.add('active');
      if (btnDual) btnDual.classList.remove('active');
      if (pnlSingle) pnlSingle.style.display = 'flex';
      if (pnlDual) pnlDual.style.display = 'none';
    } else {
      if (btnSingle) btnSingle.classList.remove('active');
      if (btnDual) btnDual.classList.add('active');
      if (pnlSingle) pnlSingle.style.display = 'none';
      if (pnlDual) pnlDual.style.display = 'block';
    }
  }

  function selectOpponent(key) {
    playType = 'single';
    opponentKey = key;
    initAudioContext();
    playAudioFile(AUDIO_FILES.ready_aria);
    if (ruleMode === 'xiangqi' && typeof XiangqiGame !== 'undefined') {
      gameSessionId++;
      closeModals();
      XiangqiGame.start({ playType: 'single', opponentKey: key });
      return;
    }
    if (ruleMode === 'gomoku' && typeof GomokuApp !== 'undefined') {
      gameSessionId++;
      closeModals();
      showScreen('screen-gomoku');
      GomokuApp.start({ playType: 'single', opponentKey: key, onExit: showHome, onSfx: playSynthSfx });
      return;
    }
    if (ruleMode === 'othello' && typeof OthelloApp !== 'undefined') {
      gameSessionId++;
      closeModals();
      showScreen('screen-othello');
      OthelloApp.start({ playType: 'single', opponentKey: key, onExit: showHome, onSfx: playSynthSfx });
      return;
    }
    startNewGame();
  }

  function startDualGameDirect() {
    playType = 'dual';
    initAudioContext();
    playAudioFile(AUDIO_FILES.intro_jenny);
    if (ruleMode === 'xiangqi' && typeof XiangqiGame !== 'undefined') {
      gameSessionId++;
      closeModals();
      XiangqiGame.start({ playType: 'dual' });
      return;
    }
    if (ruleMode === 'gomoku' && typeof GomokuApp !== 'undefined') {
      gameSessionId++;
      closeModals();
      showScreen('screen-gomoku');
      GomokuApp.start({ playType: 'dual', onExit: showHome, onSfx: playSynthSfx });
      return;
    }
    if (ruleMode === 'othello' && typeof OthelloApp !== 'undefined') {
      gameSessionId++;
      closeModals();
      showScreen('screen-othello');
      OthelloApp.start({ playType: 'dual', onExit: showHome, onSfx: playSynthSfx });
      return;
    }
    startNewGame();
  }

  const RULE_TABS = ['lianqi_zh', 'lianqi_en', 'lianqi_zy', 'banqi_zh', 'banqi_en', 'banqi_zy', 'xiangqi_zh', 'xiangqi_en', 'xiangqi_zy'];

  function openRules() {
    initAudioContext();
    document.getElementById('modal-rules').classList.add('active');
    const initialTab = ruleMode === 'banqi' ? 'banqi_zh' : (ruleMode === 'xiangqi' ? 'xiangqi_zh' : 'lianqi_zh');
    switchRulesTab(initialTab);
  }

  function closeRules() {
    document.getElementById('modal-rules').classList.remove('active');
    playSynthSfx('move');
  }

  function switchRulesTab(tab) {
    if (tab === 'lianqi') tab = 'lianqi_zh';
    if (tab === 'banqi') tab = 'banqi_zh';

    RULE_TABS.forEach(t => {
      const btn = document.getElementById(`tab-btn-rule-${t}`);
      const content = document.getElementById(`rule-content-${t}`);
      if (btn) {
        if (t === tab) btn.classList.add('active');
        else btn.classList.remove('active');
      }
      if (content) {
        if (t === tab) content.style.display = 'block';
        else content.style.display = 'none';
      }
    });

    const rankBox = document.getElementById('rules-rank-box');
    // 中國象棋無階級大小之分，隱藏暗棋大小順序盒
    if (rankBox) rankBox.style.display = tab.startsWith('xiangqi') ? 'none' : '';
    if (rankBox && !tab.startsWith('xiangqi')) {
      if (tab.endsWith('_en')) {
        rankBox.innerHTML = `
          <strong>👑 Piece Rank Hierarchy (Highest to Lowest):</strong><br>
          <div style="margin: 6px 0; font-size: 1rem; color: #ffe082;">
            King (帥/將) ＞ Advisor (仕/士) ＞ Elephant (相/象) ＞ Chariot (俥/車) ＞ Horse (傌/馬) ＞ Cannon (炮/包) ＞ Pawn (兵/卒)
          </div>
          <div style="font-size: 0.85rem; color: #bcaaa4; margin-top: 4px;">
            (King does not capture Pawn; Pawn captures King; Equal ranks capture each other)
          </div>
        `;
      } else if (tab.endsWith('_zy')) {
        rankBox.innerHTML = `
          <strong>👑 <ruby>棋<rt>ㄑㄧˊ</rt>子<rt>ㄗˇ</rt></ruby><ruby>大<rt>ㄉㄚˋ</rt>小<rt>ㄒㄧㄠˇ</rt></ruby><ruby>順<rt>ㄕㄨㄣˋ</rt>序<rt>ㄒㄩˋ</rt></ruby>（<ruby>由<rt>ㄧㄡˊ</rt>大<rt>ㄉㄚˋ</rt>到<rt>ㄉㄠˋ</rt>小<rt>ㄒㄧㄠˇ</rt></ruby>）：</strong><br>
          <div style="margin: 8px 0; font-size: 1.05rem; line-height: 2.2;">
            <ruby>帥<rt>ㄕㄨㄞˋ</rt></ruby>/<ruby>將<rt>ㄐㄧㄤˋ</rt></ruby> ＞ <ruby>仕<rt>ㄕˋ</rt></ruby>/<ruby>士<rt>ㄕˋ</rt></ruby> ＞ <ruby>相<rt>ㄒㄧㄤˋ</rt></ruby>/<ruby>象<rt>ㄒㄧㄤˋ</rt></ruby> ＞ <ruby>俥<rt>ㄐㄩ</rt></ruby>/<ruby>車<rt>ㄐㄩ</rt></ruby> ＞ <ruby>傌<rt>ㄇㄚˇ</rt></ruby>/<ruby>馬<rt>ㄇㄚˇ</rt></ruby> ＞ <ruby>炮<rt>ㄆㄠˋ</rt></ruby>/<ruby>包<rt>ㄅㄠ</rt></ruby> ＞ <ruby>兵<rt>ㄅㄧㄥ</rt></ruby>/<ruby>卒<rt>ㄗㄨˊ</rt></ruby>
          </div>
          <div style="font-size: 0.88rem; color: #bcaaa4; margin-top: 4px; line-height: 2;">
            （<ruby>帥<rt>ㄕㄨㄞˋ</rt>將<rt>ㄐㄧㄤˋ</rt>不<rt>ㄅㄨˋ</rt>吃<rt>ㄔ</rt>兵<rt>ㄅㄧㄥ</rt>卒<rt>ㄗㄨˊ</rt></ruby>；<ruby>兵<rt>ㄅㄧㄥ</rt>卒<rt>ㄗㄨˊ</rt>可<rt>ㄎㄜˇ</rt>吃<rt>ㄔ</rt>帥<rt>ㄕㄨㄞˋ</rt>將<rt>ㄐㄧㄤˋ</rt></ruby>；<ruby>同<rt>ㄊㄨㄥˊ</rt>階<rt>ㄐㄧㄝ</rt>可<rt>ㄎㄜˇ</rt>互<rt>ㄏㄨˋ</rt>吃<rt>ㄔ</rt></ruby>）
          </div>
        `;
      } else {
        rankBox.innerHTML = `
          <strong>👑 棋子大小順序（由大到小）：</strong><br>
          <div style="margin: 6px 0; font-size: 1.05rem; color: #ffe082;">
            帥/將 ＞ 仕/士 ＞ 相/象 ＞ 俥/車 ＞ 傌/馬 ＞ 炮/包 ＞ 兵/卒
          </div>
          <div style="font-size: 0.85rem; color: #bcaaa4; margin-top: 4px;">
            （帥將不吃兵卒；兵卒可吃帥將；同階可互吃）
          </div>
        `;
      }
    }
    playSynthSfx('move');
  }

  function closeModals() {
    document.querySelectorAll('.modal-overlay').forEach(el => el.classList.remove('active'));
  }

  function toggleSound() {
    soundEnabled = !soundEnabled;
    const txt = soundEnabled ? '🔊 語音音效：開' : '🔇 語音音效：關';
    const icon = soundEnabled ? '🔊' : '🔇';
    const btn = document.getElementById('btn-toggle-sound');
    if (btn) btn.innerHTML = `<span>${icon}</span> ${txt}`;
    const inGameBtn = document.getElementById('btn-ingame-sound');
    if (inGameBtn) inGameBtn.textContent = icon;
    const xqSoundBtn = document.getElementById('xq-btn-sound');
    if (xqSoundBtn) xqSoundBtn.textContent = icon;
    const gmSoundBtn = document.getElementById('gm-btn-sound');
    if (gmSoundBtn) gmSoundBtn.textContent = icon;
    const otSoundBtn = document.getElementById('ot-btn-sound');
    if (otSoundBtn) otSoundBtn.textContent = icon;
    if (!soundEnabled && currentAudio) {
      try {
        currentAudio.pause();
        currentAudio.currentTime = 0;
      } catch (e) {}
      currentAudio = null;
    }
    if (soundEnabled) {
      initAudioContext();
      playSynthSfx('combo');
    }
  }

  function restartCurrentGame() {
    closeModals();
    startNewGame();
  }

  function startNewGame() {
    gameSessionId++;
    applyBoardConfig();
    closeModals();
    isGameOver = false;
    isActionLocked = false;
    playerColor = null;
    opponentColor = null;
    currentTurn = (playType === 'single') ? 'player' : 'p1';
    selectedPos = null;
    validTargets = [];
    comboActive = false;
    comboPos = null;
    comboCount = 0;
    showComboBanner(false);
    consecutiveNoCapture = 0;
    deadPieces = { red: [], black: [] };
    dadComboPlan = [];
    turnHistoryHashes = {};

    createShuffledBoard();
    updateUIHeader();
    renderBoard();
    renderGraveyards();

    const modeName = (ruleMode === 'lianqi') ? '🔥 連棋模式 (連吃版)' : '🎯 傳統暗棋 (一步版)';
    const cfg = BOARD_CONFIGS[boardSizeMode] || BOARD_CONFIGS.small_4x8;
    const oppTip = (playType === 'single' && OPPONENT_PROFILES[opponentKey]?.tip)
      ? `｜${OPPONENT_PROFILES[opponentKey].tip}`
      : '';
    updateStatusTip(`🎲 ${modeName} [${cfg.shortLabel}] 開始！請翻開暗棋決定陣營${oppTip}`);
    showScreen('screen-game');
  }

  // --- 洗牌與動態棋盤鋪設 (支援 4x8 / 6x8留空 / 8x8雙副) ---
  function createShuffledBoard() {
    const piecesPool = [];
    ['red', 'black'].forEach(c => {
      ACTIVE_PIECE_DEFS[c].forEach(pDef => {
        for (let i = 0; i < pDef.count; i++) {
          piecesPool.push({
            id: `${c}_${pDef.name}_${i}`,
            color: c,
            name: pDef.name,
            rank: pDef.rank,
            isCannon: pDef.isCannon
          });
        }
      });
    });

    const totalCells = ROWS * COLS;
    while (piecesPool.length < totalCells) {
      piecesPool.push(null); // 6x8 留空格：隨機散佈 16 個空格
    }

    // Fisher-Yates 洗牌
    for (let i = piecesPool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [piecesPool[i], piecesPool[j]] = [piecesPool[j], piecesPool[i]];
    }

    board = [];
    let idx = 0;
    for (let r = 0; r < ROWS; r++) {
      const row = [];
      for (let c = 0; c < COLS; c++) {
        const p = piecesPool[idx++];
        row.push({
          r,
          c,
          revealed: p === null,
          piece: p
        });
      }
      board.push(row);
    }
  }

  // --- 核心吃子與走法判定 ---
  function canCapture(attacker, defender) {
    if (!attacker || !defender) return false;
    if (attacker.color === defender.color) return false;

    // 核心規則：士/仕不能吃將/帥！
    if (attacker.rank === 6 && defender.rank === 7) {
      return false;
    }

    // 核心規則：卒可吃帥、兵可吃將！
    if (attacker.rank === 1 && defender.rank === 7) {
      return true;
    }

    // 帥將不能吃兵卒
    if (attacker.rank === 7 && defender.rank === 1) {
      return false;
    }

    // 同階互吃！
    if (attacker.rank === defender.rank) {
      return true;
    }

    // 高階吃低階
    return attacker.rank > defender.rank;
  }

  function getLegalActionsForPiece(r, c) {
    const cell = board[r][c];
    if (!cell || !cell.revealed || !cell.piece) return [];
    const p = cell.piece;
    const actions = [];
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];

    if (!p.isCannon) {
      // 1. 普通棋子（將士象車馬兵）
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS) {
          const targetCell = board[nr][nc];
          if (!targetCell.piece) {
            if (!comboActive) {
              actions.push({ r: nr, c: nc, type: 'move' });
            }
          } else if (targetCell.revealed) {
            if (targetCell.piece.color !== p.color && canCapture(p, targetCell.piece)) {
              actions.push({ r: nr, c: nc, type: 'capture' });
            }
          } else {
            // 未翻開暗棋！連棋模式下普通棋子可相鄰「盲吃/衝暗棋」！
            if (ruleMode === 'lianqi') {
              actions.push({ r: nr, c: nc, type: 'blind_capture' });
            }
          }
        }
      }
    } else {
      // 2. 炮 (包)
      if (!comboActive) {
        for (const [dr, dc] of dirs) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS) {
            if (!board[nr][nc].piece) {
              actions.push({ r: nr, c: nc, type: 'move' });
            }
          }
        }
      }

      // 跳吃判定
      for (const [dr, dc] of dirs) {
        let pieceCount = 0;
        let step = 1;
        while (true) {
          const nr = r + dr * step;
          const nc = c + dc * step;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) break;

          const currCell = board[nr][nc];
          if (currCell.piece) {
            pieceCount++;
            if (pieceCount === 2) {
              if (currCell.revealed) {
                if (currCell.piece.color !== p.color) {
                  actions.push({ r: nr, c: nc, type: 'capture' });
                }
              } else {
                // 連棋模式下：炮可隔一子跳吃未翻開暗棋！傳統暗棋模式下不可跳吃暗棋
                if (ruleMode === 'lianqi') {
                  actions.push({ r: nr, c: nc, type: 'cannon_unrevealed' });
                }
              }
              break;
            }
          }
          step++;
        }
      }
    }

    return actions;
  }

  function hasAnyLegalAction(color) {
    if (!color) return true;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (!board[r][c].revealed && board[r][c].piece) return true;
      }
    }
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = board[r][c];
        if (cell.revealed && cell.piece && cell.piece.color === color) {
          const acts = getLegalActionsForPiece(r, c);
          if (acts.length > 0) return true;
        }
      }
    }
    return false;
  }

  // --- 點擊處理 ---
  function onCellClicked(r, c) {
    if (isGameOver || isActionLocked) return;
    initAudioContext();

    if (playType === 'single' && currentTurn === 'opponent') return;

    const cell = board[r][c];

    // 連吃進行中
    if (comboActive) {
      // 點擊自身棋子 -> 主動結束連吃
      if (comboPos && comboPos.r === r && comboPos.c === c) {
        updateStatusTip('✨ 結束連吃！換對方行動。');
        finishCombo();
        return;
      }

      // 點擊合法可吃目標（包含明吃、盲吃暗棋、炮跳吃） -> 繼續連吃！
      const match = validTargets.find(t => t.r === r && t.c === c && (t.type === 'capture' || t.type === 'blind_capture' || t.type === 'cannon_unrevealed'));
      if (match) {
        executeCaptureOrMove(comboPos.r, comboPos.c, match);
      } else {
        // 點擊到其他無效位置時：不中斷連吃，給予溫馨提示防誤觸
        const currPiece = board[comboPos.r][comboPos.c].piece;
        const pName = currPiece ? currPiece.name : '棋子';
        updateStatusTip(`🔥 連吃進行中！請點選周圍紅框 ⚔️ 敵棋或暗棋讓【${pName}】繼續連吃，或點自身/「完成連吃」結束！`);
      }
      return;
    }

    // 點擊暗棋
    if (!cell.revealed && cell.piece) {
      if (selectedPos) {
        const blindMatch = validTargets.find(t => t.r === r && t.c === c && (t.type === 'blind_capture' || t.type === 'cannon_unrevealed'));
        if (blindMatch) {
          executeCaptureOrMove(selectedPos.r, selectedPos.c, blindMatch);
          return;
        }
      }
      executeFlip(r, c);
      return;
    }

    // 點擊已翻開棋子
    const activeColor = getCurrentTurnColor();

    if (selectedPos) {
      const matchAction = validTargets.find(t => t.r === r && t.c === c);
      if (matchAction) {
        executeCaptureOrMove(selectedPos.r, selectedPos.c, matchAction);
        return;
      }
    }

    // 選取自己的棋子（支援再次點擊取消選取）
    if (cell.piece && cell.piece.color === activeColor) {
      if (selectedPos && selectedPos.r === r && selectedPos.c === c) {
        selectedPos = null;
        validTargets = [];
        renderBoard();
        updateStatusTip(`已取消選取。請點擊任意暗棋翻開，或點選棋子移動！`);
        return;
      }

      selectedPos = { r, c };
      validTargets = getLegalActionsForPiece(r, c);
      playSynthSfx('move');
      renderBoard();

      if (validTargets.length === 0) {
        updateStatusTip(`【${cell.piece.name}】周圍暫無可移動或可吃子的目標！`);
      } else {
        const hasBlind = validTargets.some(t => t.type === 'blind_capture');
        if (hasBlind) {
          updateStatusTip(`已選取【${cell.piece.name}】，可移動、吃明棋，或直接衝暗棋盲吃！`);
        } else {
          updateStatusTip(`已選取【${cell.piece.name}】，請點擊綠點移動或紅框吃子！`);
        }
      }
      return;
    }

    selectedPos = null;
    validTargets = [];
    renderBoard();
  }

  // --- 動作執行 ---
  function executeFlip(r, c) {
    const cell = board[r][c];
    cell.revealed = true;
    cell.revealing = true;
    selectedPos = null;
    validTargets = [];
    consecutiveNoCapture = 0;
    playSynthSfx('flip');

    if (currentTurn === 'player' || currentTurn === 'p1') {
      currentMatchMoves++;
    }

    if (playerColor === null) {
      playerColor = cell.piece.color;
      opponentColor = (playerColor === 'red') ? 'black' : 'red';
    }

    updateUIHeader();
    renderBoard();
    updateStatusTip(`✨ 翻開了！這是一顆【${cell.piece.color === 'red' ? '紅' : '黑'}・${cell.piece.name}】！`);
    
    setTimeout(() => {
      cell.revealing = false;
    }, 600);

    endTurn();
  }

  function executeCaptureOrMove(fromR, fromC, action) {
    const fromCell = board[fromR][fromC];
    const toCell = board[action.r][action.c];
    const attacker = fromCell.piece;

    selectedPos = null;
    validTargets = [];

    if (currentTurn === 'player' || currentTurn === 'p1') {
      currentMatchMoves++;
    }

    if (action.type === 'move') {
      toCell.piece = attacker;
      toCell.revealed = true;
      fromCell.piece = null;
      consecutiveNoCapture++;
      playSynthSfx('move');
      renderBoard();
      updateStatusTip(`走子：${attacker.name} 移動至新位置。`);

      const drawLimit = (BOARD_CONFIGS[boardSizeMode] && BOARD_CONFIGS[boardSizeMode].drawNoCaptureLimit) || 100;
      if (consecutiveNoCapture >= drawLimit) {
        triggerGameOver('draw', `雙方連續 ${drawLimit} 回合未發生吃子，依規則判定和棋！`);
        return;
      }

      endTurn();
      return;
    }

    // 盲吃 / 衝暗棋 (先播放揭曉翻牌動畫，看清棋子後再執行吃子)
    if (action.type === 'blind_capture') {
      isActionLocked = true;
      toCell.revealed = true;
      toCell.revealing = true;
      const targetPiece = toCell.piece;
      consecutiveNoCapture = 0;
      playSynthSfx('flip');
      renderBoard();

      updateStatusTip(`✨ 衝暗棋揭曉！翻出了【${targetPiece.color === 'red' ? '紅' : '黑'}・${targetPiece.name}】！`);

      const blindSid = gameSessionId;
      setTimeout(() => {
        if (blindSid !== gameSessionId) return; // 舊局回呼失效
        toCell.revealing = false;

        // 檢查是否為敵方棋子且可吃
        if (targetPiece.color !== attacker.color && canCapture(attacker, targetPiece)) {
          deadPieces[targetPiece.color].push(targetPiece.name);
          toCell.piece = attacker;
          fromCell.piece = null;
          playSynthSfx('capture');

          if (attacker.rank === 1 && targetPiece.rank === 7) {
            updateStatusTip(`💥 太神啦！【${attacker.name}】衝暗棋翻出大帥【${targetPiece.name}】並成功吃下！小卒立大功！`);
          } else if (attacker.rank === targetPiece.rank) {
            updateStatusTip(`⚔️ 衝暗棋同階互吃！【${attacker.name}】翻出並拼掉了【${targetPiece.color === 'red' ? '紅' : '黑'}・${targetPiece.name}】！`);
          } else {
            updateStatusTip(`⚔️ 盲吃成功！【${attacker.name}】衝暗棋翻出並吃掉了【${targetPiece.color === 'red' ? '紅' : '黑'}・${targetPiece.name}】！`);
          }
          isActionLocked = false;
          checkComboOrEndTurn(action.r, action.c);
        } else if (targetPiece.color === attacker.color) {
          // 翻出同陣營友軍 -> 揭曉成功，但不能吃，結束連吃
          updateStatusTip(`🛡️ 衝暗棋翻出自己人的【${targetPiece.color === 'red' ? '紅' : '黑'}・${targetPiece.name}】！無法吃子，揭曉成功，換對方行動。`);
          isActionLocked = false;
          endFailedBlindAttack();
        } else {
          // 翻出敵方但吃不下 (例如士翻出帥、或馬翻出車、或帥翻出兵)
          updateStatusTip(`⚠️ 衝暗棋翻出比自己大的【${targetPiece.color === 'red' ? '紅' : '黑'}・${targetPiece.name}】！【${attacker.name}】吃不下，揭曉成功，換對方行動。`);
          isActionLocked = false;
          endFailedBlindAttack();
        }
      }, 700);

      return;
    }

    // 炮跳打暗棋 (先翻開揭曉動畫，再判定擊殺或友軍返回)
    if (action.type === 'cannon_unrevealed') {
      isActionLocked = true;
      toCell.revealed = true;
      toCell.revealing = true;
      const targetPiece = toCell.piece;
      consecutiveNoCapture = 0;
      playSynthSfx('flip');
      renderBoard();

      updateStatusTip(`💥 炮翻山跳向暗棋！翻出了【${targetPiece.color === 'red' ? '紅' : '黑'}・${targetPiece.name}】！`);

      const cannonSid = gameSessionId;
      setTimeout(() => {
        if (cannonSid !== gameSessionId) return; // 舊局回呼失效
        toCell.revealing = false;

        if (targetPiece.color !== attacker.color) {
          deadPieces[targetPiece.color].push(targetPiece.name);
          toCell.piece = attacker;
          fromCell.piece = null;
          playSynthSfx('capture');
          updateStatusTip(`💥 炮翻山跳吃！成功擊殺敵方【${targetPiece.color === 'red' ? '紅' : '黑'}・${targetPiece.name}】！`);
          isActionLocked = false;
          checkComboOrEndTurn(action.r, action.c);
        } else {
          updateStatusTip(`🛡️ 炮跳過去揭曉發現是自己人的【${targetPiece.name}】！無法吃子，揭曉成功，炮返回原位。`);
          isActionLocked = false;
          endFailedBlindAttack();
        }
      }, 700);

      return;
    }

    // 一般明吃
    if (action.type === 'capture') {
      const captured = toCell.piece;
      deadPieces[captured.color].push(captured.name);
      toCell.piece = attacker;
      fromCell.piece = null;
      consecutiveNoCapture = 0;
      playSynthSfx('capture');

      if (attacker.rank === 1 && captured.rank === 7) {
        updateStatusTip(`🌟 太神啦！【${attacker.name}】成功吃了大將【${captured.name}】！小卒立大功！`);
      } else if (attacker.rank === captured.rank) {
        updateStatusTip(`⚔️ 同階互吃！【${attacker.name}】拼掉了對方的【${captured.name}】！`);
      } else {
        updateStatusTip(`⚔️ 吃子！【${attacker.name}】吃掉了【${captured.name}】！`);
      }

      checkComboOrEndTurn(action.r, action.c);
    }
  }

  // --- 連吃檢查（依據玩法模式） ---
  function checkComboOrEndTurn(newR, newC) {
    renderBoard();
    renderGraveyards();

    if (checkGameOverCondition()) return;

    // 若為傳統暗棋模式：吃子後「嚴格不連吃」，直接換手
    if (ruleMode === 'banqi') {
      endTurn();
      return;
    }

    // 連棋模式：檢查是否能連吃（包含周圍已翻開可吃敵棋、未翻開暗棋、以及炮跳吃）
    comboActive = true;
    const nextActions = getLegalActionsForPiece(newR, newC);
    const capturableTargets = nextActions.filter(a => a.type === 'capture' || a.type === 'blind_capture' || a.type === 'cannon_unrevealed');

    if (capturableTargets.length > 0) {
      comboCount++;
      currentMatchMaxCombo = Math.max(currentMatchMaxCombo, comboCount);
      comboPos = { r: newR, c: newC };
      validTargets = capturableTargets;
      selectedPos = { r: newR, c: newC };

      playSynthSfx('combo');
      showComboBanner(true, comboCount);
      renderBoard();

      if (playType === 'single' && currentTurn === 'opponent') {
        const comboSid = gameSessionId;
        setTimeout(() => { if (comboSid === gameSessionId && !isGameOver) executeAiComboMove(); }, 750);
      } else {
        const currPiece = board[newR][newC].piece;
        const pName = currPiece ? currPiece.name : '棋子';
        updateStatusTip(`🔥 連吃 COMBO x${comboCount + 1}！【${pName}】可繼續吃周圍敵棋或衝暗棋，或點選自身/按鈕結束！`);
      }
    } else {
      finishCombo();
    }
  }

  function endFailedBlindAttack() {
    if (comboActive) {
      finishCombo();
    } else {
      selectedPos = null;
      validTargets = [];
      renderBoard();
      renderGraveyards();
      endTurn();
    }
  }

  function finishCombo() {
    if (isActionLocked || !comboActive) return;
    comboActive = false;
    comboPos = null;
    comboCount = 0;
    selectedPos = null;
    validTargets = [];
    showComboBanner(false);
    renderBoard();
    endTurn();
  }

  function showComboBanner(show, count = 1) {
    const banner = document.getElementById('combo-banner');
    const text = document.getElementById('combo-text');
    if (!banner) return;
    if (show) {
      banner.classList.add('visible');
      if (text) text.textContent = `🔥 連吃 COMBO x${count + 1}！可連續吃相鄰敵棋！`;
    } else {
      banner.classList.remove('visible');
    }
  }

  // --- 回合換手與困斃判定 ---
  function endTurn() {
    selectedPos = null;
    validTargets = [];
    comboActive = false;
    comboPos = null;
    showComboBanner(false);

    if (checkGameOverCondition()) return;

    if (typeof DadEngine !== 'undefined' && typeof DadEngine.computeHash === 'function' && playerColor && opponentColor) {
      try {
        const h = DadEngine.computeHash(buildPublicSnapshotForDad());
        turnHistoryHashes[h] = (turnHistoryHashes[h] || 0) + 1;
      } catch (e) {}
    }

    if (playType === 'single') {
      currentTurn = (currentTurn === 'player') ? 'opponent' : 'player';
    } else {
      currentTurn = (currentTurn === 'p1') ? 'p2' : 'p1';
    }

    updateUIHeader();
    renderBoard();

    // 困斃判定
    const nextTurnColor = getCurrentTurnColor();
    if (nextTurnColor && !hasAnyLegalAction(nextTurnColor)) {
      if (playType === 'single') {
        if (currentTurn === 'opponent') {
          triggerGameOver('player', '對手已無暗棋可翻且無棋可走（困斃）！你獲勝了！');
        } else {
          triggerGameOver('opponent', '你已無暗棋可翻且無棋可走（困斃）！');
        }
      } else {
        const winner = (currentTurn === 'p1') ? 'p2' : 'p1';
        triggerGameOver(winner, '對手已無棋可走（困斃）！');
      }
      return;
    }

    // 單人模式電腦回合
    if (playType === 'single' && currentTurn === 'opponent') {
      updateStatusTip(`🤔 ${OPPONENT_PROFILES[opponentKey].name} 正在思考中...`);
      const aiSid = gameSessionId;
      setTimeout(() => { if (aiSid === gameSessionId && !isGameOver) executeAiTurn(); }, 650);
    }
  }

  function getCurrentTurnColor() {
    if (playerColor === null) return null;
    if (playType === 'single') {
      return (currentTurn === 'player') ? playerColor : opponentColor;
    } else {
      return (currentTurn === 'p1') ? playerColor : opponentColor;
    }
  }

  // --- 棋子價值評估輔助 ---
  function getPieceRankValue(piece) {
    if (!piece) return 0;
    if (piece.isCannon) return 38;
    switch (piece.rank) {
      case 7: return 100; // 將/帥
      case 6: return 50;  // 士/仕
      case 5: return 32;  // 象/相
      case 4: return 45;  // 車/俥
      case 3: return 28;  // 馬/傌
      case 1: return 16;  // 卒/兵
      default: return 20;
    }
  }

  // 檢查某座標 (r, c) 若放置指定棋子，是否正受敵方明棋直接威脅（支援快照模擬盤驗證）
  function isSquareThreatenedByEnemy(r, c, attackerColor, rank, isCannon, targetBoard = board) {
    const enemyColor = (attackerColor === 'red') ? 'black' : 'red';
    const fakePiece = { color: attackerColor, rank: rank, isCannon: isCannon };

    // 檢查相鄰 4 格敵方普通棋子
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dr, dc] of dirs) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS) {
        const cell = targetBoard[nr][nc];
        if (cell.revealed && cell.piece && cell.piece.color === enemyColor && !cell.piece.isCannon) {
          if (canCapture(cell.piece, fakePiece)) {
            return { threatened: true, attackerPiece: cell.piece, fromR: nr, fromC: nc };
          }
        }
      }
    }

    // 檢查敵方炮翻山跳吃威脅 (沿橫向、直向搜尋跳板)
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const cell = targetBoard[row][col];
        if (cell.revealed && cell.piece && cell.piece.color === enemyColor && cell.piece.isCannon) {
          if (row === r || col === c) {
            let screenCount = 0;
            if (row === r) {
              const minC = Math.min(col, c);
              const maxC = Math.max(col, c);
              for (let scanC = minC + 1; scanC < maxC; scanC++) {
                if (targetBoard[r][scanC].piece) screenCount++;
              }
            } else {
              const minR = Math.min(row, r);
              const maxR = Math.max(row, r);
              for (let scanR = minR + 1; scanR < maxR; scanR++) {
                if (targetBoard[scanR][c].piece) screenCount++;
              }
            }
            if (screenCount === 1) {
              return { threatened: true, attackerPiece: cell.piece, fromR: row, fromC: col };
            }
          }
        }
      }
    }

    return { threatened: false };
  }

  // ─── 棋盤快照與走步模擬輔助工具（模組層級，供 executeAiTurn 與 executeAiComboMove 共享） ───
  function copyBoardSnap(sourceBoard = board) {
    const snap = [];
    for (let r = 0; r < ROWS; r++) {
      snap[r] = [];
      for (let c = 0; c < COLS; c++) {
        const cell = sourceBoard[r][c];
        snap[r][c] = { revealed: cell.revealed, piece: cell.piece ? { ...cell.piece } : null };
      }
    }
    return snap;
  }

  function applyMoveOnSnap(snap, fromR, fromC, toR, toC) {
    const piece = snap[fromR][fromC].piece;
    snap[toR][toC].piece = piece;
    snap[toR][toC].revealed = true;
    snap[fromR][fromC].piece = null;
  }

  // 模擬：AI 走步後，玩家在該盤面能反擊吃到的最高價值（全盤搜尋，防止任何失誤或掛棋）
  function bestOpponentResponseOnSnap(snap, pColor = playerColor) {
    if (!pColor) return 0;
    let best = 0;
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = snap[r][c];
        if (!cell.revealed || !cell.piece || cell.piece.color !== pColor) continue;
        const p = cell.piece;

        // 普通棋子相鄰吃子
        if (!p.isCannon) {
          for (const [dr, dc] of dirs) {
            const nr = r + dr, nc = c + dc;
            if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
            const tgt = snap[nr][nc];
            if (tgt.revealed && tgt.piece && tgt.piece.color !== pColor && canCapture(p, tgt.piece)) {
              best = Math.max(best, getPieceRankValue(tgt.piece));
            }
          }
        } else {
          // 炮隔子跳吃
          for (const [dr, dc] of dirs) {
            let step = 1, cnt = 0;
            while (true) {
              const nr = r + dr * step, nc = c + dc * step;
              if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) break;
              const t = snap[nr][nc];
              if (t.piece) {
                cnt++;
                if (cnt === 2) {
                  if (t.revealed && t.piece.color !== pColor) {
                    best = Math.max(best, getPieceRankValue(t.piece));
                  }
                  break;
                }
              }
              step++;
            }
          }
        }
      }
    }
    return best;
  }

  // 模擬：連棋模式下，玩家反擊吃子後若還能接續第 2 步連吃，計入 2-ply 連殺反擊懲罰（Level 4 專用）
  function bestOpponentResponseWithComboOnSnap(snap, pColor = playerColor) {
    if (!pColor) return 0;
    if (ruleMode !== 'lianqi') return bestOpponentResponseOnSnap(snap, pColor);

    let best = 0;
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];

    function maxImmediateFollowUp(s, r0, c0, p) {
      let follow = 0;
      if (!p.isCannon) {
        for (const [dr, dc] of dirs) {
          const nr = r0 + dr, nc = c0 + dc;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
          const tc = s[nr][nc];
          if (tc.revealed && tc.piece && tc.piece.color !== pColor && canCapture(p, tc.piece)) {
            follow = Math.max(follow, getPieceRankValue(tc.piece));
          }
        }
      } else {
        for (const [dr, dc] of dirs) {
          let step = 1, cnt = 0;
          while (true) {
            const nr = r0 + dr * step, nc = c0 + dc * step;
            if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) break;
            const tc = s[nr][nc];
            if (tc.piece) {
              cnt++;
              if (cnt === 2) {
                if (tc.revealed && tc.piece.color !== pColor) {
                  follow = Math.max(follow, getPieceRankValue(tc.piece));
                }
                break;
              }
            }
            step++;
          }
        }
      }
      return follow;
    }

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = snap[r][c];
        if (!cell.revealed || !cell.piece || cell.piece.color !== pColor) continue;
        const p = cell.piece;

        if (!p.isCannon) {
          for (const [dr, dc] of dirs) {
            const nr = r + dr, nc = c + dc;
            if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
            const tgt = snap[nr][nc];
            if (tgt.revealed && tgt.piece && tgt.piece.color !== pColor && canCapture(p, tgt.piece)) {
              const firstVal = getPieceRankValue(tgt.piece);
              const nextSnap = copyBoardSnap(snap);
              applyMoveOnSnap(nextSnap, r, c, nr, nc);
              const followVal = maxImmediateFollowUp(nextSnap, nr, nc, p) * 0.75;
              best = Math.max(best, firstVal + followVal);
            }
          }
        } else {
          for (const [dr, dc] of dirs) {
            let step = 1, cnt = 0;
            while (true) {
              const nr = r + dr * step, nc = c + dc * step;
              if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) break;
              const t = snap[nr][nc];
              if (t.piece) {
                cnt++;
                if (cnt === 2) {
                  if (t.revealed && t.piece.color !== pColor) {
                    const firstVal = getPieceRankValue(t.piece);
                    const nextSnap = copyBoardSnap(snap);
                    applyMoveOnSnap(nextSnap, r, c, nr, nc);
                    const followVal = maxImmediateFollowUp(nextSnap, nr, nc, p) * 0.75;
                    best = Math.max(best, firstVal + followVal);
                  }
                  break;
                }
              }
              step++;
            }
          }
        }
      }
    }
    return best;
  }

  // ─── Level 4 專用：殘局必勝追殺引擎（縮短與敵方主力棋的距離，杜絕繞圈和棋） ───
  function calcEndgameChaseBonus(fromR, fromC, toR, toC, piece, unrevealedCount, aiVal, pVal, targetBoard = board, pColor = playerColor) {
    if (unrevealedCount > 4 || !pColor || aiVal <= pVal) return 0;
    let bonus = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = targetBoard[r][c];
        if (cell.revealed && cell.piece && cell.piece.color === pColor && canCapture(piece, cell.piece)) {
          const oldDist = Math.abs(fromR - r) + Math.abs(fromC - c);
          const newDist = Math.abs(toR - r) + Math.abs(toC - c);
          if (newDist < oldDist) {
            bonus += 16 + Math.min(24, getPieceRankValue(cell.piece) * 0.3);
          }
        }
      }
    }
    return bonus;
  }

  // ─── 檢查 AI 是否能在走完某步後，形成下一步的連吃或多重威脅（叉殺） ───
  function countForkThreats(toR, toC, piece, targetBoard = board, aiColor = opponentColor) {
    let threats = 0;
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    dirs.forEach(([dr, dc]) => {
      const nr = toR + dr;
      const nc = toC + dc;
      if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS) {
        const adj = targetBoard[nr][nc];
        if (adj.revealed && adj.piece && adj.piece.color !== aiColor) {
          if (canCapture(piece, adj.piece)) threats++;
        } else if (!adj.revealed && adj.piece) {
          threats += 0.35; // 未翻開暗棋視為潛在威脅目標
        }
      }
    });

    // 炮的長程威脅額外加成
    if (piece.isCannon) {
      dirs.forEach(([dr, dc]) => {
        let step = 1, screenCount = 0;
        while (true) {
          const nr = toR + dr * step;
          const nc = toC + dc * step;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) break;
          const c2 = targetBoard[nr][nc];
          if (c2.piece) {
            screenCount++;
            if (screenCount === 2 && c2.piece.color !== aiColor) {
              threats += 1.5;
              break;
            }
            if (screenCount >= 2) break;
          }
          step++;
        }
      });
    }
    return threats;
  }

  // ─── 炮是否在該位置形成「跳吃線」（砲台已架好） ───
  function calcCannonBatteryBonus(toR, toC, piece, targetBoard = board, aiColor = opponentColor) {
    if (!piece.isCannon) return 0;
    let bonus = 0;
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dr, dc] of dirs) {
      let step = 1, cnt = 0;
      while (true) {
        const nr = toR + dr * step, nc = toC + dc * step;
        if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) break;
        const t = targetBoard[nr][nc];
        if (t.piece) {
          cnt++;
          if (cnt === 2) {
            bonus += (t.revealed && t.piece.color !== aiColor) ? 80 : 40;
            break;
          }
        }
        step++;
      }
    }
    return bonus;
  }

  // ─── Level 4 專用：架炮台跳板（移動友方普通棋子作為 AI 炮的跳板） ───
  function calcScreenSetupBonus(toR, toC, targetBoard = board, aiColor = opponentColor, pColor = playerColor) {
    if (!pColor) return 0;
    let bonus = 0;
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dr, dc] of dirs) {
      for (let step = 1; step < 8; step++) {
        const cr = toR - dr * step, cc = toC - dc * step;
        if (cr < 0 || cr >= ROWS || cc < 0 || cc >= COLS) break;
        const cCell = targetBoard[cr][cc];
        if (cCell.piece) {
          if (cCell.revealed && cCell.piece.color === aiColor && cCell.piece.isCannon) {
            // 找到後方的友方炮，再看前方是否有敵方目標
            for (let fStep = 1; fStep < 8; fStep++) {
              const tr = toR + dr * fStep, tc = toC + dc * fStep;
              if (tr < 0 || tr >= ROWS || tc < 0 || tc >= COLS) break;
              const tCell = targetBoard[tr][tc];
              if (tCell.piece) {
                if (tCell.revealed && tCell.piece.color === pColor) {
                  bonus += 55; // 成功架設砲台跳板！
                }
                break;
              }
            }
          }
          break;
        }
      }
    }
    return bonus;
  }

  // ─── Level 4 專用：獵殺與圍剿玩家高價值棋子 (Alpha Hunter) ───
  function calcHuntingBonus(toR, toC, piece, targetBoard = board, pColor = playerColor) {
    if (!pColor) return 0;
    let bonus = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = targetBoard[r][c];
        if (cell.revealed && cell.piece && cell.piece.color === pColor && cell.piece.rank >= 4) {
          if (canCapture(piece, cell.piece)) {
            const dist = Math.abs(toR - r) + Math.abs(toC - c);
            bonus += Math.max(0, 6 - dist) * 12; // 逼近玩家大棋，壓制其活動空間
          }
        }
      }
    }
    return bonus;
  }

  // ─── Level 4 專用：小卒威脅防禦與大將獵殺模型 (Anti-Pawn Defense & Pawn Assassin) ───
  function calcPawnThreatBonus(toR, toC, piece, targetBoard = board, aiColor = opponentColor, pColor = playerColor) {
    if (!pColor) return 0;
    let bonus = 0;

    // 1. 如果自己是帥/將 (rank 7)：嚴防玩家小兵接近！
    if (piece.rank === 7) {
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const cell = targetBoard[r][c];
          if (cell.revealed && cell.piece && cell.piece.color === pColor && cell.piece.rank === 1) {
            const dist = Math.abs(toR - r) + Math.abs(toC - c);
            if (dist === 1) {
              bonus -= 180; // 絕對不要主動貼近敵方小兵！
            } else if (dist === 2) {
              bonus -= 70;  // 警戒距離
            } else {
              bonus += 25;  // 遠離小兵
            }
          }
        }
      }
    }

    // 2. 如果自己是兵/卒 (rank 1)：主動尋獵玩家帥/將！
    if (piece.rank === 1) {
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const cell = targetBoard[r][c];
          if (cell.revealed && cell.piece && cell.piece.color === pColor && cell.piece.rank === 7) {
            const dist = Math.abs(toR - r) + Math.abs(toC - c);
            bonus += Math.max(0, 5 - dist) * 28; // 步步緊逼敵方大帥！
          }
        }
      }
    }

    return bonus;
  }

  // ─── 動態算牌引擎：盤點未揭曉暗棋池分佈（支援單副 32 子與雙副 64 子） ───
  function getUnrevealedPieceDistribution() {
    const counts = { red: {}, black: {} };
    ACTIVE_PIECE_DEFS.red.forEach(p => { counts.red[p.name] = { count: p.count, rank: p.rank, isCannon: p.isCannon, color: 'red' }; });
    ACTIVE_PIECE_DEFS.black.forEach(p => { counts.black[p.name] = { count: p.count, rank: p.rank, isCannon: p.isCannon, color: 'black' }; });

    // 扣除盤面已翻開棋子
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = board[r][c];
        if (cell.revealed && cell.piece) {
          const col = cell.piece.color;
          const name = cell.piece.name;
          if (counts[col] && counts[col][name]) {
            counts[col][name].count = Math.max(0, counts[col][name].count - 1);
          }
        }
      }
    }

    // 扣除已陣亡棋子
    for (const color of ['red', 'black']) {
      if (deadPieces[color]) {
        deadPieces[color].forEach(name => {
          if (counts[color] && counts[color][name]) {
            counts[color][name].count = Math.max(0, counts[color][name].count - 1);
          }
        });
      }
    }

    const remaining = [];
    for (const color of ['red', 'black']) {
      for (const name in counts[color]) {
        const item = counts[color][name];
        for (let i = 0; i < item.count; i++) {
          remaining.push({ name, color: item.color, rank: item.rank, isCannon: item.isCannon });
        }
      }
    }
    return remaining;
  }

  // ─── 盲吃期望值計算（Expectiminimax Probability Model） ───
  function getBlindCaptureExpectancy(attackerPiece, targetR, targetC, isCannonJump = false) {
    const remaining = getUnrevealedPieceDistribution();
    if (remaining.length === 0) return 0;

    const total = remaining.length;
    let expectedPayoff = 0;
    const enemyColor = (attackerPiece.color === 'red') ? 'black' : 'red';

    for (const p of remaining) {
      const pProb = 1 / total;
      if (isCannonJump) {
        if (p.color === enemyColor) {
          expectedPayoff += pProb * getPieceRankValue(p);
        } else {
          expectedPayoff += pProb * 0; // 友軍跳板彈回
        }
      } else {
        if (p.color === enemyColor) {
          if (canCapture(attackerPiece, p)) {
            expectedPayoff += pProb * getPieceRankValue(p);
          } else {
            // 吃不下：在敵軍身旁翻開，下回合受威脅
            const loss = canCapture(p, attackerPiece) ? getPieceRankValue(attackerPiece) : 0;
            expectedPayoff -= pProb * loss;
          }
        } else {
          expectedPayoff += pProb * 4; // 友軍揭曉偵察價值
        }
      }
    }

    return expectedPayoff;
  }

  function collectSnapCaptures(snap, curR, curC, curPiece) {
    const nextCaptures = [];
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    if (!curPiece.isCannon) {
      for (const [dr, dc] of dirs) {
        const nr = curR + dr, nc = curC + dc;
        if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS) {
          const tc = snap[nr][nc];
          if (tc.revealed && tc.piece && tc.piece.color !== curPiece.color && canCapture(curPiece, tc.piece)) {
            nextCaptures.push({ r: nr, c: nc, target: tc.piece });
          }
        }
      }
    } else {
      for (const [dr, dc] of dirs) {
        let step = 1, screens = 0;
        while (true) {
          const nr = curR + dr * step, nc = curC + dc * step;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) break;
          const tc = snap[nr][nc];
          if (tc.piece) {
            screens++;
            if (screens === 2) {
              if (tc.revealed && tc.piece.color !== curPiece.color) {
                nextCaptures.push({ r: nr, c: nc, target: tc.piece });
              }
              break;
            }
          }
          step++;
        }
      }
    }
    nextCaptures.sort((a, b) => getPieceRankValue(b.target) - getPieceRankValue(a.target));
    return nextCaptures;
  }

  // ─── 連棋多步模擬鏈引擎（連吃 Combo 深度前瞻 + Level 4 Top-2 轉折分支探索） ───
  function simulateComboChainValue(fromR, fromC, action, piece, aiLevel, maxDepth = 3) {
    if (ruleMode !== 'lianqi' || !action) return 0;
    const baseSnap = copyBoardSnap();
    applyMoveOnSnap(baseSnap, fromR, fromC, action.r, action.c);

    let firstGain = 0;
    const firstTarget = board[action.r][action.c].piece;
    if (firstTarget && board[action.r][action.c].revealed) {
      firstGain += getPieceRankValue(firstTarget);
    }

    function rolloutChain(snap, curR, curC, depth) {
      if (depth >= maxDepth) {
        const terminalThreat = isSquareThreatenedByEnemy(curR, curC, piece.color, piece.rank, piece.isCannon, snap);
        return terminalThreat.threatened ? -getPieceRankValue(piece) * 0.8 : 0;
      }

      const nextCaptures = collectSnapCaptures(snap, curR, curC, piece);
      if (nextCaptures.length === 0) {
        const terminalThreat = isSquareThreatenedByEnemy(curR, curC, piece.color, piece.rank, piece.isCannon, snap);
        return terminalThreat.threatened ? -getPieceRankValue(piece) * 0.8 : 0;
      }

      // Level 4 在第 1 層連吃時探索 Top-2 候選分支，發掘先吃小兵再轉折吃大車的連殺
      const branchLimit = (aiLevel === 4 && depth === 1) ? Math.min(2, nextCaptures.length) : 1;
      let bestBranchVal = null;

      for (let i = 0; i < branchLimit; i++) {
        const cand = nextCaptures[i];
        const branchSnap = branchLimit > 1 ? copyBoardSnap(snap) : snap;
        applyMoveOnSnap(branchSnap, curR, curC, cand.r, cand.c);
        const postThreat = isSquareThreatenedByEnemy(cand.r, cand.c, piece.color, piece.rank, piece.isCannon, branchSnap);
        const targetVal = getPieceRankValue(cand.target);
        const myVal = getPieceRankValue(piece);

        let branchGain;
        if (postThreat.threatened && targetVal < myVal) {
          // 智慧煞車：若繼續吃會送大棋，停在吃這步之前
          const stopThreat = isSquareThreatenedByEnemy(curR, curC, piece.color, piece.rank, piece.isCannon, snap);
          branchGain = stopThreat.threatened ? -myVal * 0.8 : 0;
        } else {
          branchGain = targetVal + rolloutChain(branchSnap, cand.r, cand.c, depth + 1);
        }

        if (bestBranchVal === null || branchGain > bestBranchVal) {
          bestBranchVal = branchGain;
        }
      }

      return bestBranchVal !== null ? bestBranchVal : 0;
    }

    return firstGain + rolloutChain(baseSnap, action.r, action.c, 1);
  }

  function buildPublicSnapshotForDad() {
    const publicBoard = [];
    for (let r = 0; r < ROWS; r++) {
      const row = [];
      for (let c = 0; c < COLS; c++) {
        const cell = board[r][c];
        if (cell.revealed && cell.piece) {
          row.push({ revealed: true, hasPiece: true, color: cell.piece.color, rank: cell.piece.rank });
        } else if (!cell.revealed && cell.piece) {
          // 公平性紅線：完全剝除未翻開棋子真實身分，絕不洩漏給 DadEngine
          row.push({ revealed: false, hasPiece: true });
        } else {
          row.push({ revealed: true, hasPiece: false });
        }
      }
      publicBoard.push(row);
    }

    const hiddenCounts = new Array(14).fill(0);
    const dist = getUnrevealedPieceDistribution();
    for (let i = 0; i < dist.length; i++) {
      const p = dist[i];
      const idx = (p.color === 'red') ? (p.rank - 1) : (6 + p.rank);
      if (idx >= 0 && idx < 14) hiddenCounts[idx]++;
    }

    return {
      rows: ROWS,
      cols: COLS,
      ruleMode,
      aiColor: opponentColor,
      playerColor,
      publicBoard,
      hiddenCounts,
      historyHashes: turnHistoryHashes
    };
  }

  // --- 電腦 AI 行動決策 (4 級智慧評估引擎) ---
  function executeAiTurn() {
    if (isGameOver || currentTurn !== 'opponent') return;

    const aiColor = opponentColor;
    const aiLevel = OPPONENT_PROFILES[opponentKey].level; // 1: Boy, 2: Girl, 3: Mother, 4: Father

    // === LEVEL 4 (Father / Dad) 優先分流至 Multi-ply Iterative Deepening DadEngine ===
    if (aiLevel === 4 && typeof DadEngine !== 'undefined' && aiColor) {
      try {
        dadComboPlan = [];
        const snapshot = buildPublicSnapshotForDad();
        const plan = DadEngine.chooseTurn(snapshot, { deadlineMs: 220 });
        if (plan) {
          if (plan.type === 'flip') {
            executeFlip(plan.r, plan.c);
            return;
          }
          const cell = board[plan.fromR] && board[plan.fromR][plan.fromC];
          if (cell && cell.revealed && cell.piece && cell.piece.color === aiColor) {
            const legal = getLegalActionsForPiece(plan.fromR, plan.fromC);
            const matched = legal.find(a => a.r === plan.action.r && a.c === plan.action.c && a.type === plan.action.type);
            if (matched) {
              dadComboPlan = Array.isArray(plan.comboPlan) ? plan.comboPlan.slice() : [];
              executeCaptureOrMove(plan.fromR, plan.fromC, matched);
              return;
            }
          }
        }
      } catch (err) {
        console.warn('DadEngine fallback to legacy Level 4:', err);
      }
    }

    // 收集所有未翻開的暗棋格子
    const unrevealedCells = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (!board[r][c].revealed && board[r][c].piece) {
          unrevealedCells.push({ r, c });
        }
      }
    }

    // 收集 AI 所有合法行動
    const allActions = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = board[r][c];
        if (cell.revealed && cell.piece && cell.piece.color === aiColor) {
          const acts = getLegalActionsForPiece(r, c);
          acts.forEach(a => {
            allActions.push({ fromR: r, fromC: c, action: a, piece: cell.piece });
          });
        }
      }
    }

    // 分類
    const captures = allActions.filter(x => x.action.type === 'capture');
    const blindCaptures = allActions.filter(x => x.action.type === 'blind_capture');
    const cannonUnrevealed = allActions.filter(x => x.action.type === 'cannon_unrevealed');
    const normalMoves = allActions.filter(x => x.action.type === 'move');

    // === LEVEL 1: Boy (Kevin) - 最弱 / 入門級 (100% 原版保留不動) ===
    if (aiLevel === 1) {
      if (unrevealedCells.length > 0 && Math.random() < 0.55) {
        const pick = unrevealedCells[Math.floor(Math.random() * unrevealedCells.length)];
        executeFlip(pick.r, pick.c);
        return;
      }
      if (captures.length > 0) {
        const pick = captures[Math.floor(Math.random() * captures.length)];
        executeCaptureOrMove(pick.fromR, pick.fromC, pick.action);
        return;
      }
      if (blindCaptures.length > 0 && Math.random() < 0.4) {
        const pick = blindCaptures[Math.floor(Math.random() * blindCaptures.length)];
        executeCaptureOrMove(pick.fromR, pick.fromC, pick.action);
        return;
      }
      if (normalMoves.length > 0 && Math.random() < 0.7) {
        const pick = normalMoves[Math.floor(Math.random() * normalMoves.length)];
        executeCaptureOrMove(pick.fromR, pick.fromC, pick.action);
        return;
      }
      if (unrevealedCells.length > 0) {
        const pick = unrevealedCells[Math.floor(Math.random() * unrevealedCells.length)];
        executeFlip(pick.r, pick.c);
        return;
      }
    }

    // === LEVEL 2: Girl (Anna) - 中等 / 進階級 (高階棋逃生 + 2-ply 連吃感知 + 防盲撞大棋) ===
    if (aiLevel === 2) {
      if (captures.length > 0) {
        const scoredCaptures = captures.map(c => {
          const targetPiece = board[c.action.r][c.action.c].piece;
          const targetVal = getPieceRankValue(targetPiece);
          const myVal = getPieceRankValue(c.piece);
          const currThreat = isSquareThreatenedByEnemy(c.fromR, c.fromC, aiColor, c.piece.rank, c.piece.isCannon);
          const postThreat = isSquareThreatenedByEnemy(c.action.r, c.action.c, aiColor, c.piece.rank, c.piece.isCannon);
          let score = targetVal * 2;
          if (currThreat.threatened) score += myVal * 1.2;
          if (ruleMode === 'lianqi') {
            score += simulateComboChainValue(c.fromR, c.fromC, c.action, c.piece, 2, 2) * 0.6;
          }
          if (postThreat.threatened && targetVal < myVal) {
            score -= 350; // 避免拿大將換小卒自殺
          }
          return { ...c, score };
        });

        scoredCaptures.sort((a, b) => b.score - a.score);
        if (scoredCaptures[0].score > 0) {
          executeCaptureOrMove(scoredCaptures[0].fromR, scoredCaptures[0].fromC, scoredCaptures[0].action);
          return;
        }
      }

      // 高價值棋子 (仕/相/車/炮/將帥) 被威脅時優先安全逃跑
      const threatenedHighPieces = allActions.filter(x =>
        (x.piece.rank >= 4 || x.piece.isCannon) &&
        isSquareThreatenedByEnemy(x.fromR, x.fromC, aiColor, x.piece.rank, x.piece.isCannon).threatened
      );
      if (threatenedHighPieces.length > 0 && Math.random() < 0.85) {
        const safeEscapes = threatenedHighPieces
          .filter(x => !isSquareThreatenedByEnemy(x.action.r, x.action.c, aiColor, x.piece.rank, x.piece.isCannon).threatened)
          .sort((a, b) => getPieceRankValue(b.piece) - getPieceRankValue(a.piece));
        if (safeEscapes.length > 0) {
          executeCaptureOrMove(safeEscapes[0].fromR, safeEscapes[0].fromC, safeEscapes[0].action);
          return;
        }
      }

      if (cannonUnrevealed.length > 0 && Math.random() < 0.65) {
        const safeCannon = cannonUnrevealed.filter(x => !isSquareThreatenedByEnemy(x.action.r, x.action.c, aiColor, x.piece.rank, true).threatened);
        const pool = safeCannon.length > 0 ? safeCannon : cannonUnrevealed;
        const pick = pool[Math.floor(Math.random() * pool.length)];
        executeCaptureOrMove(pick.fromR, pick.fromC, pick.action);
        return;
      }

      if (blindCaptures.length > 0 && Math.random() < 0.6) {
        const smartBlind = blindCaptures.filter(x =>
          x.piece.rank <= 3 &&
          !isSquareThreatenedByEnemy(x.action.r, x.action.c, aiColor, x.piece.rank, x.piece.isCannon).threatened
        );
        if (smartBlind.length > 0) {
          const pick = smartBlind[Math.floor(Math.random() * smartBlind.length)];
          executeCaptureOrMove(pick.fromR, pick.fromC, pick.action);
          return;
        }
      }

      if (unrevealedCells.length > 0 && Math.random() < 0.45) {
        const pick = unrevealedCells[Math.floor(Math.random() * unrevealedCells.length)];
        executeFlip(pick.r, pick.c);
        return;
      }

      if (normalMoves.length > 0) {
        const safeMoves = normalMoves.filter(x => !isSquareThreatenedByEnemy(x.action.r, x.action.c, aiColor, x.piece.rank, x.piece.isCannon).threatened);
        const pool = safeMoves.length > 0 ? safeMoves : normalMoves;
        const pick = pool[Math.floor(Math.random() * pool.length)];
        executeCaptureOrMove(pick.fromR, pick.fromC, pick.action);
        return;
      }

      if (unrevealedCells.length > 0) {
        const pick = unrevealedCells[Math.floor(Math.random() * unrevealedCells.length)];
        executeFlip(pick.r, pick.c);
        return;
      }
    }

    // === LEVEL 3 (Mother / 難) & LEVEL 4 (Father / 特級大師) 深度啟發評估 ===
    const evaluatedMoves = [];

    // 計算玩家可威脅到 AI 棋子的總危機分
    function calcTotalVulnerability() {
      let danger = 0;
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const cell = board[r][c];
          if (cell.revealed && cell.piece && cell.piece.color === aiColor) {
            const threat = isSquareThreatenedByEnemy(r, c, aiColor, cell.piece.rank, cell.piece.isCannon);
            if (threat.threatened) {
              danger += getPieceRankValue(cell.piece);
            }
          }
        }
      }
      return danger;
    }

    // 計算 AI / 玩家 棋子總兵力值
    function calcTotalAiPieceValue() {
      let total = 0;
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const cell = board[r][c];
          if (cell.revealed && cell.piece && cell.piece.color === aiColor) {
            total += getPieceRankValue(cell.piece);
          }
        }
      }
      return total;
    }

    function calcTotalPlayerPieceValue() {
      let total = 0;
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const cell = board[r][c];
          if (cell.revealed && cell.piece && cell.piece.color === playerColor) {
            total += getPieceRankValue(cell.piece);
          }
        }
      }
      return total;
    }

    const aiTotalVal = calcTotalAiPieceValue();
    const playerTotalVal = calcTotalPlayerPieceValue();
    const hasAdvantage = (aiTotalVal - playerTotalVal) > Math.round(TOTAL_MATERIAL * 0.034);

    function calcOpponentCounterPenalty(fromR, fromC, toR, toC, l4Weight = 2.8, l3Weight = 1.6) {
      const snap = copyBoardSnap();
      applyMoveOnSnap(snap, fromR, fromC, toR, toC);
      if (aiLevel === 4) {
        return bestOpponentResponseWithComboOnSnap(snap, playerColor) * l4Weight;
      }
      return bestOpponentResponseOnSnap(snap, playerColor) * l3Weight;
    }

    // (A) 評估吃子行動
    captures.forEach(item => {
      const targetPiece = board[item.action.r][item.action.c].piece;
      const targetVal = getPieceRankValue(targetPiece);
      const attackerVal = getPieceRankValue(item.piece);

      const postThreat = isSquareThreatenedByEnemy(item.action.r, item.action.c, aiColor, item.piece.rank, item.piece.isCannon);
      let score = 200 + targetVal * 3;

      if (postThreat.threatened) {
        const riskLoss = attackerVal;
        if (targetVal < riskLoss) {
          // 零虧本原則：嚴禁虧本交易
          score = (aiLevel === 4 ? -800 : -600);
        } else if (targetVal === riskLoss) {
          if (aiLevel === 4 && hasAdvantage) {
            score += 95; // Level 4 優勢殘局：換子簡化局面加速獲勝
          } else {
            score += (targetVal >= 45 ? 80 : -30);
          }
        } else {
          score += (targetVal - riskLoss) * (aiLevel === 4 ? 4.5 : 3.5);
        }
      } else {
        score += (aiLevel === 4 ? 260 : 220); // 安全吃子大加分
      }

      // 當前位置已受威脅時，吃子逃脫獎勵
      const currThreat = isSquareThreatenedByEnemy(item.fromR, item.fromC, aiColor, item.piece.rank, item.piece.isCannon);
      if (currThreat.threatened) {
        score += attackerVal * (aiLevel === 4 ? 3.8 : 3.0);
      }

      // 連吃 Combo 前瞻模擬（Level 4: 6-ply 分支探索, Level 3: 4-ply）
      const comboGain = simulateComboChainValue(item.fromR, item.fromC, item.action, item.piece, aiLevel, (aiLevel === 4 ? 6 : 4));
      score += comboGain * (aiLevel === 4 ? 1.65 : 1.15);

      // 吃完後的叉殺威脅加成
      const forkCount = countForkThreats(item.action.r, item.action.c, item.piece, board, aiColor);
      score += forkCount * (aiLevel === 4 ? 50 : 38);

      // 全盤反擊預判（Level 4: 2-ply 連吃反擊預判；Level 3: 1-ply 防拆炮台與掛棋）
      score -= calcOpponentCounterPenalty(item.fromR, item.fromC, item.action.r, item.action.c, 2.8, 1.6);

      // 小兵壓制大帥 / 帥避卒模型（Level 4 全權重，Level 3 0.6x）
      score += calcPawnThreatBonus(item.action.r, item.action.c, item.piece, board, aiColor, playerColor) * (aiLevel === 4 ? 1.0 : 0.6);

      // Level 4 專屬加成：砲台跳吃線 + 獵殺高階棋
      if (aiLevel === 4) {
        score += calcCannonBatteryBonus(item.action.r, item.action.c, item.piece, board, aiColor);
        score += calcHuntingBonus(item.action.r, item.action.c, item.piece, board, playerColor);
      }

      evaluatedMoves.push({ type: 'move', fromR: item.fromR, fromC: item.fromC, action: item.action, score });
    });

    // (B) 評估普通走法與躲避威脅
    normalMoves.forEach(item => {
      const attackerVal = getPieceRankValue(item.piece);
      const currThreat = isSquareThreatenedByEnemy(item.fromR, item.fromC, aiColor, item.piece.rank, item.piece.isCannon);
      const postThreat = isSquareThreatenedByEnemy(item.action.r, item.action.c, aiColor, item.piece.rank, item.piece.isCannon);

      let score = 20;

      // 1. 成功逃離危險
      if (currThreat.threatened && !postThreat.threatened) {
        score = 260 + attackerVal * (aiLevel === 4 ? 4.2 : 3.5);
      } else if (currThreat.threatened && postThreat.threatened) {
        score = 10; // 逃不掉，低分
      } else if (!currThreat.threatened && postThreat.threatened) {
        // 零虧本原則：絕對不主動自投羅網
        score = (aiLevel === 4 ? -1500 : -1200);
      }

      // 2. 走到新位置能威脅玩家棋子（進攻壓制 / 叉殺佈局）
      if (!postThreat.threatened) {
        const forkCount = countForkThreats(item.action.r, item.action.c, item.piece, board, aiColor);
        score += forkCount * (aiLevel === 4 ? 65 : 48);
      }

      // 3. 佔據中心區域控制權
      const centerR = (ROWS - 1) / 2;
      const centerC = (COLS - 1) / 2;
      const distToCenter = Math.abs(item.action.r - centerR) + Math.abs(item.action.c - centerC);
      score += (Math.max(centerR, centerC) + 1.5 - distToCenter) * (aiLevel === 4 ? 4 : 3);

      // 4. 走步後讓友軍形成保護鏈（聚兵協同防守，Level 3 & 4 均具備）
      const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      let protectBonus = 0;
      dirs.forEach(([dr, dc]) => {
        const nr = item.action.r + dr; const nc = item.action.c + dc;
        if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS) {
          const adj = board[nr][nc];
          if (adj.revealed && adj.piece && adj.piece.color === aiColor) {
            protectBonus += (aiLevel === 4 ? 24 : 18);
          }
        }
      });
      score += protectBonus;

      // 5. 護衛受威脅友軍（走至受威脅友軍旁支援）
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const cell = board[r][c];
          if (cell.revealed && cell.piece && cell.piece.color === aiColor && !(r === item.fromR && c === item.fromC)) {
            const cellThreat = isSquareThreatenedByEnemy(r, c, aiColor, cell.piece.rank, cell.piece.isCannon);
            if (cellThreat.threatened) {
              const dx = Math.abs(item.action.c - c);
              const dy = Math.abs(item.action.r - r);
              if ((dx === 0 || dy === 0) && dx + dy <= 2) {
                score += (aiLevel === 4 ? 40 : 25);
              }
            }
          }
        }
      }

      // 6. 全盤反擊預判 + 小兵防衛（Level 3 & 4 均具備，權重分級）
      score -= calcOpponentCounterPenalty(item.fromR, item.fromC, item.action.r, item.action.c, 2.8, 1.6);
      score += calcPawnThreatBonus(item.action.r, item.action.c, item.piece, board, aiColor, playerColor) * (aiLevel === 4 ? 1.0 : 0.6);

      // 7. Level 4 專屬加成：獵殺追擊 + 架炮台跳板 + 殘局追殺引擎 + 砲陣
      if (aiLevel === 4) {
        score += calcHuntingBonus(item.action.r, item.action.c, item.piece, board, playerColor);
        score += calcScreenSetupBonus(item.action.r, item.action.c, board, aiColor, playerColor);
        score += calcEndgameChaseBonus(item.fromR, item.fromC, item.action.r, item.action.c, item.piece, unrevealedCells.length, aiTotalVal, playerTotalVal, board, playerColor);
        if (item.piece.isCannon) {
          score += calcCannonBatteryBonus(item.action.r, item.action.c, item.piece, board, aiColor);
        }
      }

      evaluatedMoves.push({ type: 'move', fromR: item.fromR, fromC: item.fromC, action: item.action, score });
    });

    // (C) 評估炮翻山跳暗棋
    cannonUnrevealed.forEach(item => {
      let score = 85;
      const postThreat = isSquareThreatenedByEnemy(item.action.r, item.action.c, aiColor, item.piece.rank, true);
      if (postThreat.threatened) {
        score = -500; // 炮跳暗棋若有去無回，嚴厲扣分
      } else {
        const forkCount = countForkThreats(item.action.r, item.action.c, item.piece, board, aiColor);
        score += forkCount * (aiLevel === 4 ? 65 : 48) + (aiLevel === 4 ? 95 : 65);

        // 引入算牌期望值
        const exp = getBlindCaptureExpectancy(item.piece, item.action.r, item.action.c, true);
        score += exp * (aiLevel === 4 ? 2.1 : 1.5);
      }

      score -= calcOpponentCounterPenalty(item.fromR, item.fromC, item.action.r, item.action.c, 2.5, 1.4);

      evaluatedMoves.push({ type: 'move', fromR: item.fromR, fromC: item.fromC, action: item.action, score });
    });

    // (D) 評估衝暗棋 (Blind Capture)
    blindCaptures.forEach(item => {
      const p = item.piece;
      let score = 50;

      // 引入算牌引擎期望值
      const exp = getBlindCaptureExpectancy(p, item.action.r, item.action.c, false);
      score += exp * (aiLevel === 4 ? 2.2 : 1.5);

      const postThreat = isSquareThreatenedByEnemy(item.action.r, item.action.c, aiColor, p.rank, p.isCannon);
      if (postThreat.threatened) {
        score = p.rank <= 2 ? -60 : (aiLevel === 4 ? -500 : -350);
      } else {
        const forkCount = countForkThreats(item.action.r, item.action.c, p, board, aiColor);
        score += forkCount * (aiLevel === 4 ? 45 : 30);
      }

      score -= calcOpponentCounterPenalty(item.fromR, item.fromC, item.action.r, item.action.c, 2.5, 1.4);
      score += calcPawnThreatBonus(item.action.r, item.action.c, p, board, aiColor, playerColor) * (aiLevel === 4 ? 1.0 : 0.6);

      evaluatedMoves.push({ type: 'move', fromR: item.fromR, fromC: item.fromC, action: item.action, score });
    });

    // (E) 評估翻開暗棋 (Flip Dark Piece)
    unrevealedCells.forEach(cell => {
      let score = 70;
      let enemyThreatCount = 0;
      let friendlyProtectCount = 0;
      const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      dirs.forEach(([dr, dc]) => {
        const nr = cell.r + dr;
        const nc = cell.c + dc;
        if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS) {
          const adj = board[nr][nc];
          if (adj.revealed && adj.piece) {
            if (adj.piece.color !== aiColor) enemyThreatCount++;
            else friendlyProtectCount++;
          }
        }
      });

      if (enemyThreatCount > 0) score -= enemyThreatCount * (aiLevel === 4 ? 42 : 30);
      if (friendlyProtectCount > 0) score += friendlyProtectCount * (aiLevel === 4 ? 24 : 18);

      // 邊角安全開局加成（開局未翻開棋子多時，邊角僅 2~3 個鄰居，較不易四面受敵）
      if (unrevealedCells.length >= Math.ceil(TOTAL_PIECES * 0.625)) {
        const isCorner = (cell.r === 0 || cell.r === ROWS - 1) && (cell.c === 0 || cell.c === COLS - 1);
        const isEdge = (cell.r === 0 || cell.r === ROWS - 1 || cell.c === 0 || cell.c === COLS - 1);
        if (isCorner) score += (aiLevel === 4 ? 14 : 9);
        else if (isEdge) score += (aiLevel === 4 ? 6 : 4);
      }

      // 兵力優勢時降低翻棋率（優先吃子打擊與簡化局面）
      if (aiTotalVal > Math.round(TOTAL_MATERIAL * 0.174) && captures.length > 0) {
        score -= (aiLevel === 4 ? 50 : 30);
      }

      evaluatedMoves.push({ type: 'flip', r: cell.r, c: cell.c, score });
    });

    // 全局危機緊急防守（若有多顆 AI 棋子受威脅，提高安全走步優先級）
    const totalVuln = calcTotalVulnerability();
    if (totalVuln > 80) {
      evaluatedMoves.forEach(m => {
        if (m.type === 'move' && m.action && m.action.type === 'move') {
          const postThreat = isSquareThreatenedByEnemy(m.action.r, m.action.c, aiColor, board[m.fromR][m.fromC]?.piece?.rank || 1, board[m.fromR][m.fromC]?.piece?.isCannon || false);
          if (!postThreat.threatened) {
            m.score += (aiLevel === 4 ? 45 : 30);
          }
        }
      });
    }

    if (evaluatedMoves.length === 0) {
      triggerGameOver('player', '對手已無棋可走（困斃）！你獲勝了！');
      return;
    }

    evaluatedMoves.sort((a, b) => b.score - a.score);

    let bestPick;
    if (aiLevel === 4) {
      // Level 4 Father：頂級特級大師（Grandmaster），零失誤、決定性最佳手
      // 嚴格同類型同分候選窗口，杜絕將翻棋與吃子混淆挑選
      const topMove = evaluatedMoves[0];
      const sameTypeTop = evaluatedMoves.filter(m => m.type === topMove.type && m.score >= topMove.score - 2);
      bestPick = sameTypeTop[0];
    } else if (aiLevel === 3) {
      // Level 3 Mother：±10分微量隨機（5% 選次佳），棋路靈活自然且極具威脅
      const topCandidates = evaluatedMoves.filter(m => m.score >= evaluatedMoves[0].score - 10);
      if (topCandidates.length > 1 && Math.random() < 0.05) {
        bestPick = topCandidates[1];
      } else {
        bestPick = topCandidates[0];
      }
    } else {
      bestPick = evaluatedMoves[0];
    }

    if (bestPick.type === 'flip') {
      executeFlip(bestPick.r, bestPick.c);
    } else {
      executeCaptureOrMove(bestPick.fromR, bestPick.fromC, bestPick.action);
    }
  }

  function executeAiComboMove() {
    if (!comboActive || !comboPos) return;
    const actions = getLegalActionsForPiece(comboPos.r, comboPos.c);
    const capturable = actions.filter(a => a.type === 'capture' || a.type === 'blind_capture' || a.type === 'cannon_unrevealed');

    if (capturable.length > 0) {
      const aiPiece = board[comboPos.r][comboPos.c].piece;
      const aiLevel = OPPONENT_PROFILES[opponentKey].level;

      // Level 4 優先沿用 DadEngine 的連吃計畫，或於 110ms 內動態重算
      if (aiLevel === 4 && typeof DadEngine !== 'undefined') {
        if (dadComboPlan.length > 0) {
          const nextStep = dadComboPlan.shift();
          const matched = capturable.find(a => a.r === nextStep.r && a.c === nextStep.c && a.type === nextStep.type);
          if (matched) {
            executeCaptureOrMove(comboPos.r, comboPos.c, matched);
            return;
          }
          dadComboPlan = [];
        }
        try {
          const cont = DadEngine.chooseComboContinuation(buildPublicSnapshotForDad(), comboPos.r, comboPos.c, { deadlineMs: 110 });
          if (cont && cont.stop) {
            finishCombo();
            return;
          }
          if (cont && cont.action) {
            const matched = capturable.find(a => a.r === cont.action.r && a.c === cont.action.c && a.type === cont.action.type);
            if (matched) {
              dadComboPlan = Array.isArray(cont.comboPlan) ? cont.comboPlan.slice() : [];
              executeCaptureOrMove(comboPos.r, comboPos.c, matched);
              return;
            }
          }
        } catch (err) {
          console.warn('DadEngine combo fallback:', err);
        }
      }

      // 優先吃已知高價值明棋
      const revealedCaptures = capturable.filter(a => a.type === 'capture');
      if (revealedCaptures.length > 0) {
        if (aiLevel === 4) {
          // Level 4 Father (大師級)：6-ply 分支前瞻 + 敵方 2-ply 連吃反擊預判 + 智慧煞車
          const evaluatedCombos = revealedCaptures.map(act => {
            const targetPiece = board[act.r][act.c].piece;
            const targetVal = getPieceRankValue(targetPiece);
            const myVal = getPieceRankValue(aiPiece);

            const snap = copyBoardSnap();
            applyMoveOnSnap(snap, comboPos.r, comboPos.c, act.r, act.c);
            const postThreat = isSquareThreatenedByEnemy(act.r, act.c, aiPiece.color, aiPiece.rank, aiPiece.isCannon, snap);
            const oppBest = bestOpponentResponseWithComboOnSnap(snap, playerColor);

            let netScore = targetVal * 2 - oppBest * 2.5;
            if (postThreat.threatened && targetVal < myVal) {
              netScore -= 800; // 嚴懲以大換小送死
            }

            const chainGain = simulateComboChainValue(comboPos.r, comboPos.c, act, aiPiece, 4, 6);
            netScore += chainGain;
            netScore += countForkThreats(act.r, act.c, aiPiece, snap, opponentColor) * 40;

            return { act, netScore, targetVal, postThreat };
          });

          evaluatedCombos.sort((a, b) => b.netScore - a.netScore);
          const topCombo = evaluatedCombos[0];

          // 智慧煞車：若吃子會導致虧本送命，果斷煞車結束連吃
          if (topCombo.netScore < -150 && topCombo.postThreat.threatened) {
            finishCombo();
            return;
          }

          executeCaptureOrMove(comboPos.r, comboPos.c, topCombo.act);
          return;
        } else if (aiLevel === 3) {
          // Level 3 Mother：4-ply 前瞻 + 叉殺與防送子煞車
          const evaluatedCombos = revealedCaptures.map(act => {
            const targetPiece = board[act.r][act.c].piece;
            const targetVal = getPieceRankValue(targetPiece);
            const myVal = getPieceRankValue(aiPiece);
            const postThreat = isSquareThreatenedByEnemy(act.r, act.c, aiPiece.color, aiPiece.rank, aiPiece.isCannon);
            let score = targetVal * 1.5;
            if (postThreat.threatened && targetVal < myVal) score -= 550;
            score += countForkThreats(act.r, act.c, aiPiece, board, opponentColor) * 32;
            score += simulateComboChainValue(comboPos.r, comboPos.c, act, aiPiece, 3, 4) * 0.9;
            return { act, score };
          });
          evaluatedCombos.sort((a, b) => b.score - a.score);
          if (evaluatedCombos[0].score < -100) {
            finishCombo();
            return;
          }
          executeCaptureOrMove(comboPos.r, comboPos.c, evaluatedCombos[0].act);
          return;
        } else if (aiLevel === 2) {
          // Level 2 Girl：2-ply 簡易連吃評估，避免送大吃小
          const evaluatedCombos = revealedCaptures.map(act => {
            const targetVal = getPieceRankValue(board[act.r][act.c].piece);
            const chainGain = simulateComboChainValue(comboPos.r, comboPos.c, act, aiPiece, 2, 2);
            return { act, score: targetVal + chainGain * 0.5, targetVal };
          });
          evaluatedCombos.sort((a, b) => b.score - a.score);
          const best = evaluatedCombos[0];
          const myVal = getPieceRankValue(aiPiece);
          const postThreat = isSquareThreatenedByEnemy(best.act.r, best.act.c, aiPiece.color, aiPiece.rank, aiPiece.isCannon);
          if (postThreat.threatened && best.targetVal < myVal && Math.random() < 0.85) {
            finishCombo();
            return;
          }
          executeCaptureOrMove(comboPos.r, comboPos.c, best.act);
          return;
        } else {
          // Level 1 Boy：最入門級隨機吃子
          const pick = revealedCaptures[Math.floor(Math.random() * revealedCaptures.length)];
          executeCaptureOrMove(comboPos.r, comboPos.c, pick);
          return;
        }
      }

      // 若無已知明棋，評估暗棋盲吃
      const blindTargets = capturable.filter(a => a.type === 'blind_capture' || a.type === 'cannon_unrevealed');
      if (blindTargets.length > 0) {
        if (aiLevel === 4) {
          // Level 4：算牌期望值 E[payoff]，若期望值大於 0 且安全則衝，否則收手保全大局
          const scoredBlinds = blindTargets.map(act => {
            const isCannon = act.type === 'cannon_unrevealed';
            const exp = getBlindCaptureExpectancy(aiPiece, act.r, act.c, isCannon);
            const postThreat = isSquareThreatenedByEnemy(act.r, act.c, aiPiece.color, aiPiece.rank, isCannon);
            let score = exp * 1.5;
            if (postThreat.threatened) score -= getPieceRankValue(aiPiece) * 0.7;
            return { act, score };
          });
          scoredBlinds.sort((a, b) => b.score - a.score);
          if (scoredBlinds[0].score > 5) {
            executeCaptureOrMove(comboPos.r, comboPos.c, scoredBlinds[0].act);
            return;
          } else {
            finishCombo();
            return;
          }
        } else if (aiLevel === 3) {
          if (aiPiece.rank >= 3) {
            const pick = blindTargets[Math.floor(Math.random() * blindTargets.length)];
            executeCaptureOrMove(comboPos.r, comboPos.c, pick);
            return;
          } else {
            finishCombo();
            return;
          }
        } else if (aiLevel === 2) {
          if (Math.random() < 0.5) {
            const pick = blindTargets[Math.floor(Math.random() * blindTargets.length)];
            executeCaptureOrMove(comboPos.r, comboPos.c, pick);
            return;
          } else {
            finishCombo();
            return;
          }
        } else {
          if (Math.random() < 0.5) {
            const pick = blindTargets[Math.floor(Math.random() * blindTargets.length)];
            executeCaptureOrMove(comboPos.r, comboPos.c, pick);
            return;
          } else {
            finishCombo();
            return;
          }
        }
      }

      finishCombo();
    } else {
      finishCombo();
    }
  }

  // --- 勝負判定 ---
  function checkGameOverCondition() {
    if (playerColor === null) return false;

    let redCount = 0;
    let blackCount = 0;

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = board[r][c];
        if (!cell.revealed && cell.piece) {
          if (cell.piece.color === 'red') redCount++;
          else blackCount++;
        } else if (cell.piece) {
          if (cell.piece.color === 'red') redCount++;
          else blackCount++;
        }
      }
    }

    // 雙人模式統一以 p1/p2 表示勝方，與困斃判定一致
    const p1Side = (playType === 'single') ? 'player' : 'p1';
    const p2Side = (playType === 'single') ? 'opponent' : 'p2';
    if (redCount === 0) {
      const winner = (playerColor === 'black') ? p1Side : p2Side;
      triggerGameOver(winner, '🔴 紅方棋子已被全數吃光！');
      return true;
    }
    if (blackCount === 0) {
      const winner = (playerColor === 'red') ? p1Side : p2Side;
      triggerGameOver(winner, '⚫ 黑方棋子已被全數吃光！');
      return true;
    }

    return false;
  }

  // --- 戰績統計與排行榜資料持久化系統 ---
  const STATS_STORAGE_KEY = 'lianqi_chess_stats_v1';
  const LEADERBOARD_STORAGE_KEY = 'lianqi_leaderboard_v2';

  // --- 雲端資料庫全裝置同步配置 (Firebase Firestore REST) ---
  const FIRESTORE_CONFIG = {
    projectId: 'kaimac-chess-e2c2d',
    apiKey: 'AIzaSyBdEsNIkGycFR2RWkjVjtMXmjr-mpntb7U',
    collection: 'leaderboard'
  };

  let cachedCloudLeaderboard = null;
  let isFetchingCloud = false;
  let activeLeaderboardBoard = 'small_4x8';

  function normalizeEntryBoard(entry) {
    return (entry && entry.board && BOARD_CONFIGS[entry.board]) ? entry.board : 'small_4x8';
  }

  function pruneLeaderboardEntries(entries) {
    const grouped = { small_4x8: [], space_6x8: [], large_8x8: [] };
    (entries || []).forEach(e => {
      const b = normalizeEntryBoard(e);
      grouped[b].push({ ...e, board: b });
    });
    const merged = [];
    Object.keys(grouped).forEach(b => {
      grouped[b].sort((a, c) => c.score - a.score);
      merged.push(...grouped[b].slice(0, 20));
    });
    return merged;
  }

  function getLeaderboardForBoard(boardMode = activeLeaderboardBoard) {
    const target = BOARD_CONFIGS[boardMode] ? boardMode : 'small_4x8';
    const all = cachedCloudLeaderboard || getStoredLeaderboard();
    return all
      .filter(e => normalizeEntryBoard(e) === target)
      .sort((a, b) => b.score - a.score)
      .slice(0, 20);
  }

  async function fetchCloudLeaderboard() {
    if (isFetchingCloud) return cachedCloudLeaderboard;
    isFetchingCloud = true;
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_CONFIG.projectId}/databases/(default)/documents/${FIRESTORE_CONFIG.collection}?key=${FIRESTORE_CONFIG.apiKey}&orderBy=score%20desc&pageSize=300`;
      const resp = await fetch(url);
      if (resp.ok) {
        const data = await resp.json();
        const docs = data.documents || [];
        const entries = docs.map(doc => {
          const f = doc.fields || {};
          const rawBoard = f.board ? f.board.stringValue : 'small_4x8';
          return {
            name: f.name ? f.name.stringValue : '無名英雄',
            score: f.score ? parseInt(f.score.integerValue || f.score.doubleValue || '0', 10) : 0,
            opponent: f.opponent ? f.opponent.stringValue : '電腦',
            mode: f.mode ? f.mode.stringValue : '🔥 連棋',
            board: BOARD_CONFIGS[rawBoard] ? rawBoard : 'small_4x8',
            date: f.date ? f.date.stringValue : (f.createdAt ? f.createdAt.timestampValue.split('T')[0] : '')
          };
        });
        if (entries.length > 0) {
          cachedCloudLeaderboard = pruneLeaderboardEntries(entries);
          saveStoredLeaderboard(cachedCloudLeaderboard);
          updateSyncIndicator(true);
          return cachedCloudLeaderboard;
        }
      }
    } catch (err) {
      console.warn('Fetch cloud leaderboard offline/error, falling back to local cache:', err);
    } finally {
      isFetchingCloud = false;
    }
    updateSyncIndicator(false);
    return cachedCloudLeaderboard || getStoredLeaderboard();
  }

  async function pushCloudScoreRecord(entry) {
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_CONFIG.projectId}/databases/(default)/documents/${FIRESTORE_CONFIG.collection}?key=${FIRESTORE_CONFIG.apiKey}`;
      const body = {
        fields: {
          name: { stringValue: String(entry.name).slice(0, 20) },
          score: { integerValue: String(entry.score) },
          opponent: { stringValue: String(entry.opponent).slice(0, 30) },
          mode: { stringValue: String(entry.mode).slice(0, 30) },
          board: { stringValue: normalizeEntryBoard(entry) },
          date: { stringValue: String(entry.date || new Date().toISOString().split('T')[0]).slice(0, 30) },
          createdAt: { timestampValue: new Date().toISOString() }
        }
      };
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (resp.ok) {
        updateSyncIndicator(true);
        // Refresh cloud leaderboard after pushing
        await fetchCloudLeaderboard();
        return true;
      }
    } catch (err) {
      console.warn('Push score to cloud failed:', err);
    }
    return false;
  }

  function updateSyncIndicator(isOnline) {
    const el = document.getElementById('leaderboard-sync-status');
    if (el) {
      if (isOnline) {
        el.innerHTML = '☁️ 全雲端即時同步中';
        el.style.color = '#81c784';
      } else {
        el.innerHTML = '💾 本機快取模式';
        el.style.color = '#ffd54f';
      }
    }
  }

  function getStoredStats() {
    try {
      const raw = localStorage.getItem(STATS_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return {
      totalGames: 0,
      totalWins: 0,
      totalLosses: 0,
      currentStreak: 0,
      maxStreak: 0,
      opponents: {
        eric: { games: 0, wins: 0, losses: 0 },
        ana: { games: 0, wins: 0, losses: 0 },
        michelle: { games: 0, wins: 0, losses: 0 },
        davis: { games: 0, wins: 0, losses: 0 }
      }
    };
  }

  function saveStoredStats(stats) {
    try {
      localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
    } catch (e) {}
  }

  const LAST_PLAYER_NAME_KEY = 'lianqi_last_player_name';

  function getStoredLeaderboard() {
    try {
      const raw = localStorage.getItem(LEADERBOARD_STORAGE_KEY);
      if (raw) {
        let parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          let modified = false;

          // 1. 將先前小孩打出 5000+ 高分但未填名字的「無名英雄」，正式更名為「Lele」
          parsed.forEach(m => {
            if (m.name === '無名英雄' && m.score >= 4500) {
              m.name = 'Lele';
              modified = true;
            }
          });

          // 2. 若已有 Lele 的 5000+ 分真實戰績，且名單中存在舊的 4280 分預設佔位紀錄，則清理掉佔位紀錄
          const hasRealHighLele = parsed.some(m => m.name === 'Lele' && m.score >= 4500);
          if (hasRealHighLele) {
            const beforeLen = parsed.length;
            parsed = parsed.filter(m => !(m.name === 'Lele' && m.score === 4280));
            if (parsed.length !== beforeLen) modified = true;
          }

          // 3. 確保名單中至少有 Lele 的紀錄
          const hasAnyLele = parsed.some(m => m.name === 'Lele');
          if (!hasAnyLele) {
            parsed.push({ name: 'Lele', score: 5180, opponent: 'Father(Dad)', mode: '🔥 連棋', date: '2026-10-06' });
            modified = true;
          }

          parsed.forEach(m => {
            if (!m.board || !BOARD_CONFIGS[m.board]) {
              m.board = 'small_4x8';
              modified = true;
            }
          });

          const pruned = pruneLeaderboardEntries(parsed);
          if (modified || pruned.length !== parsed.length) {
            saveStoredLeaderboard(pruned);
          }
          return pruned;
        }
      }

      // 從 v1 舊版遷移
      const oldRaw = localStorage.getItem('lianqi_leaderboard_v1');
      if (oldRaw) {
        try {
          let oldParsed = JSON.parse(oldRaw);
          if (Array.isArray(oldParsed) && oldParsed.length > 0) {
            oldParsed.forEach(m => {
              if (m.name === '無名英雄' && m.score >= 4500) {
                m.name = 'Lele';
              }
            });
            const hasLele = oldParsed.some(m => m.name === 'Lele');
            if (!hasLele) {
              oldParsed.push({ name: 'Lele', score: 5180, opponent: 'Father(Dad)', mode: '🔥 連棋', date: '2026-10-06' });
            }
            const defaults = getDefault20Leaderboard();
            defaults.forEach(d => {
              if (!oldParsed.find(m => m.name === d.name)) {
                oldParsed.push(d);
              }
            });
            oldParsed.sort((a, b) => b.score - a.score);
            const top20 = oldParsed.slice(0, 20);
            saveStoredLeaderboard(top20);
            return top20;
          }
        } catch (e) {}
      }
    } catch (e) {}
    const defaults = getDefault20Leaderboard();
    saveStoredLeaderboard(defaults);
    return defaults;
  }

  function getDefault20Leaderboard() {
    return [
      { name: 'Lele', score: 5180, opponent: 'Father(Dad)', mode: '🔥 連棋', date: '2026-10-06' },
      { name: 'Teacher Kevin', score: 3880, opponent: 'Father(Dad)', mode: '🔥 連棋', date: '2026-09-27' },
      { name: 'Alex', score: 3450, opponent: 'Father(Dad)', mode: '🔥 連棋', date: '2026-09-26' },
      { name: 'Eric', score: 3120, opponent: 'Father(Dad)', mode: '🎯 象棋', date: '2026-09-25' },
      { name: 'Anna', score: 2890, opponent: 'Father(Dad)', mode: '🔥 連棋', date: '2026-09-25' },
      { name: 'Leo', score: 2650, opponent: 'Mother(Mom)', mode: '🔥 連棋', date: '2026-09-24' },
      { name: 'Emma', score: 2480, opponent: 'Mother(Mom)', mode: '🎯 象棋', date: '2026-09-24' },
      { name: 'Lucas', score: 2320, opponent: 'Mother(Mom)', mode: '🔥 連棋', date: '2026-09-23' },
      { name: 'Mia', score: 2160, opponent: 'Mother(Mom)', mode: '🎯 象棋', date: '2026-09-23' },
      { name: 'Ethan', score: 1980, opponent: 'Girl(Anna)', mode: '🔥 連棋', date: '2026-09-22' },
      { name: 'Sophia', score: 1850, opponent: 'Girl(Anna)', mode: '🎯 象棋', date: '2026-09-22' },
      { name: 'Oliver', score: 1720, opponent: 'Girl(Anna)', mode: '🔥 連棋', date: '2026-09-21' },
      { name: 'Ava', score: 1610, opponent: 'Girl(Anna)', mode: '🎯 象棋', date: '2026-09-21' },
      { name: 'Liam', score: 1530, opponent: 'Girl(Anna)', mode: '🔥 連棋', date: '2026-09-20' },
      { name: 'Noah', score: 1420, opponent: 'Boy(Kevin)', mode: '🔥 連棋', date: '2026-09-20' },
      { name: 'Isabella', score: 1350, opponent: 'Boy(Kevin)', mode: '🎯 象棋', date: '2026-09-19' },
      { name: 'Mason', score: 1280, opponent: 'Boy(Kevin)', mode: '🔥 連棋', date: '2026-09-19' },
      { name: 'Charlotte', score: 1190, opponent: 'Boy(Kevin)', mode: '🎯 象棋', date: '2026-09-18' },
      { name: 'James', score: 1110, opponent: 'Boy(Kevin)', mode: '🔥 連棋', date: '2026-09-18' },
      { name: 'Harper', score: 1040, opponent: 'Boy(Kevin)', mode: '🎯 象棋', date: '2026-09-17' }
    ];
  }

  function saveStoredLeaderboard(lb) {
    try {
      localStorage.setItem(LEADERBOARD_STORAGE_KEY, JSON.stringify(lb));
    } catch (e) {}
  }

  function recordMatchResult(isWin, isDraw) {
    if (playType !== 'single') return; // 僅統計單人對戰電腦之戰績

    const stats = getStoredStats();
    stats.totalGames++;

    if (!stats.opponents[opponentKey]) {
      stats.opponents[opponentKey] = { games: 0, wins: 0, losses: 0 };
    }
    stats.opponents[opponentKey].games++;

    if (isWin) {
      stats.totalWins++;
      stats.currentStreak++;
      if (stats.currentStreak > stats.maxStreak) {
        stats.maxStreak = stats.currentStreak;
      }
      stats.opponents[opponentKey].wins++;
    } else if (!isDraw) {
      stats.totalLosses++;
      stats.currentStreak = 0;
      stats.opponents[opponentKey].losses++;
    }

    saveStoredStats(stats);
    renderStatsUI();
  }

  function calculateMatchScore(isWin, isDraw) {
    if (isDraw) return 200;
    if (!isWin) return 100;

    const oppLevel = OPPONENT_PROFILES[opponentKey].level;
    const mult = [1.0, 1.4, 2.0, 3.2][oppLevel - 1];

    let remainingPieces = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = board[r][c];
        if (cell.revealed && cell.piece && cell.piece.color === playerColor) {
          remainingPieces++;
        }
      }
    }

    const cfg = BOARD_CONFIGS[boardSizeMode] || BOARD_CONFIGS.small_4x8;
    const base = 800;
    const comboBonus = currentMatchMaxCombo * 130;
    const pieceBonus = Math.round((remainingPieces / (16 * cfg.decks)) * 16 * 45);
    const efficiency = Math.max(0, (cfg.movesPar - currentMatchMoves) * 15);
    const score = Math.round((base + comboBonus + pieceBonus + efficiency) * mult * cfg.scoreMult);
    return score;
  }

  function renderStatsUI() {
    const stats = getStoredStats();
    const summaryRec = document.getElementById('stats-summary-record');
    const summaryRate = document.getElementById('stats-summary-winrate');
    const summaryStreak = document.getElementById('stats-summary-streak');

    const winRate = stats.totalGames > 0 ? Math.round((stats.totalWins / stats.totalGames) * 100) : 0;
    if (summaryRec) summaryRec.textContent = `${stats.totalGames} 戰 ${stats.totalWins} 勝`;
    if (summaryRate) summaryRate.textContent = `${winRate}%`;
    if (summaryStreak) summaryStreak.textContent = `${stats.maxStreak} 連勝`;

    // 更新各對手卡片勝率徽章
    const keys = ['eric', 'ana', 'michelle', 'davis'];
    keys.forEach(k => {
      const el = document.getElementById(`stat-opp-${k}`);
      if (el && stats.opponents[k]) {
        const op = stats.opponents[k];
        const r = op.games > 0 ? Math.round((op.wins / op.games) * 100) : 0;
        el.textContent = `${op.games} 戰 ${op.wins} 勝 (勝率 ${r}%)`;
      }
    });

    // 更新彈窗內的總體戰況
    const elTotGames = document.getElementById('stat-total-games');
    const elTotWins = document.getElementById('stat-total-wins');
    const elTotLosses = document.getElementById('stat-total-losses');
    const elTotRate = document.getElementById('stat-total-winrate');
    if (elTotGames) elTotGames.textContent = stats.totalGames;
    if (elTotWins) elTotWins.textContent = stats.totalWins;
    if (elTotLosses) elTotLosses.textContent = stats.totalLosses;
    if (elTotRate) elTotRate.textContent = `${winRate}%`;

    const oppList = document.getElementById('opponent-stats-list');
    if (oppList) {
      oppList.innerHTML = keys.map(k => {
        const prof = OPPONENT_PROFILES[k];
        const op = stats.opponents[k] || { games: 0, wins: 0, losses: 0 };
        const r = op.games > 0 ? Math.round((op.wins / op.games) * 100) : 0;
        return `
          <div class="opp-stat-row">
            <div class="opp-stat-header">
              <span class="opp-stat-name">${prof.avatar} ${prof.name} (${prof.desc.split('・')[0]})</span>
              <span class="opp-stat-score">${op.games} 戰 ${op.wins} 勝 ${op.losses} 敗 (勝率 <strong>${r}%</strong>)</span>
            </div>
            <div class="win-rate-bar-bg">
              <div class="win-rate-bar-fill" style="width: ${r}%;"></div>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  function switchLeaderboardBoard(boardMode) {
    if (!BOARD_CONFIGS[boardMode]) return;
    activeLeaderboardBoard = boardMode;
    ['small_4x8', 'space_6x8', 'large_8x8'].forEach(m => {
      const btn = document.getElementById(`btn-lb-board-${m}`);
      if (btn) btn.classList.toggle('active', m === boardMode);
    });
    renderLeaderboard();
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderLeaderboard() {
    const lb = getLeaderboardForBoard(activeLeaderboardBoard);
    const tbody = document.getElementById('leaderboard-tbody');
    if (!tbody) return;
    ['small_4x8', 'space_6x8', 'large_8x8'].forEach(m => {
      const btn = document.getElementById(`btn-lb-board-${m}`);
      if (btn) btn.classList.toggle('active', m === activeLeaderboardBoard);
    });
    if (lb.length === 0) {
      const cfg = BOARD_CONFIGS[activeLeaderboardBoard] || BOARD_CONFIGS.small_4x8;
      tbody.innerHTML = `
        <tr>
          <td colspan="5" style="text-align: center; padding: 24px 12px; color: #bcaaa4;">
            🏆 <strong>${cfg.shortLabel}</strong> 目前尚無英雄紀錄，快去挑戰搶下第一名吧！
          </td>
        </tr>
      `;
      return;
    }
    tbody.innerHTML = lb.map((row, idx) => {
      let rankIcon = `#${idx + 1}`;
      let rankClass = '';
      if (idx === 0) { rankIcon = '🥇 冠軍'; rankClass = 'rank-1'; }
      else if (idx === 1) { rankIcon = '🥈 亞軍'; rankClass = 'rank-2'; }
      else if (idx === 2) { rankIcon = '🥉 季軍'; rankClass = 'rank-3'; }

      return `
        <tr class="${rankClass}">
          <td><strong>${rankIcon}</strong></td>
          <td style="font-weight: bold; color: #fff;">${escapeHtml(row.name)}</td>
          <td style="color: #ffd54f; font-weight: bold;">${escapeHtml(row.score)}</td>
          <td>${escapeHtml(row.opponent)}</td>
          <td>${escapeHtml(row.mode)}</td>
        </tr>
      `;
    }).join('');
  }

  function openLeaderboard() {
    activeLeaderboardBoard = BOARD_CONFIGS[boardSizeMode] ? boardSizeMode : 'small_4x8';
    renderLeaderboard();
    const m = document.getElementById('modal-leaderboard');
    if (m) m.classList.add('active');
    // 開啟時即刻在背景非同步更新雲端排行榜
    fetchCloudLeaderboard().then(() => {
      renderLeaderboard();
    });
  }

  function closeLeaderboard() {
    const m = document.getElementById('modal-leaderboard');
    if (m) m.classList.remove('active');
  }

  function openStatsModal() {
    renderStatsUI();
    const m = document.getElementById('modal-stats');
    if (m) m.classList.add('active');
  }

  function closeStatsModal() {
    const m = document.getElementById('modal-stats');
    if (m) m.classList.remove('active');
  }

  function submitScoreRecord() {
    if (playType !== 'single') return; // 雙人對戰不登錄排行榜
    const input = document.getElementById('input-player-name');
    if (!input) return;
    const savedName = localStorage.getItem(LAST_PLAYER_NAME_KEY) || '';
    const rawName = input.value.trim() || savedName || '無名英雄';
    const name = rawName.replace(/[<>&"']/g, '').trim() || '無名英雄';
    try {
      if (input.value.trim()) {
        localStorage.setItem(LAST_PLAYER_NAME_KEY, input.value.trim());
      }
    } catch (e) {}

    const oppName = OPPONENT_PROFILES[opponentKey].name;
    const modeName = (ruleMode === 'lianqi') ? '🔥 連棋' : '🎯 暗棋';

    const newEntry = {
      name: name,
      score: lastCalculatedScore,
      opponent: oppName,
      mode: modeName,
      board: boardSizeMode,
      date: new Date().toISOString().split('T')[0]
    };

    // 本機即時寫入快取（分盤面各留 Top 20）
    const lb = cachedCloudLeaderboard ? cachedCloudLeaderboard.slice() : getStoredLeaderboard();
    lb.push(newEntry);
    const merged = pruneLeaderboardEntries(lb);
    cachedCloudLeaderboard = merged;
    saveStoredLeaderboard(merged);
    activeLeaderboardBoard = boardSizeMode;

    const inputGroup = document.getElementById('gameover-name-input-group');
    if (inputGroup) {
      inputGroup.innerHTML = `<span style="color: #a5d6a7; font-weight: bold;">✅ 已成功登錄至排行榜！恭喜 ${escapeHtml(name)}！</span>`;
    }
    renderLeaderboard();

    // 全雲端同步推送
    pushCloudScoreRecord(newEntry).then(() => {
      renderLeaderboard();
    });
  }

  function triggerGameOver(winnerSide, reasonDesc) {
    isGameOver = true;
    const modal = document.getElementById('modal-gameover');
    const iconEl = document.getElementById('gameover-icon');
    const titleEl = document.getElementById('gameover-title');
    const descEl = document.getElementById('gameover-desc');
    const statusBox = document.getElementById('voice-indicator');

    const isPlayerWin = (playType === 'single' && winnerSide === 'player') || (playType === 'dual' && winnerSide === 'p1');
    const isDraw = winnerSide === 'draw';

    // 紀錄戰績
    recordMatchResult(isPlayerWin, isDraw);

    // 計算本局得分
    lastCalculatedScore = calculateMatchScore(isPlayerWin, isDraw);
    const scoreValEl = document.getElementById('gameover-score-value');
    if (scoreValEl) scoreValEl.textContent = `${lastCalculatedScore} 分`;

    // 排行榜 Top 20 資格判定（依當前棋盤獨立計算）
    const lb = getLeaderboardForBoard(boardSizeMode);
    const minScore = lb.length < 20 ? 0 : lb[lb.length - 1].score;
    const qualifiesTop20 = (playType === 'single' && isPlayerWin && lastCalculatedScore >= minScore);

    const lbSection = document.getElementById('gameover-leaderboard-section');
    const rankTag = document.getElementById('gameover-rank-tag');
    const nameInputGroup = document.getElementById('gameover-name-input-group');

    if (lbSection) {
      if (qualifiesTop20) {
        lbSection.style.display = 'block';
        if (rankTag) rankTag.style.display = 'inline-block';
        if (nameInputGroup) {
          const lastName = localStorage.getItem(LAST_PLAYER_NAME_KEY) || '';
          const valAttr = lastName ? `value="${lastName.replace(/"/g, '&quot;')}"` : '';
          nameInputGroup.innerHTML = `
            <input type="text" id="input-player-name" ${valAttr} placeholder="請輸入大名登上排行榜..." maxlength="12">
            <button class="btn-primary btn-save-record" onclick="GameApp.submitScoreRecord()">儲存紀錄</button>
          `;
        }
      } else {
        lbSection.style.display = (playType === 'dual') ? 'none' : 'block';
        if (rankTag) rankTag.style.display = 'none';
        if (nameInputGroup) nameInputGroup.innerHTML = '';
      }
    }

    // 戰況快報
    const matchStatEl = document.getElementById('gameover-match-stat');
    if (matchStatEl && playType === 'single') {
      const stats = getStoredStats();
      const op = stats.opponents[opponentKey] || { games: 0, wins: 0, losses: 0 };
      const r = op.games > 0 ? Math.round((op.wins / op.games) * 100) : 0;
      matchStatEl.textContent = `對【${OPPONENT_PROFILES[opponentKey].name}】戰績：${op.games} 戰 ${op.wins} 勝 ${op.losses} 敗（勝率 ${r}%）`;
    } else if (matchStatEl) {
      matchStatEl.textContent = '👥 雙人對戰不列入電腦戰績與排行榜';
    }

    // 雙人模式：直接標示哪一位玩家獲勝（不使用單人勝負文案）
    if (playType === 'dual' && !isDraw) {
      const winColor = (winnerSide === 'p1') ? playerColor : opponentColor;
      const colorText = winColor === 'black' ? '⚫ 黑方' : '🔴 紅方';
      playSynthSfx('win');
      if (iconEl) iconEl.textContent = '🏆';
      if (titleEl) titleEl.textContent = `🎉 ${winnerSide === 'p1' ? 'Player 1' : 'Player 2'}（${colorText}）獲勝！`;
      if (descEl) descEl.textContent = `${reasonDesc} 精彩的面對面對決！`;
      if (statusBox) statusBox.textContent = '雙人對戰結算完畢';
      if (modal) modal.classList.add('active');
      return;
    }

    if (isDraw) {
      playSynthSfx('move');
      if (iconEl) iconEl.textContent = '🤝';
      if (titleEl) titleEl.textContent = '雙方握手言和！';
      if (descEl) descEl.textContent = `${reasonDesc} 精彩的攻防大戰！`;
      if (statusBox) statusBox.textContent = '和棋結算完畢';
      if (modal) modal.classList.add('active');
      return;
    }

    if (isPlayerWin) {
      playSynthSfx('win');
      if (iconEl) iconEl.textContent = '🎉';
      if (titleEl) titleEl.textContent = '🎉 你贏了！太棒了！ 🎉';
      if (descEl) descEl.textContent = `${reasonDesc} 你的戰術真是太精彩了！`;

      const seq = [];
      const useChildVoice = Math.random() < 0.35;
      if (useChildVoice) {
        seq.push({ label: '👧 Girl(Anna)', file: AUDIO_FILES.ana_win });
        seq.push({ label: '👦 Boy(Kevin)', file: AUDIO_FILES.eric_win });
      } else {
        seq.push({ label: '👩 Mother(Mom)', file: AUDIO_FILES.michelle_win });
        seq.push({ label: '👨 Father(Dad)', file: AUDIO_FILES.davis_win });
      }

      playVoiceSequence(seq, (roleName) => {
        if (statusBox) statusBox.textContent = roleName ? `語音播放：${roleName}` : '語音播放完畢';
      });

    } else {
      playSynthSfx('lose');
      if (iconEl) iconEl.textContent = '💪';
      if (titleEl) titleEl.textContent = '沒關係，再接再厲！';
      if (descEl) descEl.textContent = `${reasonDesc} 下一盤好好思考，你一定可以贏回來的！`;

      const seq = [];
      const useChildVoice = Math.random() < 0.35;
      if (useChildVoice) {
        seq.push({ label: '👦 Boy(Kevin)', file: AUDIO_FILES.eric_lose });
        seq.push({ label: '👧 Girl(Anna)', file: AUDIO_FILES.ana_lose });
      } else {
        seq.push({ label: '👩 Mother(Mom)', file: AUDIO_FILES.michelle_lose });
        seq.push({ label: '👨 Father(Dad)', file: AUDIO_FILES.davis_lose });
      }

      playVoiceSequence(seq, (roleName) => {
        if (statusBox) statusBox.textContent = roleName ? `語音播放：${roleName}` : '語音播放完畢';
      });
    }

    if (modal) modal.classList.add('active');
  }

  // --- UI 渲染函式 ---
  function updateUIHeader() {
    const p1Badge = document.getElementById('badge-p1');
    const p1Name = document.getElementById('name-p1');
    const p1Turn = document.getElementById('turn-p1');

    const p2Badge = document.getElementById('badge-p2');
    const p2Name = document.getElementById('name-p2');
    const p2Turn = document.getElementById('turn-p2');

    const modeTag = document.getElementById('game-active-mode-tag');
    if (modeTag) {
      if (ruleMode === 'lianqi') {
        modeTag.className = 'center-mode-title';
        modeTag.textContent = '🔥 連棋';
      } else {
        modeTag.className = 'center-mode-title classic';
        modeTag.textContent = '🎯 象棋';
      }
    }

    const isP1Turn = (playType === 'single') ? (currentTurn === 'player') : (currentTurn === 'p1');

    const p1ColorStr = playerColor ? (playerColor === 'red' ? '🔴 Red' : '⚫ Black') : '❓ Undecided';
    const p2ColorStr = opponentColor ? (opponentColor === 'red' ? '🔴 Red' : '⚫ Black') : '❓ Undecided';

    if (playType === 'single') {
      const opp = OPPONENT_PROFILES[opponentKey];
      if (p1Badge) p1Badge.textContent = '🧑';
      if (p1Name) p1Name.textContent = 'Player(You)';
      if (p2Badge) p2Badge.textContent = opp.avatar;
      if (p2Name) p2Name.textContent = opp.name;
    } else {
      if (p1Badge) p1Badge.textContent = playerColor === 'black' ? '⚫' : '🔴';
      if (p1Name) p1Name.textContent = 'Player 1';
      if (p2Badge) p2Badge.textContent = opponentColor === 'black' ? '⚫' : '🔴';
      if (p2Name) p2Name.textContent = 'Player 2';
    }

    if (isP1Turn) {
      if (p1Turn) {
        p1Turn.className = 'turn-pill active-turn';
        p1Turn.textContent = `${p1ColorStr} (Active)`;
      }
      if (p2Turn) {
        p2Turn.className = 'turn-pill wait-turn';
        p2Turn.textContent = `${p2ColorStr} (Waiting)`;
      }
    } else {
      if (p1Turn) {
        p1Turn.className = 'turn-pill wait-turn';
        p1Turn.textContent = `${p1ColorStr} (Waiting)`;
      }
      if (p2Turn) {
        p2Turn.className = 'turn-pill active-turn';
        p2Turn.textContent = `${p2ColorStr} (Active)`;
      }
    }
  }

  function updateStatusTip(msg) {
    const tip = document.getElementById('game-status-tip');
    if (tip) tip.textContent = msg;
  }

  function renderBoard() {
    const container = document.getElementById('board-container');
    if (!container) return;
    container.innerHTML = '';
    container.style.setProperty('--board-cols', COLS);
    container.style.setProperty('--board-rows', ROWS);
    container.dataset.board = boardSizeMode;
    container.classList.toggle('dual-mode', playType === 'dual');

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = board[r][c];
        const cellDiv = document.createElement('div');
        cellDiv.className = 'board-cell';
        cellDiv.dataset.row = r;
        cellDiv.dataset.col = c;
        cellDiv.onclick = () => onCellClicked(r, c);

        const validAction = validTargets.find(t => t.r === r && t.c === c);
        if (validAction) {
          if (validAction.type === 'move') {
            cellDiv.classList.add('valid-move');
          } else if (validAction.type === 'capture' || validAction.type === 'cannon_unrevealed') {
            cellDiv.classList.add('valid-capture');
          } else if (validAction.type === 'blind_capture') {
            cellDiv.classList.add('valid-blind-capture');
          }
        }

        if (cell.piece) {
          const pieceDiv = document.createElement('div');
          pieceDiv.className = 'piece';

          if (!cell.revealed && cell.piece) {
            pieceDiv.classList.add('hidden-piece');
          } else {
            pieceDiv.classList.add('revealed', cell.piece.color);
            pieceDiv.textContent = cell.piece.name;
            if (playType === 'dual' && opponentColor && cell.piece.color === opponentColor) {
              pieceDiv.classList.add('dual-facing-opponent');
            }
            if (cell.revealing) {
              pieceDiv.classList.add('blind-revealing');
            }
          }

          if (selectedPos && selectedPos.r === r && selectedPos.c === c) {
            pieceDiv.classList.add('selected');
          }

          cellDiv.appendChild(pieceDiv);
        }

        container.appendChild(cellDiv);
      }
    }
  }

  function renderGraveyards() {
    const redChips = document.getElementById('chips-dead-red');
    const blackChips = document.getElementById('chips-dead-black');
    const redCount = document.getElementById('count-dead-red');
    const blackCount = document.getElementById('count-dead-black');

    if (redCount) redCount.textContent = deadPieces.red.length;
    if (blackCount) blackCount.textContent = deadPieces.black.length;

    if (redChips) {
      redChips.innerHTML = deadPieces.red.map(n => `<span class="dead-chip red">${n}</span>`).join('');
    }
    if (blackChips) {
      blackChips.innerHTML = deadPieces.black.map(n => `<span class="dead-chip black">${n}</span>`).join('');
    }
  }

  // 初始化統計與音效監聽
  window.addEventListener('touchstart', initAudioContext, { once: true, passive: true });
  window.addEventListener('click', initAudioContext, { once: true, passive: true });
  setTimeout(() => renderStatsUI(), 100);
  // 背景預先載入最新雲端排行榜
  fetchCloudLeaderboard();

  // --- 📜 遊戲發展與更新沿革彈窗 ---
  function openHistory() {
    initAudioContext();
    const modal = document.getElementById('modal-history');
    if (modal) modal.classList.add('active');
    playSynthSfx('move');
  }

  function closeHistory() {
    const modal = document.getElementById('modal-history');
    if (modal) modal.classList.remove('active');
  }

  // --- 供中國象棋模組 (xiangqi.js) 共用之語音結算 ---
  function playResultVoice(isWin) {
    const useChildVoice = Math.random() < 0.35;
    const seq = isWin
      ? (useChildVoice
        ? [{ label: '👧 Girl(Anna)', file: AUDIO_FILES.ana_win }, { label: '👦 Boy(Kevin)', file: AUDIO_FILES.eric_win }]
        : [{ label: '👩 Mother(Mom)', file: AUDIO_FILES.michelle_win }, { label: '👨 Father(Dad)', file: AUDIO_FILES.davis_win }])
      : (useChildVoice
        ? [{ label: '👦 Boy(Kevin)', file: AUDIO_FILES.eric_lose }, { label: '👧 Girl(Anna)', file: AUDIO_FILES.ana_lose }]
        : [{ label: '👩 Mother(Mom)', file: AUDIO_FILES.michelle_lose }, { label: '👨 Father(Dad)', file: AUDIO_FILES.davis_lose }]);
    playVoiceSequence(seq, null);
  }

  return {
    showScreen,
    playSfx: playSynthSfx,
    playResultVoice,
    openHistory,
    closeHistory,
    showHome,
    showOpponents,
    chooseRuleMode,
    setBoardSize,
    setPlayType,
    selectOpponent,
    startDualGameDirect,
    openRules,
    closeRules,
    switchRulesTab,
    openLeaderboard,
    closeLeaderboard,
    switchLeaderboardBoard,
    openStatsModal,
    closeStatsModal,
    submitScoreRecord,
    toggleSound,
    restartCurrentGame,
    finishCombo
  };
})();
