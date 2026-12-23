import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const GOMOKU_DIR = path.join(ROOT, 'gomoku');
const BOARD_SVG_PATH = path.join(GOMOKU_DIR, 'board.svg');
const STATE_PATH = path.join(GOMOKU_DIR, 'state.json');
const README_PATH = path.join(ROOT, 'README.md');

const SIZE = 9;
const COLS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
const STAR_COORDS = [
  [2, 2],
  [2, 6],
  [4, 4],
  [6, 2],
  [6, 6]
];
const REPO = 'downdawn/downdawn';

export function renderBoardSvg(state) {
  const margin = 50;
  const step = 40;
  const gridEnd = margin + (SIZE - 1) * step; // 370

  // Subtle horizontal wood grain streaks clipped inside board rounded rect
  const grainLines = [
    28, 52, 79, 108, 134, 166, 195, 224, 256, 287, 318, 349, 382
  ]
    .map(
      (y, idx) =>
        `<path d="M 8 ${y} Q 140 ${y + (idx % 2 === 0 ? 2.5 : -2.5)} 260 ${y + (idx % 3 === 0 ? -2 : 2)} T 412 ${y}" fill="none" stroke="${
          idx % 2 === 0 ? '#C99848' : '#F2D69A'
        }" stroke-width="${idx % 3 === 0 ? 1.4 : 1}" opacity="${idx % 2 === 0 ? 0.24 : 0.22}"/>`
    )
    .join('\n    ');

  // Grid lines
  const gridLines = [];
  for (let i = 0; i < SIZE; i++) {
    const pos = margin + i * step;
    const isEdge = i === 0 || i === SIZE - 1;
    const sw = isEdge ? 2 : 1.15;
    const color = isEdge ? '#4E3515' : '#65461E';
    gridLines.push(
      `<line x1="${margin}" y1="${pos}" x2="${gridEnd}" y2="${pos}" stroke="${color}" stroke-width="${sw}" stroke-linecap="square"/>`
    );
    gridLines.push(
      `<line x1="${pos}" y1="${margin}" x2="${pos}" y2="${gridEnd}" stroke="${color}" stroke-width="${sw}" stroke-linecap="square"/>`
    );
  }

  // Star points (天元 & 四星位)
  const stars = STAR_COORDS.map(([r, c]) => {
    const cx = margin + c * step;
    const cy = margin + r * step;
    return `<circle cx="${cx}" cy="${cy}" r="3.6" fill="#4A3214"/>`;
  }).join('\n  ');

  // Engraved wooden bezel coordinates
  const labels = [];
  for (let c = 0; c < SIZE; c++) {
    const x = margin + c * step;
    labels.push(
      `<text x="${x}" y="29" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12.5" font-weight="700" fill="#6E4E24">${COLS[c]}</text>`
    );
    labels.push(
      `<text x="${x}" y="399" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12.5" font-weight="700" fill="#6E4E24">${COLS[c]}</text>`
    );
  }
  for (let r = 0; r < SIZE; r++) {
    const y = margin + r * step + 4.5;
    labels.push(
      `<text x="25" y="${y}" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12.5" font-weight="700" fill="#6E4E24">${r + 1}</text>`
    );
    labels.push(
      `<text x="395" y="${y}" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12.5" font-weight="700" fill="#6E4E24">${r + 1}</text>`
    );
  }

  // Optional winning line connector
  let winConnector = '';
  const winSet = new Set();
  if (state.winLine && state.winLine.length >= 5) {
    const sorted = [...state.winLine].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (const [r, c] of sorted) winSet.add(`${r},${c}`);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    winConnector = `<line x1="${margin + first[1] * step}" y1="${margin + first[0] * step}" x2="${margin + last[1] * step}" y2="${margin + last[0] * step}" stroke="#F59E0B" stroke-width="6" stroke-linecap="round" opacity="0.72"/>`;
  }

  // Stones
  const stones = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const cell = state.board[r][c];
      if (!cell) continue;
      const cx = margin + c * step;
      const cy = margin + r * step;
      const isLast = state.lastMove && state.lastMove.row === r && state.lastMove.col === c;
      const isWin = winSet.has(`${r},${c}`);

      // Soft contact shadow
      stones.push(
        `<circle cx="${cx + 2.2}" cy="${cy + 3.2}" r="16.2" fill="#3F270B" opacity="${cell === 1 ? 0.36 : 0.28}" filter="url(#stoneShadow)"/>`
      );

      if (cell === 1) {
        stones.push(
          `<circle cx="${cx}" cy="${cy}" r="16.2" fill="url(#blackStone)"/>`
        );
        stones.push(
          `<ellipse cx="${cx - 5.2}" cy="${cy - 5.8}" rx="4.6" ry="2.6" transform="rotate(-35 ${cx - 5.2} ${cy - 5.8})" fill="#FFFFFF" opacity="0.22"/>`
        );
      } else {
        stones.push(
          `<circle cx="${cx}" cy="${cy}" r="16.2" fill="url(#whiteStone)" stroke="#B7AEA0" stroke-width="0.9"/>`
        );
        stones.push(
          `<ellipse cx="${cx - 5.2}" cy="${cy - 5.8}" rx="4.4" ry="2.4" transform="rotate(-35 ${cx - 5.2} ${cy - 5.8})" fill="#FFFFFF" opacity="0.65"/>`
        );
      }

      if (isWin) {
        stones.push(
          `<circle cx="${cx}" cy="${cy}" r="17.6" fill="none" stroke="#F59E0B" stroke-width="2.4"/>`
        );
      }
      if (isLast) {
        stones.push(
          `<circle cx="${cx}" cy="${cy}" r="4.2" fill="#EF4444" stroke="${cell === 1 ? '#FEE2E2' : '#FFFFFF'}" stroke-width="1.4"/>`
        );
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="420" viewBox="0 0 420 420" role="img" aria-label="9x9 Community Gomoku Board">
  <defs>
    <linearGradient id="woodBase" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ECCD8E"/>
      <stop offset="52%" stop-color="#DFB66A"/>
      <stop offset="100%" stop-color="#CEA050"/>
    </linearGradient>
    <radialGradient id="blackStone" cx="32%" cy="28%" r="70%">
      <stop offset="0%" stop-color="#586070"/>
      <stop offset="42%" stop-color="#1E222A"/>
      <stop offset="100%" stop-color="#090B0F"/>
    </radialGradient>
    <radialGradient id="whiteStone" cx="32%" cy="26%" r="72%">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="68%" stop-color="#F1EFE9"/>
      <stop offset="100%" stop-color="#C9C3B6"/>
    </radialGradient>
    <filter id="stoneShadow" x="-25%" y="-25%" width="150%" height="150%">
      <feGaussianBlur stdDeviation="1.4"/>
    </filter>
    <clipPath id="boardClip">
      <rect x="6" y="6" width="408" height="408" rx="14"/>
    </clipPath>
  </defs>

  <!-- Outer Board Frame -->
  <rect x="6" y="6" width="408" height="408" rx="14" fill="url(#woodBase)" stroke="#AF8138" stroke-width="2"/>
  <g clip-path="url(#boardClip)">
    ${grainLines}
  </g>
  <rect x="8" y="8" width="404" height="404" rx="12" fill="none" stroke="#F7E1B2" stroke-width="1.1" opacity="0.55"/>

  <!-- Grid & Star Points -->
  ${gridLines.join('\n  ')}
  ${stars}

  <!-- Coordinates -->
  ${labels.join('\n  ')}

  <!-- Win Line & Stones -->
  ${winConnector}
  ${stones.join('\n  ')}
</svg>
`;
}

function writeBoardSvg(state) {
  fs.mkdirSync(GOMOKU_DIR, { recursive: true });
  fs.writeFileSync(BOARD_SVG_PATH, renderBoardSvg(state), 'utf8');
}

export function createInitialState(prevStats = null) {
  const board = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
  // 默认黑子先落天元 E5，让第一位路人打开主页直接有招可应
  board[4][4] = 1;
  return {
    gameNumber: prevStats ? prevStats.gameNumber + 1 : 1,
    board,
    turn: 2, // 1=黑, 2=白
    status: 'playing', // playing | won | draw
    winner: null,
    winnerPlayer: null,
    winLine: [],
    lastMove: { row: 4, col: 4, coord: 'E5', stone: 1, player: 'downdawn' },
    lastPlayer: 'downdawn',
    movesInGame: 1,
    totalMoves: prevStats ? prevStats.totalMoves : 1,
    completedGames: prevStats ? prevStats.completedGames : 0,
    players: prevStats ? prevStats.players : ['downdawn'],
    recentMoves: [
      { coord: 'E5', stone: 1, player: 'downdawn', game: prevStats ? prevStats.gameNumber + 1 : 1 }
    ]
  };
}

function loadState() {
  if (!fs.existsSync(STATE_PATH)) {
    const init = createInitialState();
    saveState(init);
    return init;
  }
  return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
}

function saveState(state) {
  fs.mkdirSync(GOMOKU_DIR, { recursive: true });
  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2) + '\n', 'utf8');
}

function checkWin(board, r, c, stone) {
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1]
  ];
  for (const [dr, dc] of dirs) {
    const line = [[r, c]];
    for (const sign of [-1, 1]) {
      let nr = r + dr * sign;
      let nc = c + dc * sign;
      while (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === stone) {
        line.push([nr, nc]);
        nr += dr * sign;
        nc += dc * sign;
      }
    }
    if (line.length >= 5) return line;
  }
  return null;
}

export function applyAction(state, rawTitle, rawPlayer) {
  const player = String(rawPlayer || 'guest').replace(/[^a-zA-Z0-9-]/g, '');
  const title = String(rawTitle || '').trim();

  if (/^gomoku:new$/i.test(title)) {
    if (state.status === 'playing' && player.toLowerCase() !== 'downdawn') {
      return {
        ok: false,
        state,
        message: '当前对局正在进行中，只有分出胜负后才能开启新一局！欢迎直接点击空位落子参与本局。'
      };
    }
    const next = createInitialState({
      gameNumber: state.gameNumber,
      totalMoves: state.totalMoves,
      completedGames: state.completedGames,
      players: state.players
    });
    return { ok: true, state: next, message: `已开启第 #${next.gameNumber} 局五子棋，黑方先手天元 E5，轮到白方落子！` };
  }

  const m = title.match(/^gomoku:move:([A-I])([1-9])$/i);
  if (!m) {
    return { ok: false, ignored: true, state, message: '非五子棋指令，已忽略。' };
  }

  if (state.status !== 'playing') {
    return {
      ok: false,
      state,
      message: '本局已经结束啦！请返回主页点击「开启新一局」再战。'
    };
  }

  const col = COLS.indexOf(m[1].toUpperCase());
  const row = Number(m[2]) - 1;
  const coord = `${COLS[col]}${row + 1}`;

  if (state.board[row][col] !== 0) {
    return {
      ok: false,
      state,
      message: `位置 ${coord} 已经有棋子了，请刷新主页选择其他空位！`
    };
  }

  if (state.lastPlayer && state.lastPlayer.toLowerCase() === player.toLowerCase() && player.toLowerCase() !== 'downdawn') {
    return {
      ok: false,
      state,
      message: `@${player} 上一步刚由你落子，把这一步机会留给下一位路人吧！`
    };
  }

  const stone = state.turn;
  state.board[row][col] = stone;
  state.lastMove = { row, col, coord, stone, player };
  state.lastPlayer = player;
  state.movesInGame += 1;
  state.totalMoves += 1;
  if (!state.players.includes(player)) state.players.push(player);
  state.recentMoves.unshift({ coord, stone, player, game: state.gameNumber });
  state.recentMoves = state.recentMoves.slice(0, 6);

  const winLine = checkWin(state.board, row, col, stone);
  const stoneIcon = stone === 1 ? '⚫ 黑方' : '⚪ 白方';

  if (winLine) {
    state.status = 'won';
    state.winner = stone;
    state.winnerPlayer = player;
    state.winLine = winLine;
    state.completedGames += 1;
    return {
      ok: true,
      state,
      message: `🎉 @${player} 执 ${stoneIcon} 落子 **${coord}**，五子连珠获胜！返回 [主页](https://github.com/${REPO}) 刷新查看获胜棋盘。`
    };
  }

  const isFull = state.board.every((r) => r.every((cell) => cell !== 0));
  if (isFull) {
    state.status = 'draw';
    state.completedGames += 1;
    return {
      ok: true,
      state,
      message: `🤝 @${player} 落子 **${coord}**，满盘平局！返回 [主页](https://github.com/${REPO}) 可开启新一局。`
    };
  }

  state.turn = stone === 1 ? 2 : 1;
  return {
    ok: true,
    state,
    message: `✅ @${player} 执 ${stoneIcon} 落子 **${coord}** 成功！返回 [主页](https://github.com/${REPO}) 刷新查看最新棋盘。`
  };
}

