import { mkdir, readFile, readdir, unlink, writeFile, access } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import subsetFont from 'subset-font';
import config from './config.json' with { type: 'json' };
import { buildPortraitGrids } from './portrait.mjs';
import { getIconSvg } from './icons.mjs';

const ROOT = process.cwd();
const CARDS_DIR = resolve(ROOT, 'profile/cards');
const FONT_REGULAR_PATH = resolve(
  ROOT,
  'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2'
);
const FONT_BOLD_PATH = resolve(
  ROOT,
  'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2'
);

const ANIM_DURATION = Number(config.animation?.durationSeconds || 11);

const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');

const fmt = (n) => Number(n || 0).toLocaleString('en-US');
const r2 = (n) => Math.round(n * 100) / 100;

function shortHash(text) {
  let h = 0x811c9dc5;
  for (const ch of String(text)) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(7, '0').slice(0, 7);
}

function wrapLines(text, maxChars, maxLines = 3) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > maxChars && current) {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) {
        // Remaining text on last allowed line, truncated cleanly if still long
        continue;
      }
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    const last = kept[maxLines - 1];
    kept[maxLines - 1] = last.length > maxChars - 1 ? `${last.slice(0, maxChars - 1)}…` : `${last}…`;
    return kept;
  }
  if (lines.length === maxLines && lines[maxLines - 1].length > maxChars) {
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, maxChars - 1)}…`;
  }
  return lines;
}

function buildSampleData() {
  const weeks = Array.from({ length: 53 }, (_, w) => ({
    contributionDays: Array.from({ length: 7 }, (_, d) => {
      const date = new Date(Date.UTC(2026, 0, 4 + w * 7 + d)).toISOString().slice(0, 10);
      const count = (w * 13 + d * 7 + w * d) % 7 === 0 ? 0 : ((w * 3 + d * 5) % 6) + 1;
      return { date, contributionCount: count };
    })
  }));
  const allDays = weeks.flatMap((w) => w.contributionDays);
  const totalContributions = allDays.reduce((sum, d) => sum + d.contributionCount, 0);

  // Compute exact streaks for the sample calendar so displayed dates and counts match the grid.
  let bestRun = [];
  let run = [];
  for (const day of allDays) {
    if (day.contributionCount > 0) run.push(day);
    else {
      if (run.length > bestRun.length) bestRun = run;
      run = [];
    }
  }
  if (run.length > bestRun.length) bestRun = run;

  let currentRun = [];
  for (let i = allDays.length - 1; i >= 0; i--) {
    if (allDays[i].contributionCount > 0) currentRun.unshift(allDays[i]);
    else break;
  }

  return {
    commits: 142,
    pullRequests: 16,
    issues: 11,
    stars: 24,
    repos: 10,
    currentStreak: currentRun.length,
    currentStreakStart: currentRun[0]?.date || null,
    currentStreakEnd: currentRun.at(-1)?.date || null,
    longestStreak: bestRun.length,
    longestStreakStart: bestRun[0]?.date || null,
    longestStreakEnd: bestRun.at(-1)?.date || null,
    languages: [
      { name: 'HTML', size: 44 },
      { name: 'CSS', size: 26 },
      { name: 'TypeScript', size: 16 },
      { name: 'JavaScript', size: 10 },
      { name: 'Python', size: 4 }
    ],
    contributions: { totalContributions, weeks }
  };
}

let liveData = null;
try {
  liveData = JSON.parse(await readFile(resolve(ROOT, 'profile/data/github.json'), 'utf8'));
} catch {
  liveData = null;
}

const isSample = !liveData;
const data = liveData || buildSampleData();

const [regularFontBuf, boldFontBuf] = await Promise.all([
  readFile(FONT_REGULAR_PATH),
  readFile(FONT_BOLD_PATH)
]);

const fontCache = new Map();
async function getSubsetCss(textContent) {
  const uniqueChars = [...new Set(` ${textContent}…⌖↗·/()-:>`)].sort().join('');
  if (fontCache.has(uniqueChars)) return fontCache.get(uniqueChars);

  const [regSub, boldSub] = await Promise.all([
    subsetFont(regularFontBuf, uniqueChars, { targetFormat: 'woff2' }),
    subsetFont(boldFontBuf, uniqueChars, { targetFormat: 'woff2' })
  ]);

  const css =
    `@font-face{font-family:'JetBrainsMono';src:url(data:font/woff2;base64,${Buffer.from(regSub).toString('base64')}) format('woff2');font-weight:400;font-style:normal}` +
    `@font-face{font-family:'JetBrainsMono';src:url(data:font/woff2;base64,${Buffer.from(boldSub).toString('base64')}) format('woff2');font-weight:700;font-style:normal}`;
  fontCache.set(uniqueChars, css);
  return css;
}

async function svgDocument(w, h, body, themeName, collectedText, extraCss = '', extraDefs = '') {
  const t = config.theme[themeName];
  const fontCss = await getSubsetCss(collectedText);
  const d = `${ANIM_DURATION}s`;
  const css =
    `${fontCss}` +
    `*{box-sizing:border-box}` +
    `.mono{font-family:'JetBrainsMono','JetBrains Mono',monospace}` +
    `.card{fill:${t.card};stroke:${t.border};stroke-width:2}` +
    `.text{fill:${t.text}}.muted{fill:${t.muted}}.accent{fill:${t.squares[3]}}` +
    `.tile{transform-box:fill-box;transform-origin:center;animation:tileCycle ${d} ease-in-out infinite}` +
    `.reveal{transform-box:fill-box;transform-origin:center;animation:revealCycle ${d} ease-in-out infinite}` +
    `.flip{transform-box:fill-box;transform-origin:center;animation:flipCycle ${d} ease-in-out infinite}` +
    `.drop{transform-box:fill-box;transform-origin:bottom center;animation:dropCycle ${d} ease-in-out infinite}` +
    `.branch-line{stroke-dashoffset:0;animation:branchDraw ${d} ease-in-out infinite}` +
    `.streak-hi{transform-box:fill-box;transform-origin:center;animation:streakPulse ${d} ease-in-out infinite}` +
    `.sweep{animation:lightSweep ${d} ease-in-out infinite}` +
    `@keyframes tileCycle{0%,3%{opacity:1;transform:scale(1)}10%,16%{opacity:.08;transform:scale(.62)}26%{opacity:1;transform:scale(1.06)}32%,95%{opacity:1;transform:scale(1)}100%{opacity:1;transform:scale(1)}}` +
    `@keyframes revealCycle{0%,3%{opacity:1;transform:scale(1)}10%,16%{opacity:.08;transform:scale(.76)}28%{opacity:1;transform:scale(1.04)}34%,95%{opacity:1;transform:scale(1)}100%{opacity:1;transform:scale(1)}}` +
    `@keyframes flipCycle{0%,3%{opacity:1;transform:rotateY(0deg) scale(1)}10%,16%{opacity:.1;transform:rotateY(88deg) scale(.9)}30%,95%{opacity:1;transform:rotateY(0deg) scale(1)}100%{opacity:1;transform:rotateY(0deg) scale(1)}}` +
    `@keyframes dropCycle{0%,3%{opacity:1;transform:translateY(0) scaleY(1)}10%,16%{opacity:0;transform:translateY(-28px) scaleY(.8)}28%{opacity:1;transform:translateY(2px) scaleY(1.02)}34%,95%{opacity:1;transform:translateY(0) scaleY(1)}100%{opacity:1;transform:translateY(0) scaleY(1)}}` +
    `@keyframes branchDraw{0%,3%{stroke-dashoffset:0}10%,16%{stroke-dashoffset:320}36%,95%{stroke-dashoffset:0}100%{stroke-dashoffset:0}}` +
    `@keyframes streakPulse{0%,3%{opacity:1;transform:scale(1)}10%,16%{opacity:.12;transform:scale(.7)}28%{opacity:1;transform:scale(1.14)}35%,95%{opacity:1;transform:scale(1)}100%{opacity:1;transform:scale(1)}}` +
    `@keyframes lightSweep{0%,28%{transform:translateX(-260px);opacity:0}40%{opacity:.6}56%{transform:translateX(940px);opacity:0}100%{transform:translateX(940px);opacity:0}}` +
    `@media(prefers-reduced-motion:reduce){.tile,.reveal,.flip,.drop,.branch-line,.streak-hi{animation:none!important;opacity:1!important;transform:none!important;stroke-dashoffset:0!important}.sweep{display:none!important}}` +
    extraCss;

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img">\n` +
    `<defs><style>${css}</style><clipPath id="cardClip"><rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="22"/></clipPath>${extraDefs}</defs>\n` +
    `<g clip-path="url(#cardClip)"><rect class="card" x="1" y="1" width="${w - 2}" height="${h - 2}" rx="22"/>${body}</g>\n</svg>\n`
  );
}

