import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const GOMOKU_DIR = path.join(ROOT, 'gomoku');
const TILES_DIR = path.join(GOMOKU_DIR, 'tiles');
const STATE_PATH = path.join(GOMOKU_DIR, 'state.json');
const README_PATH = path.join(ROOT, 'README.md');

const SIZE = 9;
const COLS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
const STAR_POINTS = new Set(['2,2', '2,6', '4,4', '6,2', '6,6']); // C3, G3, E5, C7, G7
const REPO = 'downdawn/downdawn';

function generateTiles() {
  fs.mkdirSync(TILES_DIR, { recursive: true });
  const baseWood = `
    <rect width="40" height="40" fill="#E3BD76"/>
    <line x1="0" y1="7" x2="40" y2="7" stroke="#D5AA5C" stroke-width="1" opacity="0.45"/>
    <line x1="0" y1="29" x2="40" y2="29" stroke="#D5AA5C" stroke-width="1" opacity="0.45"/>
    <line x1="20" y1="0" x2="20" y2="40" stroke="#7A5A2B" stroke-width="1.4"/>
    <line x1="0" y1="20" x2="40" y2="20" stroke="#7A5A2B" stroke-width="1.4"/>`;

  const wrap = (inner) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">${baseWood}${inner}</svg>`;

  const blackStone = `
    <defs>
      <radialGradient id="bGrad" cx="35%" cy="30%" r="65%">
        <stop offset="0%" stop-color="#525866"/>
        <stop offset="45%" stop-color="#1A1D24"/>
        <stop offset="100%" stop-color="#090B0E"/>
      </radialGradient>
    </defs>
    <circle cx="21" cy="21.5" r="14.5" fill="#4A3416" opacity="0.32"/>
    <circle cx="20" cy="20" r="14.5" fill="url(#bGrad)"/>`;

  const whiteStone = `
    <defs>
      <radialGradient id="wGrad" cx="35%" cy="28%" r="70%">
        <stop offset="0%" stop-color="#FFFFFF"/>
        <stop offset="68%" stop-color="#ECEAE4"/>
        <stop offset="100%" stop-color="#C8C4BA"/>
      </radialGradient>
    </defs>
    <circle cx="21" cy="21.5" r="14.5" fill="#4A3416" opacity="0.28"/>
    <circle cx="20" cy="20" r="14.5" fill="url(#wGrad)" stroke="#B5AE9E" stroke-width="0.9"/>`;

  const tiles = {
    'empty.svg': wrap(''),
    'star.svg': wrap('<circle cx="20" cy="20" r="3.2" fill="#5D421B"/>'),
    'black.svg': wrap(blackStone),
    'white.svg': wrap(whiteStone),
    'black-last.svg': wrap(`${blackStone}<circle cx="20" cy="20" r="3.4" fill="#EF4444"/>`),
    'white-last.svg': wrap(`${whiteStone}<circle cx="20" cy="20" r="3.4" fill="#EF4444"/>`),
    'black-win.svg': wrap(`${blackStone}<circle cx="20" cy="20" r="15.8" fill="none" stroke="#F59E0B" stroke-width="2.4"/><circle cx="20" cy="20" r="3.5" fill="#FBBF24"/>`),
    'white-win.svg': wrap(`${whiteStone}<circle cx="20" cy="20" r="15.8" fill="none" stroke="#F59E0B" stroke-width="2.4"/><circle cx="20" cy="20" r="3.5" fill="#F59E0B"/>`)
  };

  for (const [name, svg] of Object.entries(tiles)) {
    fs.writeFileSync(path.join(TILES_DIR, name), svg, 'utf8');
  }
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
      message: `🎉 @${player} 执 ${stoneIcon} 落子 **${coord}**，五子连珠获胜！返回主页即可刷新查看获胜棋盘。`
    };
  }

  const isFull = state.board.every((r) => r.every((cell) => cell !== 0));
  if (isFull) {
    state.status = 'draw';
    state.completedGames += 1;
    return {
      ok: true,
      state,
      message: `🤝 @${player} 落子 **${coord}**，满盘平局！返回主页可开启新一局。`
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
  const winSet = new Set((state.winLine || []).map(([r, c]) => `${r},${c}`));
  const turnText = state.turn === 1 ? '⚫ 黑方' : '⚪ 白方';

  let statusLine;
  if (state.status === 'won') {
    const winSide = state.winner === 1 ? '⚫ 黑方' : '⚪ 白方';
    const newUrl = makeIssueUrl('gomoku:new', 'Just click "Submit new issue" to start a brand new Gomoku game!');
    statusLine = `🏆 **第 #${state.gameNumber} 局结束**：${winSide}（[@${state.winnerPlayer}](https://github.com/${state.winnerPlayer})）五子连珠获胜！ 👉 [**点此开启新一局**](${newUrl})`;
  } else if (state.status === 'draw') {
    const newUrl = makeIssueUrl('gomoku:new', 'Just click "Submit new issue" to start a brand new Gomoku game!');
    statusLine = `🤝 **第 #${state.gameNumber} 局平局**！ 👉 [**点此开启新一局**](${newUrl})`;
  } else {
    statusLine = `当前轮到 **${turnText}** 落子 · 点击棋盘上任意空交叉点，提交预填好的 Issue 即可自动落子！`;
  }

  const headerCells = COLS.map((c) => `<th>${c}</th>`).join('');
  const rowsHtml = state.board
    .map((rowArr, r) => {
      const cells = rowArr
        .map((cell, c) => {
          const coord = `${COLS[c]}${r + 1}`;
          const key = `${r},${c}`;
          const isLast = state.lastMove && state.lastMove.row === r && state.lastMove.col === c;
          const isWin = winSet.has(key);

          if (cell === 1) {
            const img = isWin ? 'black-win.svg' : isLast ? 'black-last.svg' : 'black.svg';
            return `<td style="padding:0"><img src="./gomoku/tiles/${img}" width="36" height="36" alt="${coord} Black"></td>`;
          }
          if (cell === 2) {
            const img = isWin ? 'white-win.svg' : isLast ? 'white-last.svg' : 'white.svg';
            return `<td style="padding:0"><img src="./gomoku/tiles/${img}" width="36" height="36" alt="${coord} White"></td>`;
          }

          const emptyImg = STAR_POINTS.has(key) ? 'star.svg' : 'empty.svg';
          if (state.status !== 'playing') {
            return `<td style="padding:0"><img src="./gomoku/tiles/${emptyImg}" width="36" height="36" alt="${coord}"></td>`;
          }
          const url = makeIssueUrl(
            `gomoku:move:${coord}`,
            `Just click "Submit new issue" below to place your stone at ${coord}!`
          );
          return `<td style="padding:0"><a href="${url}" title="落子 ${coord}"><img src="./gomoku/tiles/${emptyImg}" width="36" height="36" alt="落子 ${coord}"></a></td>`;
        })
        .join('');
      return `<tr><th>${r + 1}</th>${cells}<th>${r + 1}</th></tr>`;
    })
    .join('\n');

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

<div align="center">

<table>
<tr><th></th>${headerCells}<th></th></tr>
${rowsHtml}
<tr><th></th>${headerCells}<th></th></tr>
</table>

</div>

<details>
<summary>最近落子记录（点击展开）</summary>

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
  // 黑方已在 E5，接下来交替落子，直到白方在 D4,E4,F4,G4,H4 五子连珠
  const moves = [
    ['gomoku:move:D4', 'alice', true],
    ['gomoku:move:D4', 'bob', false], // 重复占用拦截
    ['gomoku:move:E6', 'alice', false], // 同人连下拦截
    ['gomoku:move:E6', 'bob', true],
    ['gomoku:move:E4', 'alice', true],
    ['gomoku:move:E7', 'bob', true],
    ['gomoku:move:F4', 'alice', true],
    ['gomoku:move:E8', 'bob', true],
    ['gomoku:move:G4', 'alice', true],
    ['gomoku:move:E9', 'bob', true], // 黑方 E5-E9 五连珠获胜！
    ['gomoku:move:A1', 'alice', false], // 结束后禁落子
    ['gomoku:new', 'alice', true] // 结束后开启新局
  ];
  for (const [cmd, user, expectOk] of moves) {
    const res = applyAction(st, cmd, user);
    st = res.state;
    if (res.ok !== expectOk) {
      throw new Error(`Test failed on ${cmd} by ${user}: got ok=${res.ok}, msg=${res.message}`);
    }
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
    generateTiles();
    const st = createInitialState();
    saveState(st);
    updateReadme(st);
    console.log('GOMOKU_INITIALIZED');
    return;
  }
  if (args.includes('--move')) {
    generateTiles();
    const title = process.env.ISSUE_TITLE || '';
    const user = process.env.ISSUE_USER || 'guest';
    const st = loadState();
    const res = applyAction(st, title, user);
    if (res.ok) {
      saveState(res.state);
      updateReadme(res.state);
    }
    const resultPath = process.env.GOMOKU_RESULT_FILE;
    if (resultPath) {
      fs.writeFileSync(resultPath, JSON.stringify({ ok: res.ok, ignored: Boolean(res.ignored), message: res.message }), 'utf8');
    }
    console.log(JSON.stringify({ ok: res.ok, ignored: Boolean(res.ignored), message: res.message }));
  }
}

main();