function makeIssueUrl(title, body) {
  return `https://github.com/${REPO}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}

export function renderGomokuMarkdown(state) {
  const turnText = state.turn === 1 ? '⚫ 黑方' : '⚪ 白方';
  const boardUrl = `https://raw.githubusercontent.com/${REPO}/main/gomoku/board.svg?v=${state.gameNumber}-${state.movesInGame}`;

  let statusLine;
  let padHeader;
  if (state.status === 'won') {
    const winSide = state.winner === 1 ? '⚫ 黑方' : '⚪ 白方';
    const newUrl = makeIssueUrl('gomoku:new', 'Just click "Submit new issue" to start a brand new Gomoku game!');
    statusLine = `🏆 **第 #${state.gameNumber} 局结束**：${winSide}（[@${state.winnerPlayer}](https://github.com/${state.winnerPlayer})）五子连珠获胜！ 👉 [**点此开启新一局**](${newUrl})`;
    padHeader = `<b>🏆 第 #${state.gameNumber} 局已结束</b> · <a href="${newUrl}">开启新一局</a>`;
  } else if (state.status === 'draw') {
    const newUrl = makeIssueUrl('gomoku:new', 'Just click "Submit new issue" to start a brand new Gomoku game!');
    statusLine = `🤝 **第 #${state.gameNumber} 局平局**！ 👉 [**点此开启新一局**](${newUrl})`;
    padHeader = `<b>🤝 本局平局</b> · <a href="${newUrl}">开启新一局</a>`;
  } else {
    statusLine = `当前轮到 **${turnText}** 落子 · 点击右侧任意空位坐标，提交预填好的 Issue 即可自动落子！`;
    padHeader = `<b>🎯 点击坐标落子</b>（轮到 <b>${turnText}</b>）`;
  }

  const padRows = state.board
    .map((rowArr, r) => {
      const cells = rowArr
        .map((cell, c) => {
          const coord = `${COLS[c]}${r + 1}`;
          if (cell === 1) return `<code>⚫</code>`;
          if (cell === 2) return `<code>⚪</code>`;
          if (state.status !== 'playing') return `<code>${coord}</code>`;
          const url = makeIssueUrl(
            `gomoku:move:${coord}`,
            `Just click "Submit new issue" below to place your stone at ${coord}!`
          );
          return `<a href="${url}" title="落子 ${coord}"><code>${coord}</code></a>`;
        })
        .join(' ');
      return `<b>${r + 1}</b>&nbsp;&nbsp;${cells}`;
    })
    .join('<br>\n');

  const lastEntries = (state.recentMoves || [])
    .slice(0, 3)
    .map((m) => `${m.stone === 1 ? '⚫' : '⚪'} <b>${m.coord}</b> (<a href="https://github.com/${m.player}">@${m.player}</a>)`)
    .join(' · ');

  const recentRows = (state.recentMoves || [])
    .slice(0, 5)
    .map((m) => {
      const side = m.stone === 1 ? '⚫' : '⚪';
      return `| ${side} | **${m.coord}** | [@${m.player}](https://github.com/${m.player}) | #${m.game} |`;
    })
    .join('\n');

  return `<!-- GOMOKU:START -->
## ⚫⚪ Community Gomoku · 主页五子棋（9×9）

<p>
  <img src="https://img.shields.io/badge/Game-%23${state.gameNumber}-2563EB?style=flat-square" alt="Game" />
  <img src="https://img.shields.io/badge/Moves_Played-${state.totalMoves}-0EA5E9?style=flat-square" alt="Moves" />
  <img src="https://img.shields.io/badge/Completed_Games-${state.completedGames}-10B981?style=flat-square" alt="Completed" />
  <img src="https://img.shields.io/badge/Players-${state.players.length}-F59E0B?style=flat-square" alt="Players" />
</p>

${statusLine}

<table>
<tr>
<td align="center" valign="middle">
<img src="${boardUrl}" width="340" height="340" alt="9x9 Community Gomoku Board" />
</td>
<td valign="middle">
<p>${padHeader}</p>
<p>
${padRows}
</p>
<sub>📜 最近：${lastEntries}</sub>
</td>
</tr>
</table>

<details>
<summary>查看最近落子记录</summary>

| 执子 | 坐标 | 玩家 | 局次 |
| :---: | :---: | :---: | :---: |
${recentRows}

</details>
<!-- GOMOKU:END -->`;
}