function sq(x, y, size, fill, delay = 0, rx = 2.5, klass = 'tile', opacity = 1, extraAttrs = '', height = size) {
  const rect = `<rect class="${klass}" x="${r2(x)}" y="${r2(y)}" width="${r2(size)}" height="${r2(height)}" rx="${r2(rx)}" fill="${fill}" style="animation-delay:${r2(delay)}s"${extraAttrs}/>`;
  return opacity !== 1 ? `<g opacity="${opacity}">${rect}</g>` : rect;
}

function txt(x, y, value, size = 14, fillClass = 'text', weight = 400, attrs = '') {
  return `<text class="mono ${fillClass}" x="${r2(x)}" y="${r2(y)}" font-size="${size}" font-weight="${weight}"${attrs}>${esc(value)}</text>`;
}

const PIXEL_FONT_5X7 = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  ' ': ['000', '000', '000', '000', '000', '000', '000']
};

function renderHeaderCard(themeName, portraitGrids) {
  const t = config.theme[themeName];
  const grid = portraitGrids[themeName];
  const texts = [];

  // 1. Left 40x40 pixel-grid portrait (x=46, y=42, pitch=8.4, size=6.8 -> 334.4 x 334.4)
  const pX = 46;
  const pY = 43;
  const pPitch = 8.4;
  const pCell = 6.7;
  let portraitSvg = `<rect x="${pX - 10}" y="${pY - 10}" width="${r2(40 * pPitch + 18)}" height="${r2(40 * pPitch + 18)}" rx="16" fill="${t.card}" stroke="${t.border}" stroke-width="1.5"/>`;
  for (const cell of grid) {
    const cx = pX + cell.x * pPitch;
    const cy = pY + cell.y * pPitch;
    const delay = cell.x * 0.016 + cell.y * 0.022;
    portraitSvg += sq(cx, cy, pCell, cell.fill, delay, 1.5, 'tile', cell.opacity);
  }

  // 2. Right section (x=426..1234, width 808)
  const rx = 426;
  const eyebrowLeft = 'PORTFOLIO // MUSTAFALOWNA.COM';
  const eyebrowRight = config.location.toUpperCase();
  texts.push(eyebrowLeft, eyebrowRight);

  let rightSvg =
    `<rect x="${rx}" y="44" width="10" height="10" rx="2.5" fill="${t.squares[3]}" class="tile" style="animation-delay:0.05s"/>` +
    txt(rx + 18, 53, eyebrowLeft, 11, 'muted', 700, ' letter-spacing="1.2"') +
    txt(1234, 53, eyebrowRight, 11, 'muted', 400, ' text-anchor="end" letter-spacing="1"');

  // Contribution-grid background + 5x7 MUSTAFA LOWNA pixel typography
  const displayName = String(config.fullName || 'MUSTAFA LOWNA').toUpperCase();
  const charCols = [...displayName].map((ch) => (PIXEL_FONT_5X7[ch] || PIXEL_FONT_5X7[' '])[0].length);
  const nameTotalCols = charCols.reduce((a, b) => a + b, 0) + (charCols.length - 1); // 73 cols for MUSTAFA LOWNA
  const bgCols = nameTotalCols + 2; // 75 cols
  const bgRows = 9;
  const unit = 8.4;
  const gap = 2.2;
  const pitch = unit + gap; // 10.6 -> 75*10.6 - 2.2 = 792.8px
  const gridLeft = rx + 6;
  const gridTop = 76;
  const gridW = bgCols * pitch - gap;
  const gridH = bgRows * pitch - gap;

  // Contribution-grid ambient background matrix (non-periodic scatter)
  for (let row = 0; row < bgRows; row++) {
    for (let col = 0; col < bgCols; col++) {
      const seed = (((col + 3) * 37 + (row + 5) * 73) ^ ((col + 1) * (row + 2) * 19)) % 11;
      const bgFill = seed === 0 ? t.squares[1] : t.squares[0];
      const bgOpacity = seed === 0 ? 0.55 : 0.4;
      rightSvg += sq(
        gridLeft + col * pitch,
        gridTop + row * pitch,
        unit,
        bgFill,
        col * 0.008 + row * 0.02,
        1.8,
        'tile',
        bgOpacity
      );
    }
  }

  // Sequential letter-by-letter MUSTAFA LOWNA pixel illumination
  let colCursor = 1;
  [...displayName].forEach((ch, charIdx) => {
    const glyph = PIXEL_FONT_5X7[ch] || PIXEL_FONT_5X7[' '];
    const wCols = glyph[0].length;
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < wCols; c++) {
        if (glyph[r][c] === '1') {
          const px = gridLeft + (colCursor + c) * pitch;
          const py = gridTop + (1 + r) * pitch;
          const delay = 0.08 + charIdx * 0.095 + c * 0.014 + r * 0.008;
          const fill = r < 2 || r > 5 ? t.squares[4] : t.squares[3];
          rightSvg += sq(px, py, unit, fill, delay, 1.8, 'reveal');
        }
      }
    }
    colCursor += wCols + 1;
  });

  // Subtle light sweep clipped to the pixel-name grid
  const extraDefs =
    `<clipPath id="nameGridClip"><rect x="${gridLeft}" y="${gridTop}" width="${r2(gridW)}" height="${r2(gridH)}" rx="6"/></clipPath>` +
    `<linearGradient id="sweepGrad" x1="0" y1="0" x2="1" y2="0">` +
    `<stop offset="0%" stop-color="${t.card}" stop-opacity="0"/>` +
    `<stop offset="50%" stop-color="${t.squares[4]}" stop-opacity="${themeName === 'dark' ? '0.45' : '0.32'}"/>` +
    `<stop offset="100%" stop-color="${t.card}" stop-opacity="0"/></linearGradient>`;

  rightSvg += `<g clip-path="url(#nameGridClip)"><rect class="sweep" x="${gridLeft - 140}" y="${gridTop - 10}" width="160" height="${r2(gridH + 20)}" transform="skewX(-18)" fill="url(#sweepGrad)"/></g>`;

  // Identity, Role, Bio, and Verified Metadata Bar
  const roleLines = wrapLines(config.role, 64, 2);
  const bioLines = wrapLines(config.bio, 72, 2);
  const nameTag = `${config.fullName}  ·  @${config.githubUsername}`;
  texts.push(nameTag, ...roleLines, ...bioLines);

  rightSvg += `<line x1="${rx}" y1="194" x2="1234" y2="194" stroke="${t.border}" stroke-width="1"/>`;
  rightSvg += `<rect x="${rx}" y="210" width="5" height="46" rx="2.5" fill="${t.squares[3]}"/>`;
  rightSvg += txt(rx + 18, 224, nameTag, 13, 'accent', 700, ' letter-spacing="1.1"');
  roleLines.forEach((line, idx) => {
    rightSvg += txt(rx + 18, 248 + idx * 21, line, 15, 'text', 700);
  });

  const bioStartY = 248 + roleLines.length * 21 + 14;
  bioLines.forEach((line, idx) => {
    rightSvg += txt(rx, bioStartY + idx * 20, line, 13, 'muted', 400);
  });

  // Bottom metadata strip
  const websiteLabel = config.website.replace(/^https?:\/\/(www\.)?/, '');
  const locPill = `⌖ ${config.location}`;
  const webPill = `↗ ${websiteLabel}`;
  const sincePill = `EST. ${config.startedYear}`;
  texts.push(locPill, webPill, sincePill);

  rightSvg += `<line x1="${rx}" y1="342" x2="1234" y2="342" stroke="${t.border}" stroke-width="1"/>`;
  rightSvg += sq(rx, 360, 10, t.squares[4], 0.2, 2.5, 'tile');
  rightSvg += txt(rx + 18, 369, locPill, 12, 'muted', 400);
  rightSvg += sq(rx + 318, 360, 10, t.squares[3], 0.35, 2.5, 'tile');
  rightSvg += txt(rx + 336, 369, webPill, 12, 'text', 700);
  rightSvg += txt(1234, 369, sincePill, 11, 'muted', 700, ' text-anchor="end" letter-spacing="1"');

  return {
    w: 1280,
    h: 420,
    body: portraitSvg + rightSvg,
    text: texts.join(' '),
    extraDefs
  };
}

