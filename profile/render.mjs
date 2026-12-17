import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { dirname, resolve, join } from 'node:path';
let sharp = null, subsetFont = null, simpleIcons = {};
try { ({ default: sharp } = await import('sharp')); } catch { try { ({ default: sharp } = await import('/opt/nvm/versions/node/v22.16.0/lib/node_modules/sharp/lib/index.js')); } catch {} }
try { ({ default: subsetFont } = await import('subset-font')); } catch {}
try { simpleIcons = await import('simple-icons'); } catch {}
import config from './config.json' with { type: 'json' };

const ROOT = process.cwd();
const OUT = resolve(ROOT, 'profile/cards');
const FONT_PATH = resolve(ROOT, 'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2');
const esc = s => String(s ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
const round = n => Math.round(n * 100) / 100;
const hash = s => [...String(s)].reduce((a,c)=>((a<<5)-a+c.charCodeAt(0))|0,0).toString(16).replace('-','').slice(-7).padStart(7,'0');
const fmt = n => Number(n || 0).toLocaleString('en-US');
const sample = {
  commits: 128, pullRequests: 18, issues: 12, stars: 42, repos: 9,
  languages: [{name:'JavaScript',size:48},{name:'TypeScript',size:25},{name:'CSS',size:14},{name:'Python',size:8},{name:'HTML',size:5}],
  contributions: { totalContributions: 386, weeks: Array.from({length:53},(_,w)=>({contributionDays:Array.from({length:7},(_,d)=>({date:new Date(Date.UTC(2026,0,1+w*7+d)).toISOString().slice(0,10),contributionCount:((w*13+d*7+w*d)%9===0)?0:((w*3+d*5)%6)}))})) }
};
let live = null;
try { live = JSON.parse(await readFile(resolve(ROOT,'profile/data/github.json'),'utf8')); } catch {}
const data = live || sample;
const isSample = !live;
await mkdir(OUT,{recursive:true});

let fontBase64 = '';
try {
  if (!subsetFont) throw new Error('subset-font is not installed');
  const font = await readFile(FONT_PATH);
  const chars = new Set((JSON.stringify(config)+JSON.stringify(data)+'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789@#$%&()-_./:>+ ').split(''));
  const subset = await subsetFont(font, [...chars].join(''), { targetFormat: 'woff2' });
  fontBase64 = Buffer.from(subset).toString('base64');
} catch (e) { console.warn('Font subsetting unavailable; SVGs will use a monospace fallback:', e.message); }

const themes = Object.entries(config.theme);
const fontCss = fontBase64 ? `@font-face{font-family:JetBrainsMono;src:url(data:font/woff2;base64,${fontBase64}) format('woff2');font-weight:400}` : '';
function svgDoc(w,h,body,theme,extra='') {
  const t=config.theme[theme];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img">\n<defs><style>${fontCss}*{box-sizing:border-box}.mono{font-family:JetBrainsMono,'JetBrains Mono',monospace}.card{fill:${t.card};stroke:${t.border};stroke-width:2}.text{fill:${t.text}}.muted{fill:${t.muted}}.tile{transform-box:fill-box;transform-origin:center;animation:pop 12s ease-in-out infinite;animation-delay:var(--d,0s)}.flip{transform-box:fill-box;transform-origin:center;animation:flip 12s ease-in-out infinite;animation-delay:var(--d,0s)}.reveal{animation:reveal 12s ease-in-out infinite;animation-delay:var(--d,0s)}@keyframes pop{0%,8%{opacity:1;transform:scale(1)}18%{opacity:.12;transform:scale(.72)}30%,86%{opacity:1;transform:scale(1)}96%{opacity:.12;transform:scale(.72)}100%{opacity:1;transform:scale(1)}}@keyframes flip{0%,8%{transform:rotateY(0)}18%{transform:rotateY(90deg)}30%,86%{transform:rotateY(0)}96%{transform:rotateY(90deg)}100%{transform:rotateY(0)}}@keyframes reveal{0%,12%{opacity:1}30%{opacity:.08}42%,86%{opacity:1}96%{opacity:.08}100%{opacity:1}}@keyframes sweep{0%,28%{transform:translateX(-180px);opacity:0}40%{opacity:.55}58%{transform:translateX(900px);opacity:0}100%{transform:translateX(900px);opacity:0}}@media(prefers-reduced-motion:reduce){.tile,.flip,.reveal{animation:none!important;opacity:1!important;transform:none!important}.sweep{display:none!important}}${extra}</style><clipPath id="clip"><rect x="1" y="1" width="${w-2}" height="${h-2}" rx="22"/></clipPath></defs><g clip-path="url(#clip)"><rect class="card" x="1" y="1" width="${w-2}" height="${h-2}" rx="22"/>${body}</g></svg>`;
}
function square(x,y,size,fill,delay=0,rx=3,klass='tile') { return `<rect class="${klass}" x="${x}" y="${y}" width="${size}" height="${size}" rx="${rx}" fill="${fill}" style="--d:${delay}s"/>`; }
function text(x,y,value,size=16,fill='text',weight=400,klass='mono') { return `<text class="${klass} ${fill}" x="${x}" y="${y}" font-size="${size}" font-weight="${weight}">${esc(value)}</text>`; }
function save(name,theme,w,h,body,extra='') { return writeFile(join(OUT,theme,`${name}.svg`),svgDoc(w,h,body,theme,extra)); }
for (const [theme] of themes) await mkdir(join(OUT,theme),{recursive:true});

async function faceGrid(theme) {
  // No personal photo is required. Use an abstract contribution-grid monogram instead.
  const t=config.theme[theme], colors=t.squares;
  const pattern = [
    '0011110000','0110011000','1100001100','1100001100','1100001100',
    '1100001100','1100001100','1100001100','0110011000','0011110000'
  ];
  let out='';
  for(let y=0;y<40;y++) for(let x=0;x<40;x++) {
    const gx=Math.floor(x/4), gy=Math.floor(y/4);
    const active = pattern[gy]?.[gx] === '1';
    const variation = (x*7+y*11+x*y)%5;
    const fill = active ? colors[2 + (variation%3)] : (variation===0 ? colors[1] : colors[0]);
    out += square(64+x*7.5,55+y*7.5,6.1,fill,(x+y*40)*.001,1.3,'tile');
  }
  return out;
}

const pixelFont={A:['01110','10001','10001','11111','10001','10001','10001'],B:['11110','10001','10001','11110','10001','10001','11110'],C:['01111','10000','10000','10000','10000','10000','01111'],D:['11110','10001','10001','10001','10001','10001','11110'],E:['11111','10000','10000','11110','10000','10000','11111'],F:['11111','10000','10000','11110','10000','10000','10000'],G:['01111','10000','10000','10111','10001','10001','01111'],H:['10001','10001','10001','11111','10001','10001','10001'],I:['11111','00100','00100','00100','00100','00100','11111'],J:['00111','00010','00010','00010','10010','10010','01100'],K:['10001','10010','10100','11000','10100','10010','10001'],L:['10000','10000','10000','10000','10000','10000','11111'],M:['10001','11011','10101','10101','10001','10001','10001'],N:['10001','11001','10101','10011','10001','10001','10001'],O:['01110','10001','10001','10001','10001','10001','01110'],P:['11110','10001','10001','11110','10000','10000','10000'],Q:['01110','10001','10001','10001','10101','10010','01101'],R:['11110','10001','10001','11110','10100','10010','10001'],S:['01111','10000','10000','01110','00001','00001','11110'],T:['11111','00100','00100','00100','00100','00100','00100'],U:['10001','10001','10001','10001','10001','10001','01110'],V:['10001','10001','10001','10001','10001','01010','00100'],W:['10001','10001','10001','10101','10101','10101','01010'],X:['10001','10001','01010','00100','01010','10001','10001'],Y:['10001','10001','01010','00100','00100','00100','00100'],Z:['11111','00001','00010','00100','01000','10000','11111'], ' ':Array(7).fill('00000')};
function nameGrid(theme) {
  const name=(config.name||'ML').slice(0,8).toUpperCase(); const t=config.theme[theme]; let out='';
  const columns=name.length*6-1;
  const unit=Math.min(13,440/columns-4), pitch=unit+4, total=columns*pitch;
  const start=770+(440-total)/2, top=88;
  // Random contribution-like base, then reveal the 5x7 pixel glyphs over it.
  for(let y=0;y<7;y++) for(let x=0;x<columns;x++) {
    const v=(x*17+y*11+x*y*3)%11;
    out+=square(start+x*pitch,top+y*pitch,unit,t.squares[v<8?0:1],0.01*(x+y*7),Math.max(1,unit*.14),'tile');
  }
  let idx=0;
  for(let ci=0;ci<name.length;ci++) {
    const glyph=pixelFont[name[ci]]||pixelFont[' '];
    for(let y=0;y<7;y++) for(let x=0;x<5;x++) if(glyph[y][x]==='1') {
      const px=start+(ci*6+x)*pitch, py=top+y*pitch;
      out+=square(px,py,unit,t.squares[4],.12+idx*.035,Math.max(1,unit*.14),'reveal'); idx++;
    }
  }
  return out;
}

for (const [theme] of themes) {
  const t=config.theme[theme];
  // Header
  const roleLines=[]; let roleLine=''; for(const word of config.role.split(' ')){ if((roleLine+' '+word).trim().length>42 && roleLine){roleLines.push(roleLine);roleLine=word;}else roleLine=(roleLine+' '+word).trim(); } if(roleLine) roleLines.push(roleLine);
  const roleSvg=roleLines.slice(0,2).map((line,i)=>text(770,230+i*25,line,15,'text')).join('');
  const locationY=230+Math.min(2,roleLines.length)*25+18;
  const header=`<defs><linearGradient id="shine"><stop stop-color="${t.card}" stop-opacity="0"/><stop offset=".5" stop-color="${t.squares[4]}" stop-opacity=".5"/><stop offset="1" stop-color="${t.card}" stop-opacity="0"/></linearGradient></defs>${await faceGrid(theme)}${nameGrid(theme)}${roleSvg}${text(770,locationY,`⌖  ${config.location}`,14,'muted')}${text(770,335,'BUILDING WITH INTENTION  /  SHIPPING WITH CURIOSITY',11,'muted')}${text(64,390,'ML  /  DEVELOPER + DESIGNER',10,'muted')}`;
  await save('header',theme,1280,420,header);

  // About commit log
  let about=`${text(42,48,'$ git log --graph --oneline',18,'text')}${text(42,77,'RECENT ACTIVITY  /  A SMALL HISTORY OF WHAT I DO',10,'muted')}`;
  const commits=(config.about||[]).slice(0,4);
  commits.forEach((c,i)=>{
    const y=132+i*68; const h=hash(c.message);
    about+=`<path d="M64 106 V${y+14}" stroke="${t.squares[2]}" stroke-width="3" fill="none"/>`;
    about+=`<circle cx="64" cy="${y}" r="6" fill="${t.squares[3]}" class="tile" style="--d:${i*.22}s"/>`;
    about+=text(88,y+5,h,12,'muted')+text(190,y+5,c.message,14,'text')+text(1130,y+5,c.date,11,'muted');
    if(i===0) about+=text(88,y+25,'(HEAD -> main)',10,'muted');
  });
  await save('about',theme,1280,410,about);

  // Stack tiles, 8 per row
  let stack=`${text(34,43,'TOOLKIT / STACK',17,'text')}${text(34,66,'TOOLS I USE TO DESIGN, BUILD AND SHIP',10,'muted')}`;
  (config.stack||[]).slice(0,16).forEach((item,i)=>{
    const col=i%8,row=Math.floor(i/8),x=34+col*151,y=90+row*112;
    const iconKey=String(item).toLowerCase().replaceAll('.','').replaceAll(' ','');
    const icon=Object.values(simpleIcons).find(v=>v?.title&&v.title.toLowerCase().replaceAll(' ','').replaceAll('.','')===iconKey);
    stack+=`<g class="flip" style="--d:${i*.16}s"><rect x="${x}" y="${y}" width="136" height="136" rx="12" fill="${t.card}" stroke="${t.border}"/>`;
    if(icon) stack+=`<g transform="translate(${x+52} ${y+30}) scale(1.1)"><path d="${icon.path}" fill="${t.text}"/></g>`;
    else stack+=`<g transform="translate(${x+59} ${y+32})"><rect x="0" y="0" width="20" height="20" rx="3" fill="none" stroke="${t.text}" stroke-width="2"/><path d="M4 14 L10 5 L16 14" fill="none" stroke="${t.text}" stroke-width="2"/></g>`;
    stack+=text(x+68,y+108,item.length>18?item.slice(0,17)+'…':item,9,'text',400,'mono').replace(`x="${x+68}"`,`x="${x+68}" text-anchor="middle"`)+`</g>`;
  });
  await save('stack',theme,1280,390,stack);

  // Stats tower
  const statItems=[['COMMITS',data.commits],['PULL REQUESTS',data.pullRequests],['ISSUES',data.issues],['STARS',data.stars],['REPOSITORIES',data.repos]];
  let stats=`${text(30,42,'GITHUB / STATS',16,'text')}${isSample?text(460,42,'SAMPLE DATA',9,'muted'):text(460,42,'LIVE DATA',9,'muted')}`;
  const max=Math.max(...statItems.map(x=>Number(x[1])||0),1);
  statItems.forEach(([label,value],i)=>{
    const x=34+i*116, height=40+Math.log1p(Number(value)||0)/Math.log1p(max)*115, base=244;
    for(let b=0;b<Math.max(2,Math.ceil(height/12));b++) stats+=square(x,base-b*12,62,t.squares[Math.min(4,Math.floor((b/Math.max(2,Math.ceil(height/12)))*5))],i*.15+b*.035,3,'tile');
    stats+=text(x+31,base-height-12,fmt(value),13,'text',400,'mono').replace(`x="${x+31}"`,`x="${x+31}" text-anchor="middle"`);
    stats+=text(x+31,270,label,8,'muted',400,'mono').replace(`x="${x+31}"`,`x="${x+31}" text-anchor="middle"`);
  });
  await save('stats',theme,630,300,stats);

  // Languages 10x10
  const langs=(data.languages||[]).slice(0,5); const total=langs.reduce((a,b)=>a+b.size,0)||1;
  let lang=`${text(28,40,'LANGUAGES',16,'text')}${isSample?text(470,40,'SAMPLE DATA',9,'muted'):''}`;
  const counts=langs.map(l=>({...l,pct:l.size/total*100})); let cells=[];
  counts.forEach((l,i)=>{const n=Math.round(l.pct);for(let j=0;j<n;j++) cells.push(i)});
  while(cells.length<100) cells.push(-1); cells=cells.slice(0,100);
  cells.forEach((v,i)=>{const x=30+(i%10)*24,y=62+Math.floor(i/10)*24;lang+=square(x,y,17,v<0?t.squares[0]:t.squares[Math.min(4,Math.max(1,4-v))],i*.006,3,'tile')});
  counts.forEach((l,i)=>{const y=76+i*35;lang+=`<circle cx="315" cy="${y-4}" r="5" fill="${t.squares[4-i%5]}"/>`+text(330,y,l.name,10,'text')+text(575,y,`${Math.round(l.pct)}%`,10,'muted').replace('x="575"','x="575" text-anchor="end"')});
  await save('languages',theme,630,330,lang);

  // Streak year graph
  const weeks=data.contributions?.weeks||sample.contributions.weeks;
  const days=weeks.flatMap(w=>w.contributionDays||[]).slice(-371);
  const maxCount=Math.max(1,...days.map(d=>d.contributionCount||0));
  let streak=`${text(32,42,'CONTRIBUTION STREAK',17,'text')}${isSample?text(1100,42,'SAMPLE DATA',9,'muted'):''}`;
  const cell=14,gap=4,startX=32,startY=74;
  days.forEach((d,i)=>{const v=d.contributionCount||0,level=v===0?0:Math.min(4,Math.ceil(v/maxCount*4));const x=startX+Math.floor(i/7)*(cell+gap),y=startY+(i%7)*(cell+gap);streak+=square(x,y,cell,t.squares[level],i*.002,3,'tile')});
  const current=data.currentStreak??(isSample?4:0),longest=data.longestStreak??(isSample?18:0),contrib=data.contributions?.totalContributions??data.totalContributions??0;
  const sideX=1030;
  streak+=text(sideX,100,fmt(contrib),29,'text')+text(sideX,122,'TOTAL CONTRIBUTIONS',9,'muted')+text(sideX,174,`${current} days`,20,'text')+text(sideX,196,'CURRENT STREAK',9,'muted')+text(sideX,246,`${longest} days`,20,'text')+text(sideX,268,'LONGEST STREAK',9,'muted');
  streak+=text(sideX,148,data.currentStreakStart?`${data.currentStreakStart} to ${data.currentStreakEnd}`:(isSample?'Sample period':'No active streak'),8,'muted');
  streak+=text(sideX,220,data.longestStreakStart?`${data.longestStreakStart} to ${data.longestStreakEnd}`:(isSample?'Sample period':'No streak dates'),8,'muted');
  streak+=text(sideX,320,isSample?'Illustrative calendar':'Contribution calendar',9,'muted');
  await save('streak',theme,1280,355,streak);

  // Project heading
  await save('projects-heading',theme,1280,96,`${text(32,42,'SELECTED PROJECTS',18,'text')}${text(32,69,'A FEW THINGS I HAVE DESIGNED, BUILT OR EXPLORED',10,'muted')}`);
  for (const [i,p] of (config.projects||[]).slice(0,4).entries()) {
    const body=`${text(28,43,p.name,17,'text')}${text(28,77,p.description.slice(0,68),10,'muted')}${text(28,96,p.description.slice(68,130),10,'muted')}`+
      `<circle cx="34" cy="142" r="5" fill="${t.squares[3]}"/>${text(48,146,p.language,10,'text')}`+
      p.tags.slice(0,3).map((tag,j)=>`<rect x="${28+j*135}" y="166" width="122" height="26" rx="13" fill="${t.squares[0]}"/><text class="mono text" x="${89+j*135}" y="183" font-size="9" text-anchor="middle">${esc(tag)}</text>`).join('');
    await save(`project-${i+1}`,theme,630,220,body);
  }

  // Links
  for (const [i,l] of (config.links||[]).slice(0,4).entries()) {
    const body=`<rect x="1" y="1" width="308" height="78" rx="14" fill="${t.card}" stroke="${t.border}"/>`;
    const iconName=l.icon==='mail'?'mail':l.icon;
    const si=Object.values(simpleIcons).find(v=>v?.title&&v.title.toLowerCase()===iconName);
    const icon=si?`<path d="${si.path}" fill="${t.text}"/>`:`<rect x="0" y="0" width="18" height="18" rx="3" fill="none" stroke="${t.text}" stroke-width="2"/>`;
    await save(`link-${i+1}`,theme,310,80,body+`<g transform="translate(28 28) scale(.9)">${icon}</g>`+text(66,47,l.label,13,'text'));
  }

  // Footer terminal
  let footer=`${text(32,44,'$ git push origin main',14,'text')}`;
  for(let i=0;i<42;i++) footer+=square(32+i*28,70,20,t.squares[Math.min(4,Math.floor(i/9))],i*.05,3,'tile');
  footer+=text(32,125,'Everything up-to-date',13,'muted')+text(1050,125,'END OF LOG  /  KEEP BUILDING',9,'muted');
  await save('footer',theme,1280,155,footer);
}

function picture(name,alt,width='100%') {
  return `<picture>\n  <source media="(prefers-color-scheme: dark)" srcset="profile/cards/dark/${name}.svg">\n  <source media="(prefers-color-scheme: light)" srcset="profile/cards/light/${name}.svg">\n  <img src="profile/cards/light/${name}.svg" alt="${esc(alt)}" width="${width}" />\n</picture>`;
}
const projects=(config.projects||[]).slice(0,4);
const projectRows=[];
for(let i=0;i<projects.length;i+=2){
  const left=`<td width="49%"><a href="${esc(projects[i].url)}">${picture(`project-${i+1}`,`${projects[i].name}: ${projects[i].description}`,'100%')}</a></td>`;
  const right=projects[i+1]?`<td width="49%"><a href="${esc(projects[i+1].url)}">${picture(`project-${i+2}`,`${projects[i+1].name}: ${projects[i+1].description}`,'100%')}</a></td>`:'';
  projectRows.push(`<tr>${left}${right}</tr>`);
}
const linkCards=(config.links||[]).slice(0,4).map((l,i)=>`<a href="${esc(l.url)}">${picture(`link-${i+1}`,`${l.label} link`,'100%')}</a>`);
const linkWidth= Math.floor(92 / Math.max(linkCards.length,1));
const readme=`<!-- Generated SVG cards. Keep the profile/cards folder alongside this README. -->\n<div align="center">\n\n${picture('header',`${config.name} - ${config.role}, ${config.location}`)}\n\n</div>\n\n${picture('about','Git-style about me commit log')}\n\n${picture('stack','Technology stack tiles')}\n\n<table><tr><td width="49%">\n\n${picture('stats','GitHub statistics: commits, pull requests, issues, stars and repositories')}\n\n</td><td width="49%">\n\n${picture('languages','Programming language distribution grid')}\n\n</td></tr></table>\n\n${picture('streak','Yearly contribution calendar and streak summary')}\n\n${picture('projects-heading','Selected projects heading')}\n\n<table>${projectRows.join('')}</table>\n\n<div align="center">\n\n${linkCards.map(x=>`<span style="display:inline-block;width:${linkWidth}%;">${x}</span>`).join('\n')}\n\n</div>\n\n${picture('footer','Terminal animation: git push origin main, Everything up-to-date')}\n`;
await writeFile(resolve(ROOT,'README.md'),readme);
console.log(`Rendered ${themes.length*11} themed SVG cards and README.md${isSample?' (sample metrics clearly labelled)':''}.`);