export function updateReadme(state) {
  const readme = fs.readFileSync(README_PATH, 'utf8');
  const block = renderGomokuMarkdown(state);
  const re = /<!-- GOMOKU:START -->[\s\S]*?<!-- GOMOKU:END -->/;
  if (!re.test(readme)) {
    throw new Error('Missing <!-- GOMOKU:START --> / <!-- GOMOKU:END --> markers in README.md');
  }
  fs.writeFileSync(README_PATH, readme.replace(re, block), 'utf8');
}

function runSelfTest() {
  let st = createInitialState();
  const moves = [
    ['gomoku:move:D4', 'alice', true],
    ['gomoku:move:D4', 'bob', false],
    ['gomoku:move:E6', 'alice', false],
    ['gomoku:move:E6', 'bob', true],
    ['gomoku:move:E4', 'alice', true],
    ['gomoku:move:E7', 'bob', true],
    ['gomoku:move:F4', 'alice', true],
    ['gomoku:move:E8', 'bob', true],
    ['gomoku:move:G4', 'alice', true],
    ['gomoku:move:E9', 'bob', true], // 黑方 E5-E9 五连珠获胜
    ['gomoku:move:A1', 'alice', false],
    ['gomoku:new', 'alice', true]
  ];
  for (const [cmd, user, expectOk] of moves) {
    const res = applyAction(st, cmd, user);
    st = res.state;
    if (res.ok !== expectOk) {
      throw new Error(`Test failed on ${cmd} by ${user}: got ok=${res.ok}, msg=${res.message}`);
    }
  }
  const svg = renderBoardSvg(st);
  if (!svg.includes('<svg') || !svg.includes('url(#blackStone)')) {
    throw new Error('Board SVG verification failed');
  }
  if (st.gameNumber !== 2 || st.status !== 'playing' || st.completedGames !== 1) {
    throw new Error(`Unexpected final test state: ${JSON.stringify(st)}`);
  }
  console.log('GOMOKU_SELF_TEST_PASSED');
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--test')) {
    runSelfTest();
    return;
  }
  if (args.includes('--init')) {
    const st = createInitialState();
    saveState(st);
    writeBoardSvg(st);
    updateReadme(st);
    console.log('GOMOKU_INITIALIZED');
    return;
  }
  if (args.includes('--move')) {
    const title = process.env.ISSUE_TITLE || '';
    const user = process.env.ISSUE_USER || 'guest';
    const st = loadState();
    const res = applyAction(st, title, user);
    if (res.ok) {
      saveState(res.state);
      writeBoardSvg(res.state);
      updateReadme(res.state);
    }
    const resultPath = process.env.GOMOKU_RESULT_FILE;
    if (resultPath) {
      fs.writeFileSync(
        resultPath,
        JSON.stringify({ ok: res.ok, ignored: Boolean(res.ignored), message: res.message }),
        'utf8'
      );
    }
    console.log(JSON.stringify({ ok: res.ok, ignored: Boolean(res.ignored), message: res.message }));
  }
}

main();