function renderAboutCard(themeName) {
  const t = config.theme[themeName];
  const texts = ['$ git log --graph --abbrev-commit --oneline', 'DEVELOPMENT JOURNEY  /  FOUR RECENT COMMITS', '(HEAD -> main)'];

  let body =
    txt(38, 44, '$ git log --graph --abbrev-commit --oneline', 17, 'text', 700) +
    txt(38, 68, 'DEVELOPMENT JOURNEY  /  FOUR RECENT COMMITS', 11, 'muted', 400, ' letter-spacing="0.8"');

  // Top-right 4-square terminal indicator
  for (let i = 0; i < 4; i++) {
    body += sq(1168 + i * 20, 32, 12, t.squares[i + 1], i * 0.12, 3, 'tile');
  }
  body += `<line x1="38" y1="86" x2="1242" y2="86" stroke="${t.border}" stroke-width="1"/>`;

  const commits = (config.about || []).slice(0, 4);
  const startY = 124;
  const rowStep = 76;
  const endY = startY + (commits.length - 1) * rowStep;
  const lineLen = endY - 102;

  // Vertical branch line drawing downward
  body += `<path class="branch-line" d="M58 102 V${endY}" stroke="${t.squares[2]}" stroke-width="3" stroke-linecap="round" fill="none" stroke-dasharray="${lineLen}" stroke-dashoffset="0"/>`;

  commits.forEach((entry, idx) => {
    const y = startY + idx * rowStep;
    const h = shortHash(entry.message);
    const lines = wrapLines(entry.message, 84, 2);
    const dateStr = String(entry.date || '');
    const delay = r2(0.12 + idx * 0.24);
    texts.push(h, dateStr, ...lines);

    // Commit square node
    body += sq(50, y - 8, 16, idx === 0 ? t.squares[4] : t.squares[3], delay, 4, 'tile');
    body += `<g class="reveal" style="animation-delay:${delay}s">`;
    // Commit hash
    body += txt(82, y + 4, h, 12.5, 'accent', 700);

    if (idx === 0) {
      body += `<rect x="152" y="${y - 11}" width="118" height="20" rx="5" fill="${t.squares[0]}" stroke="${t.border}" stroke-width="1"/>`;
      body += txt(211, y + 3, '(HEAD -> main)', 10.5, 'text', 700, ' text-anchor="middle"');
    }

    const msgX = idx === 0 ? 286 : 152;
    const maxChars = idx === 0 ? 72 : 84;
    const wrapped = wrapLines(entry.message, maxChars, 2);
    wrapped.forEach((line, li) => {
      body += txt(msgX, y + 4 + li * 21, line, 13.5, 'text', li === 0 ? 700 : 400);
    });

    // Right-aligned editable date pill
    const pillW = Math.max(88, dateStr.length * 8.5 + 24);
    const pillX = 1242 - pillW;
    body += `<rect x="${pillX}" y="${y - 12}" width="${pillW}" height="24" rx="6" fill="${t.squares[0]}"/>`;
    body += txt(pillX + pillW / 2, y + 4, dateStr, 11, 'muted', 700, ' text-anchor="middle"');
    body += `</g>`;
  });

  return { w: 1280, h: 416, body, text: texts.join(' ') };
}

function renderStackCard(themeName) {
  const t = config.theme[themeName];
  const items = config.stack || [];
  const texts = ['TECH STACK & CREATIVE TOOLKIT', 'DEVELOPMENT & DESIGN TOOLS  ·  8 TILES PER ROW'];

  const cols = 8;
  const rows = Math.ceil(items.length / cols);
  const tileW = 138;
  const tileH = 112;
  const gapX = 15;
  const gapY = 16;
  const startX = 35.5;
  const startY = 94;
  const totalH = startY + rows * tileH + Math.max(0, rows - 1) * gapY + 32;

  let body =
    txt(36, 44, 'TECH STACK & CREATIVE TOOLKIT', 17, 'text', 700) +
    txt(36, 67, 'DEVELOPMENT & DESIGN TOOLS  ·  8 TILES PER ROW', 11, 'muted', 400, ' letter-spacing="0.8"') +
    txt(1244, 53, `${items.length} TOOLS`, 11, 'accent', 700, ' text-anchor="end" letter-spacing="1"') +
    `<line x1="36" y1="80" x2="1244" y2="80" stroke="${t.border}" stroke-width="1"/>`;

  items.forEach((itemObj, idx) => {
    const label = typeof itemObj === 'string' ? itemObj : itemObj.name;
    texts.push(label);
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = startX + col * (tileW + gapX);
    const y = startY + row * (tileH + gapY);
    const delay = idx * 0.065;
    const icon = getIconSvg(label, themeName, t);
    const iconScale = 1.55;
    const iconX = x + tileW / 2 - 12 * iconScale;
    const iconY = y + 22;

    const labelSize = label.length > 14 ? 9 : 10.5;
    body +=
      `<g class="flip" style="animation-delay:${r2(delay)}s">` +
      `<rect x="${r2(x)}" y="${r2(y)}" width="${tileW}" height="${tileH}" rx="12" fill="${t.card}" stroke="${t.border}" stroke-width="1.5"/>` +
      `<rect x="${r2(x + tileW - 14)}" y="${r2(y + 10)}" width="5" height="5" rx="1.5" fill="${t.squares[2]}"/>` +
      `<g transform="translate(${r2(iconX)} ${r2(iconY)}) scale(${iconScale})">${icon.markup}</g>` +
      txt(x + tileW / 2, y + 90, label, labelSize, 'text', 700, ' text-anchor="middle"') +
      `</g>`;
  });

  return { w: 1280, h: totalH, body, text: texts.join(' ') };
}

function renderStatsCard(themeName) {
  const t = config.theme[themeName];
  const badge = isSample ? 'SAMPLE DATA' : 'LIVE DATA';
  const items = [
    ['COMMITS', data.commits],
    ['PULL REQ', data.pullRequests],
    ['ISSUES', data.issues],
    ['STARS', data.stars],
    ['REPOS', data.repos]
  ];
  const texts = ['GITHUB / STATS', badge, ...items.map((x) => `${x[0]} ${fmt(x[1])}`)];

  let body =
    txt(28, 42, 'GITHUB / STATS', 16, 'text', 700) +
    `<rect x="496" y="25" width="106" height="22" rx="6" fill="${t.squares[0]}"/>` +
    txt(549, 40, badge, 10, isSample ? 'accent' : 'muted', 700, ' text-anchor="middle"') +
    `<line x1="28" y1="58" x2="602" y2="58" stroke="${t.border}" stroke-width="1"/>`;

  const maxVal = Math.max(1, ...items.map(([, v]) => Number(v) || 0));
  const baseBottom = 250;
  const maxBlocks = 12;
  const blockW = 68;
  const blockH = 10;
  const blockGap = 3.5;
  const pitch = blockH + blockGap;

  items.forEach(([label, rawVal], i) => {
    const val = Number(rawVal) || 0;
    const x = 35 + i * 116;
    const norm = Math.log1p(val) / Math.log1p(maxVal);
    const blocks = Math.max(2, Math.round(2 + norm * (maxBlocks - 2)));

    for (let b = 0; b < blocks; b++) {
      const y = baseBottom - (b + 1) * pitch;
      const shadeIdx = Math.min(4, Math.floor((b / Math.max(1, blocks - 1)) * 4.5));
      const delay = i * 0.14 + b * 0.04;
      body += sq(x, y, blockW, t.squares[shadeIdx], delay, 2.5, 'drop', 1, '', blockH);
    }

    const topY = baseBottom - blocks * pitch - 10;
    body += txt(x + blockW / 2, topY, fmt(val), 14, 'text', 700, ' text-anchor="middle"');
    body += txt(x + blockW / 2, 276, label, 10, 'muted', 700, ' text-anchor="middle"');
  });

  if (isSample) {
    const note = 'Sample data shown (set GITHUB_TOKEN for live metrics)';
    texts.push(note);
    body += txt(28, 302, note, 9.5, 'muted', 400);
  } else {
    const note = `@${data.username}  ·  ${fmt(data.followers)} followers`;
    texts.push(note);
    body += txt(28, 302, note, 9.5, 'muted', 400);
  }

  return { w: 630, h: 320, body, text: texts.join(' ') };
}

function allocateGridPercentages(langs) {
  const top = langs.slice(0, 5);
  const total = top.reduce((s, l) => s + Number(l.size || 0), 0) || 1;
  const exact = top.map((l, idx) => {
    const pct = (Number(l.size || 0) / total) * 100;
    return { ...l, idx, pct, floor: Math.floor(pct), rem: pct - Math.floor(pct) };
  });
  let used = exact.reduce((s, x) => s + x.floor, 0);
  const byRem = [...exact].sort((a, b) => b.rem - a.rem);
  for (let i = 0; used < 100 && byRem.length > 0; i++) {
    byRem[i % byRem.length].floor += 1;
    used += 1;
  }
  return exact;
}

function renderLanguagesCard(themeName) {
  const t = config.theme[themeName];
  const badge = isSample ? 'SAMPLE DATA' : 'LIVE BYTES';
  const allocated = allocateGridPercentages(data.languages || []);
  const texts = ['LANGUAGES', badge, ...allocated.map((l) => `${l.name} ${Math.round(l.pct)}%`)];

  let body =
    txt(28, 42, 'LANGUAGES', 16, 'text', 700) +
    `<rect x="496" y="25" width="106" height="22" rx="6" fill="${t.squares[0]}"/>` +
    txt(549, 40, badge, 10, isSample ? 'accent' : 'muted', 700, ' text-anchor="middle"') +
    `<line x1="28" y1="58" x2="602" y2="58" stroke="${t.border}" stroke-width="1"/>`;

  const paletteOrder = [t.squares[4], t.squares[3], t.squares[2], t.squares[1], t.squares[0]];
  const cells = [];
  allocated.forEach((l, idx) => {
    for (let k = 0; k < l.floor; k++) cells.push(idx);
  });
  while (cells.length < 100) cells.push(allocated.length - 1);

  const startX = 30;
  const startY = 76;
  const cell = 17.5;
  const pitch = 21.5;

  cells.slice(0, 100).forEach((langIdx, i) => {
    const col = i % 10;
    const row = Math.floor(i / 10);
    const x = startX + col * pitch;
    const y = startY + row * pitch;
    const fill = paletteOrder[langIdx] || t.squares[0];
    body += sq(x, y, cell, fill, i * 0.012, 3, 'tile');
  });

  // Legend
  const legendX = 278;
  allocated.forEach((l, idx) => {
    const y = 92 + idx * 42;
    const fill = paletteOrder[idx] || t.squares[0];
    const pctText = `${l.pct >= 10 ? l.pct.toFixed(0) : l.pct.toFixed(1)}%`;
    texts.push(pctText);
    body += sq(legendX, y - 12, 14, fill, idx * 0.08, 3, 'tile');
    body += txt(legendX + 24, y, l.name, 12.5, 'text', 700);
    body += txt(596, y, pctText, 12.5, 'muted', 700, ' text-anchor="end"');
    body += `<line x1="${legendX}" y1="${y + 12}" x2="596" y2="${y + 12}" stroke="${t.border}" stroke-width="0.75" opacity="0.65"/>`;
  });

  const subNote = isSample
    ? '1 square = 1% (sample distribution)'
    : '1 square = 1% of public repository bytes';
  texts.push(subNote);
  body += txt(30, 304, subNote, 9.5, 'muted', 400);

  return { w: 630, h: 320, body, text: texts.join(' ') };
}

function renderStreakCard(themeName) {
  const t = config.theme[themeName];
  const weeks = (data.contributions?.weeks || []).slice(-53);
  const allDays = weeks.flatMap((w) => w.contributionDays || []);
  const maxCount = Math.max(1, ...allDays.map((d) => Number(d.contributionCount || 0)));

  const longestStart = data.longestStreakStart || null;
  const longestEnd = data.longestStreakEnd || null;
  const currentStreak = Number(data.currentStreak || 0);
  const longestStreak = Number(data.longestStreak || 0);
  const totalContrib = Number(data.contributions?.totalContributions || 0);

  const badge = isSample ? 'SAMPLE DATA' : 'LIVE CALENDAR';
  const texts = [
    'CONTRIBUTION STREAK',
    badge,
    'Mon Wed Fri Less More Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec',
    fmt(totalContrib),
    'TOTAL CONTRIBUTIONS',
    `${currentStreak} days`,
    'CURRENT STREAK',
    `${longestStreak} days`,
    'LONGEST STREAK'
  ];

  let body =
    txt(34, 42, 'CONTRIBUTION STREAK', 17, 'text', 700) +
    `<rect x="1132" y="25" width="114" height="22" rx="6" fill="${t.squares[0]}"/>` +
    txt(1189, 40, badge, 10, isSample ? 'accent' : 'muted', 700, ' text-anchor="middle"') +
    `<line x1="34" y1="58" x2="1246" y2="58" stroke="${t.border}" stroke-width="1"/>`;

  const startX = 68;
  const startY = 98;
  const cell = 13.5;
  const pitch = 17.1;

  // Weekday labels
  body += txt(34, startY + 1 * pitch + 11, 'Mon', 9.5, 'muted', 400);
  body += txt(34, startY + 3 * pitch + 11, 'Wed', 9.5, 'muted', 400);
  body += txt(34, startY + 5 * pitch + 11, 'Fri', 9.5, 'muted', 400);

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let lastMonth = -1;
  let streakStep = 0;

  weeks.forEach((week, wIdx) => {
    const days = week.contributionDays || [];
    const firstDate = days[0]?.date;
    if (firstDate) {
      const m = new Date(`${firstDate}T00:00:00Z`).getUTCMonth();
      if (m !== lastMonth && wIdx < weeks.length - 2) {
        body += txt(startX + wIdx * pitch, 84, MONTHS[m], 9.5, 'muted', 700);
        lastMonth = m;
      }
    }

    days.forEach((day, dIdx) => {
      const count = Number(day.contributionCount || 0);
      const level = count === 0 ? 0 : Math.min(4, Math.ceil((count / maxCount) * 4));
      const x = startX + wIdx * pitch;
      const y = startY + dIdx * pitch;
      const inLongest =
        longestStart &&
        longestEnd &&
        day.date >= longestStart &&
        day.date <= longestEnd &&
        count > 0;

      if (inLongest) {
        const delay = 0.25 + streakStep * 0.045;
        streakStep += 1;
        body += sq(
          x,
          y,
          cell,
          t.squares[Math.max(3, level)],
          delay,
          2.5,
          'streak-hi',
          1,
          ` stroke="${t.text}" stroke-width="1.5"`
        );
      } else {
        body += sq(x, y, cell, t.squares[level], (wIdx * 7 + dIdx) * 0.0025, 2.5, 'tile');
      }
    });
  });

  // Legend below graph
  body += txt(startX, 250, 'Less', 9.5, 'muted', 400);
  t.squares.forEach((color, idx) => {
    body += sq(startX + 34 + idx * 18, 240, 12.5, color, idx * 0.06, 2.5, 'tile');
  });
  body += txt(startX + 34 + 5 * 18 + 6, 250, 'More', 9.5, 'muted', 400);

  if (longestStart && longestEnd) {
    const hiLabel = `Longest streak highlighted (${longestStart} to ${longestEnd})`;
    texts.push(hiLabel);
    body += sq(startX + 200, 240, 12.5, t.squares[4], 0.2, 2.5, 'streak-hi', 1, ` stroke="${t.text}" stroke-width="1.5"`);
    body += txt(startX + 220, 250, hiLabel, 9.5, 'muted', 400);
  }

  // Right stats summary panel
  const sx = 1002;
  body += `<line x1="980" y1="74" x2="980" y2="322" stroke="${t.border}" stroke-width="1"/>`;

  const rangeStart = allDays[0]?.date || '';
  const rangeEnd = allDays.at(-1)?.date || '';
  const curDates = data.currentStreakStart
    ? `${data.currentStreakStart} to ${data.currentStreakEnd}`
    : isSample
      ? 'Sample period'
      : 'No active streak';
  const longDates = longestStart ? `${longestStart} to ${longestEnd}` : 'No streak recorded';
  const yearRange = rangeStart && rangeEnd ? `${rangeStart} to ${rangeEnd}` : 'Trailing 12 months';
  texts.push(curDates, longDates, yearRange);

  body += txt(sx, 106, fmt(totalContrib), 28, 'text', 700);
  body += txt(sx, 126, 'TOTAL CONTRIBUTIONS', 9.5, 'accent', 700, ' letter-spacing="0.8"');
  body += txt(sx, 144, yearRange, 9.5, 'muted', 400);

  body += `<line x1="${sx}" y1="160" x2="1246" y2="160" stroke="${t.border}" stroke-width="1"/>`;
  body += txt(sx, 192, `${currentStreak} days`, 21, 'text', 700);
  body += txt(sx, 211, 'CURRENT STREAK', 9.5, 'accent', 700, ' letter-spacing="0.8"');
  body += txt(sx, 228, curDates, 9.5, 'muted', 400);

  body += `<line x1="${sx}" y1="244" x2="1246" y2="244" stroke="${t.border}" stroke-width="1"/>`;
  body += txt(sx, 276, `${longestStreak} days`, 21, 'text', 700);
  body += txt(sx, 295, 'LONGEST STREAK', 9.5, 'accent', 700, ' letter-spacing="0.8"');
  body += txt(sx, 312, longDates, 9.5, 'muted', 400);

  return { w: 1280, h: 350, body, text: texts.join(' ') };
}

function renderProjectsHeadingCard(themeName) {
  const t = config.theme[themeName];
  const title = 'SELECTED PROJECTS';
  const sub = 'GENUINE PUBLIC REPOSITORIES FROM GITHUB.COM/MUSTAFA-LOWNA';
  let body =
    txt(36, 42, title, 18, 'text', 700) +
    txt(36, 68, sub, 11, 'muted', 400, ' letter-spacing="0.8"');
  for (let i = 0; i < 5; i++) {
    body += sq(1134 + i * 22, 36, 14, t.squares[i], i * 0.1, 3, 'tile');
  }
  return { w: 1280, h: 96, body, text: `${title} ${sub}` };
}

function renderProjectCard(themeName, project, index) {
  const t = config.theme[themeName];
  const lines = wrapLines(project.description, 56, 2);
  const repoPath = `${config.githubUsername}/${project.name}`;
  const tags = (project.tags || []).slice(0, 3);
  const texts = [project.name, ...lines, project.language, repoPath, 'REPO ↗', ...tags];

  let body =
    sq(28, 28, 14, t.squares[3 + (index % 2)], index * 0.12, 3.5, 'tile') +
    txt(52, 40, project.name, 17, 'text', 700) +
    `<rect x="524" y="22" width="78" height="24" rx="6" fill="${t.squares[0]}" stroke="${t.border}" stroke-width="1"/>` +
    txt(563, 38, 'REPO ↗', 10, 'text', 700, ' text-anchor="middle"') +
    `<line x1="28" y1="58" x2="602" y2="58" stroke="${t.border}" stroke-width="1"/>`;

  lines.forEach((line, idx) => {
    body += txt(28, 86 + idx * 21, line, 12.5, 'muted', 400);
  });

  const langColor = project.languageColor || t.squares[3];
  body +=
    `<circle cx="35" cy="144" r="5.5" fill="${langColor}"/>` +
    txt(50, 148, project.language || 'Code', 12, 'text', 700) +
    txt(602, 148, repoPath, 10.5, 'muted', 400, ' text-anchor="end"');

  let tagX = 28;
  tags.forEach((tag, j) => {
    const tagW = Math.max(84, tag.length * 8.2 + 28);
    body +=
      `<g class="reveal" style="animation-delay:${r2(0.15 + j * 0.14)}s">` +
      `<rect x="${r2(tagX)}" y="172" width="${r2(tagW)}" height="28" rx="7" fill="${t.squares[0]}" stroke="${t.border}" stroke-width="1"/>` +
      txt(tagX + tagW / 2, 190, tag, 10.5, 'text', 700, ' text-anchor="middle"') +
      `</g>`;
    tagX += tagW + 12;
  });

  return { w: 630, h: 226, body, text: texts.join(' ') };
}

function renderLinkCard(themeName, link, index) {
  const t = config.theme[themeName];
  const configured = Boolean(link.url);
  const sub = configured ? link.handle || link.url : 'Configurable in config.json';
  const texts = [link.label, sub];
  const icon = getIconSvg(link.icon || link.label, themeName, t);

  let body =
    `<rect x="18" y="18" width="56" height="56" rx="12" fill="${t.squares[0]}" stroke="${t.border}" stroke-width="1.2"/>` +
    `<g class="flip" style="animation-delay:${r2(index * 0.12)}s"><g transform="translate(32 32) scale(1.16)">${icon.markup}</g></g>` +
    txt(88, 43, link.label, 14.5, 'text', 700) +
    txt(88, 63, sub.length > 21 ? `${sub.slice(0, 20)}…` : sub, 10.5, 'muted', 400);

  // 2x2 animated contribution square indicator on the right
  for (let i = 0; i < 4; i++) {
    const cx = 256 + (i % 2) * 14;
    const cy = 33 + Math.floor(i / 2) * 14;
    body += sq(cx, cy, 10, configured ? t.squares[1 + i] : t.squares[0], index * 0.1 + i * 0.08, 2.5, 'tile');
  }

  return { w: 300, h: 92, body, text: texts.join(' ') };
}

function renderFooterCard(themeName) {
  const t = config.theme[themeName];
  const cmd = '$ git push origin main';
  const done = 'Everything up-to-date.';
  const sig = `${config.fullName}  ·  ${config.location.toUpperCase()}`;

  let body = txt(36, 44, cmd, 15, 'text', 700);
  const count = 40;
  for (let i = 0; i < count; i++) {
    const shadeIdx = Math.min(4, Math.floor((i / count) * 5));
    body += sq(36 + i * 30.4, 64, 22, t.squares[shadeIdx], i * 0.032, 4, 'tile');
  }
  body +=
    txt(36, 122, done, 13.5, 'accent', 700) +
    txt(1244, 122, sig, 10.5, 'muted', 400, ' text-anchor="end" letter-spacing="0.8"');

  return { w: 1280, h: 152, body, text: `${cmd} ${done} ${sig}` };
}

function validateSvg(svg, filePath, expectedW, expectedH) {
  if (!svg.startsWith('<svg ') || !svg.trimEnd().endsWith('</svg>')) {
    throw new Error(`Invalid SVG envelope in ${filePath}`);
  }
  if (!svg.includes(`viewBox="0 0 ${expectedW} ${expectedH}"`)) {
    throw new Error(`Unexpected viewBox in ${filePath}`);
  }
  if (!svg.includes('data:font/woff2;base64,')) {
    throw new Error(`Missing embedded JetBrains Mono font in ${filePath}`);
  }
  const withoutBase64 = svg.replace(/data:font\/woff2;base64,[A-Za-z0-9+/=]+/g, '');
  if (/<<<<<<<|=======|>>>>>>>/.test(withoutBase64)) {
    throw new Error(`Found merge conflict marker in ${filePath}`);
  }
  if (/\bNaN\b|\bundefined\b/.test(withoutBase64)) {
    throw new Error(`Found NaN/undefined in ${filePath}`);
  }
}

async function cleanStaleCards(themeDir) {
  try {
    const files = await readdir(themeDir);
    for (const file of files) {
      if (/^link-\d+\.svg$/.test(file)) {
        await unlink(join(themeDir, file));
      }
    }
  } catch {
    // Directory may not exist yet
  }
}

// 1. Process uploaded photograph into 40x40 7-shade portrait grids (preserving original Photo)
const portraitGrids = await buildPortraitGrids({
  sourcePath: config.photo.source,
  processedPath: config.photo.processed,
  themes: config.theme
});

// 2. Render all cards for both themes
const themeNames = Object.keys(config.theme);
let totalCardsWritten = 0;

for (const themeName of themeNames) {
  const themeDir = join(CARDS_DIR, themeName);
  await mkdir(themeDir, { recursive: true });
  await cleanStaleCards(themeDir);

  const cards = [
    ['header', renderHeaderCard(themeName, portraitGrids)],
    ['about', renderAboutCard(themeName)],
    ['stack', renderStackCard(themeName)],
    ['stats', renderStatsCard(themeName)],
    ['languages', renderLanguagesCard(themeName)],
    ['streak', renderStreakCard(themeName)],
    ['projects-heading', renderProjectsHeadingCard(themeName)]
  ];

  (config.projects || []).slice(0, 4).forEach((proj, idx) => {
    cards.push([`project-${idx + 1}`, renderProjectCard(themeName, proj, idx)]);
  });

  (config.links || []).forEach((link, idx) => {
    cards.push([`link-${link.slug}`, renderLinkCard(themeName, link, idx)]);
  });

  cards.push(['footer', renderFooterCard(themeName)]);

  for (const [name, spec] of cards) {
    const svg = await svgDocument(
      spec.w,
      spec.h,
      spec.body,
      themeName,
      spec.text,
      spec.extraCss || '',
      spec.extraDefs || ''
    );
    const outPath = join(themeDir, `${name}.svg`);
    validateSvg(svg, outPath, spec.w, spec.h);
    await writeFile(outPath, svg, 'utf8');
    totalCardsWritten += 1;
  }
}

// 3. Generate GitHub-compatible README.md
function picture(name, alt, width = '100%') {
  return (
    `<picture>\n` +
    `  <source media="(prefers-color-scheme: dark)" srcset="./profile/cards/dark/${name}.svg" />\n` +
    `  <source media="(prefers-color-scheme: light)" srcset="./profile/cards/light/${name}.svg" />\n` +
    `  <img src="./profile/cards/light/${name}.svg" width="${width}" alt="${esc(alt)}" />\n` +
    `</picture>`
  );
}

const projects = (config.projects || []).slice(0, 4);
const projectRows = [];
for (let i = 0; i < projects.length; i += 2) {
  const left = `<td width="49%"><a href="${esc(projects[i].url)}">\n${picture(`project-${i + 1}`, `${projects[i].name}: ${projects[i].description}`)}\n</a></td>`;
  const right = projects[i + 1]
    ? `<td width="49%"><a href="${esc(projects[i + 1].url)}">\n${picture(`project-${i + 2}`, `${projects[i + 1].name}: ${projects[i + 1].description}`)}\n</a></td>`
    : '<td width="49%"></td>';
  projectRows.push(`<tr>\n${left}\n${right}\n</tr>`);
}

const activeLinks = (config.links || []).filter((l) => Boolean(l.url));
const linkCells = activeLinks.map(
  (l) =>
    `<a href="${esc(l.url)}">\n` +
    `  <picture>\n` +
    `    <source media="(prefers-color-scheme: dark)" srcset="./profile/cards/dark/link-${l.slug}.svg" />\n` +
    `    <source media="(prefers-color-scheme: light)" srcset="./profile/cards/light/link-${l.slug}.svg" />\n` +
    `    <img src="./profile/cards/light/link-${l.slug}.svg" width="23%" alt="${esc(l.label)} - ${esc(l.handle || l.url)}" />\n` +
    `  </picture>\n` +
    `</a>`
);

const readmeContent =
  `<!-- Generated animated GitHub profile README. Edit profile/config.json and run npm run render to regenerate. -->\n` +
  `<div align="center">\n\n` +
  `${picture('header', `${config.fullName} - ${config.role}, ${config.location}`)}\n\n` +
  `</div>\n\n` +
  `${picture('about', `${config.fullName} - Git commit style biography`)}\n\n` +
  `${picture('stack', `${config.fullName} - Development and creative design technology stack`)}\n\n` +
  `<table>\n<tr>\n<td width="49%">\n\n` +
  `${picture('stats', `${config.fullName} - GitHub statistics`)}\n\n` +
  `</td>\n<td width="49%">\n\n` +
  `${picture('languages', `${config.fullName} - Programming languages distribution`)}\n\n` +
  `</td>\n</tr>\n</table>\n\n` +
  `${picture('streak', `${config.fullName} - Yearly contribution calendar and streak`)}\n\n` +
  `${picture('projects-heading', 'Selected Projects')}\n\n` +
  `<table>\n${projectRows.join('\n')}\n</table>\n\n` +
  `<div align="center">\n\n` +
  `${linkCells.join('\n')}\n\n` +
  `</div>\n\n` +
  `${picture('footer', 'Terminal animation: git push origin main - Everything up-to-date')}\n`;

await writeFile(resolve(ROOT, 'README.md'), readmeContent, 'utf8');

// 4. Verify every referenced SVG file in README.md exists
const refs = [...readmeContent.matchAll(/(?:src|srcset)="\.\/([^"]+)"/g)].map((m) => m[1]);
for (const relPath of new Set(refs)) {
  await access(resolve(ROOT, relPath));
}

console.log(
  `Rendered ${totalCardsWritten} validated SVG cards (${themeNames.join(' & ')}), processed portrait ${config.photo.processed}, and verified ${new Set(refs).size} README card paths${isSample ? ' (sample metrics clearly labelled)' : ''}.`
);
