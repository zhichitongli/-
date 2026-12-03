import { drawCharacter, drawCompanion } from './art.js?v=20261203-anime-guide';
import { FIELD, inAttackRange } from './battle.js?v=20261203-quiz-tools';

export const BATTLE_HERO = Object.freeze({ x: FIELD.spawnX, y: FIELD.laneY });
const sprites = new Map(), outlines = new Map();
const px = (c, x, y, w, h, color) => { c.fillStyle = color; c.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); };
const clamp = n => Math.max(0, Math.min(1, n));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

function line(c, x, y, x2, y2, color, w = 1) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x2 - x), Math.abs(y2 - y))));
  for (let i = 0; i <= n; i++) px(c, x + (x2 - x) * i / n - w / 2, y + (y2 - y) * i / n - w / 2, w, w, color);
}
function shape(c, points, color) {
  for (let y = Math.min(...points.map(p => p[1])); y <= Math.max(...points.map(p => p[1])); y++) {
    const hits = [];
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const a = points[i], b = points[j];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) hits.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
    }
    hits.sort((a, b) => a - b);
    for (let i = 0; i + 1 < hits.length; i += 2) px(c, Math.ceil(hits[i]), y, Math.floor(hits[i + 1]) - Math.ceil(hits[i]) + 1, 1, color);
  }
}
function ring(c, x, y, rx, ry, color, w = 1) {
  const p = [[x, y - ry], [x + rx * .7, y - ry * .7], [x + rx, y], [x + rx * .7, y + ry * .7], [x, y + ry], [x - rx * .7, y + ry * .7], [x - rx, y], [x - rx * .7, y - ry * .7]];
  for (let i = 0; i < p.length; i++) line(c, ...p[i], ...p[(i + 1) % p.length], color, w);
}

function sprite(kind) {
  if (sprites.has(kind)) return sprites.get(kind);
  const canvas = document.createElement('canvas'); canvas.width = 48; canvas.height = { guard: 60, slime: 35, drone: 46, brute: 63 }[kind];
  const c = canvas.getContext('2d'); c.imageSmoothingEnabled = false;
  const ink = '#151c28';
  if (kind === 'slime') {
    shape(c, [[2,31],[3,20],[8,14],[11,7],[20,2],[29,2],[38,8],[42,18],[46,26],[44,33],[6,34]], ink);
    shape(c, [[4,29],[6,20],[11,15],[14,8],[21,4],[28,4],[36,10],[40,20],[44,27],[41,31],[8,32]], '#d79230');
    shape(c, [[8,24],[11,15],[17,8],[25,6],[32,9],[37,17],[39,25],[33,29],[14,29]], '#efb845');
    px(c, 14, 10, 7, 3, '#ffe8a0'); px(c, 11, 14, 4, 2, '#f9d878');
    px(c, 12, 21, 7, 3, '#fff5d1'); px(c, 29, 21, 7, 3, '#fff5d1'); px(c, 17, 20, 2, 3, '#9b5b20'); px(c, 29, 20, 2, 3, '#9b5b20');
    shape(c, [[24,9],[28,13],[24,17],[20,13]], '#fff0ae'); px(c, 23,12,3,3,'#b77724');
    px(c, 7, 29, 7, 2, '#b7772e'); px(c, 34, 28, 6, 2, '#b7772e');
  } else if (kind === 'drone') {
    shape(c, [[24,7],[36,17],[43,17],[47,25],[38,32],[31,31],[24,40],[17,31],[10,32],[1,25],[5,17],[12,17]], ink);
    shape(c, [[24,10],[33,20],[42,20],[44,24],[36,28],[29,27],[24,36],[19,27],[12,28],[5,24],[7,20],[15,20]], '#756293');
    shape(c, [[24,14],[34,24],[24,34],[14,24]], '#b698cc');
    shape(c, [[24,18],[30,24],[24,30],[18,24]], '#3d3259');
    px(c, 22,21,5,6,'#f5c0f1'); px(c, 6,23,6,2,'#d4b2e7'); px(c,36,23,6,2,'#d4b2e7');
    px(c, 21,5,7,2,'#d3af83'); px(c,23,0,2,5,'#968d95');
    px(c, 17,37,3,4,'#b09ccb'); px(c,28,37,3,4,'#b09ccb');
  } else if (kind === 'brute') {
    px(c, 10,45,10,15,ink); px(c,29,45,10,15,ink); px(c,7,59,14,4,ink); px(c,28,59,14,4,ink);
    px(c,12,46,6,11,'#688882'); px(c,31,46,6,11,'#688882');
    shape(c, [[11,20],[37,20],[44,32],[41,49],[26,53],[7,47],[5,32]], ink);
    shape(c, [[13,23],[35,23],[39,33],[36,46],[26,49],[12,44],[10,33]], '#657b78');
    px(c,14,26,20,4,'#aabe9b'); px(c,12,40,24,4,'#3d5757'); px(c,14,44,21,3,'#b58b58');
    shape(c, [[24,29],[32,36],[24,44],[17,36]], '#2c4749'); shape(c, [[24,32],[29,36],[24,41],[20,36]], '#b0e3a7');
    px(c,2,27,8,22,ink); px(c,3,29,6,16,'#a28e6c'); px(c,39,27,8,22,ink); px(c,40,29,6,16,'#a28e6c');
    shape(c, [[13,4],[33,4],[39,10],[37,23],[31,27],[16,25],[10,18],[9,10]], ink);
    shape(c, [[15,7],[31,7],[35,12],[33,21],[28,24],[17,22],[13,17],[12,12]], '#8e9d83');
    px(c,14,13,19,7,'#283d42'); px(c,17,15,4,2,'#eac179'); px(c,27,15,4,2,'#eac179');
    px(c,15,2,5,6,'#a58a61'); px(c,29,2,5,6,'#a58a61');
  } else {
    px(c,3,29,3,24,ink); px(c,4,29,1,22,'#aa895a'); shape(c,[[0,25],[5,21],[10,27],[7,35],[1,33]],ink); px(c,2,25,5,7,'#b6a177');
    px(c,15,46,9,13,ink); px(c,29,46,9,13,ink); px(c,17,48,5,9,'#a39973'); px(c,30,48,5,9,'#8e936f');
    px(c,16,51,7,2,'#d6c894'); px(c,29,52,7,2,'#c6ba88'); px(c,13,57,12,3,ink); px(c,28,57,12,3,ink);
    shape(c,[[14,29],[34,29],[40,39],[37,50],[26,48],[14,51],[10,41]],ink);
    shape(c,[[16,32],[32,32],[36,40],[33,47],[24,45],[16,48],[14,40]],'#71614f');
    px(c,12,41,26,5,'#493c35'); px(c,14,42,23,2,'#b68b57'); px(c,28,41,6,6,'#c6c5a6'); px(c,29,42,4,4,'#3b514d');
    px(c,9,32,5,11,'#8a9980'); px(c,6,38,7,5,'#b7b18c'); px(c,36,33,5,10,'#829880'); px(c,36,41,7,4,'#b7b18c');
    shape(c,[[12,17],[8,10],[17,11],[21,7],[28,10],[35,8],[35,14],[42,15],[39,21],[44,25],[40,30],[42,35],[33,34],[29,40],[25,35],[18,39],[15,34],[8,35],[10,29],[5,25],[10,21]],ink);
    shape(c,[[13,17],[12,12],[19,15],[22,10],[28,14],[32,11],[33,18],[38,18],[35,22],[40,25],[36,29],[38,32],[31,32],[28,36],[23,32],[19,35],[16,31],[11,32],[14,27],[9,25],[14,22]],'#a39275');
    shape(c,[[13,17],[13,13],[19,16],[22,12],[28,16],[32,13],[33,19],[25,23],[17,22]],'#d4bf94');
    shape(c,[[17,15],[10,0],[14,2],[21,16]],ink); line(c,13,4,18,13,'#82938c',2);
    shape(c,[[29,15],[34,1],[38,0],[35,9],[32,18]],ink); line(c,35,3,31,14,'#82938c',2);
    shape(c,[[19,17],[29,16],[34,21],[31,29],[25,34],[18,29],[15,22]],'#46544d');
    shape(c,[[20,18],[28,18],[32,21],[29,28],[25,32],[20,28],[17,22]],'#e7e0b9');
    px(c,18,22,5,2,'#66726a'); px(c,27,21,4,2,'#66726a'); line(c,25,18,24,23,'#cc9e57'); line(c,24,23,27,26,'#f6bd61'); line(c,27,26,24,30,'#b88949');
  }
  sprites.set(kind, canvas); return canvas;
}

function highlight(kind) {
  if (outlines.has(kind)) return outlines.get(kind);
  const source = sprite(kind), canvas = document.createElement('canvas'); canvas.width = source.width; canvas.height = source.height;
  const c = canvas.getContext('2d'); c.drawImage(source, 0, 0); c.globalCompositeOperation = 'source-in'; c.fillStyle = '#ffe19a'; c.fillRect(0,0,canvas.width,canvas.height);
  outlines.set(kind, canvas); return canvas;
}

function background(c, camera, time) {
  px(c,0,0,640,360,'#243036'); px(c,0,44,640,132,'#34454b'); px(c,0,176,640,184,'#354947');
  for (let i = Math.floor(camera / 160) - 1; i < Math.floor(camera / 160) + 6; i++) {
    const x = i * 160 - camera;
    px(c,x,38,9,146,'#1b2a32'); px(c,x+2,42,2,136,'#6d8081');
    px(c,x+19,62,120,85,'#172731'); px(c,x+23,66,112,77,i % 2 ? '#354044' : '#2d3a48');
    const tint = ['#d6a767','#80baa3','#a28bc5'][((i % 3)+3)%3];
    px(c,x+28,71,102,2,tint); px(c,x+26,134,106,3,'#60706f');
    for (let n = 0; n < 6; n++) { px(c,x+34+n*15,88+(n%2)*4,7,22,n%2?'#5e6e70':'#4b5f67'); }
    px(c,x+45,49,62,3,tint); px(c,x+50,53,52,2,'#6d7773');
    px(c,x+22,155,110,5,'#b58c5b'); px(c,x+28,156,7,3,'#e0b373');
    px(c,x+9,183,142,1,'#93a199'); px(c,x+9,264,142,1,'#192c31');
    line(c,x+35,185,x+6,360,'#607875'); line(c,x+124,185,x+151,360,'#607875');
    for (let n = 0; n < 3; n++) { px(c,x+51+n*18,241,9,2,'#8ca18c'); line(c,x+58+n*18,237,x+63+n*18,242,'#d6b573'); line(c,x+63+n*18,242,x+58+n*18,247,'#d6b573'); }
    px(c,x+71,306,22,2,'#a98c65'); px(c,x+75,307,20,1,'#62766c');
  }
  px(c,0,173,640,8,'#172b33'); px(c,0,180,640,2,'#779388');
  px(c,0,281,640,1,'#718d80'); px(c,0,337,640,23,'#253936'); px(c,0,339,640,2,'#5e756a');
  c.save(); c.globalAlpha = .08;
  for(let n=0;n<4;n++) px(c,(n*190-camera*.6+2000)%800-80,60,90,190,n%2?'#9b72d7':'#efb755');
  c.restore();
}

export function battleTargetAt(point, battle) {
  const enemy = battle.enemies[0], s = sprite(enemy.kind), x = enemy.x - battle.cameraX;
  return enemy.hp > 0 && Math.abs(point.x - x) <= 52 && point.y >= enemy.y - s.height * 2 && point.y <= enemy.y + 10 ? enemy.id : null;
}

function text(c, value, x, y, p, color, large = false) {
  c.save(); c.globalAlpha = Math.min(1, (1-p)*4); c.font = `${large?23:16}px monospace`; c.textAlign = 'center';
  c.fillStyle='#12212b'; c.fillText(value,Math.round(x+1),Math.round(y-p*24+2)); c.fillStyle=color; c.fillText(value,Math.round(x),Math.round(y-p*24)); c.restore();
}

function skillEffect(c, hx, hy, ex, ey, p) {
  const power = Math.sin(p*Math.PI);
  c.save(); c.globalAlpha=power*.85;
  ring(c,(hx+ex)/2,hy+5,120*power,25*power,'#a88ad1'); ring(c,(hx+ex)/2,hy+5,88*power,18*power,'#f2d694');
  for(let i=0;i<16;i++){const a=i*Math.PI/8+p; px(c,hx+Math.cos(a)*35,hy-29+Math.sin(a)*45,2,5,i%2?'#b8f0de':'#e4bcf3');}
  if(p>.2&&p<.87){const v=Math.sin((p-.2)/.67*Math.PI); line(c,hx+12,hy-27,ex,ey-45,'#956bae',8*v); line(c,hx+12,hy-27,ex,ey-45,'#fff0c4',3*v);
    px(c,ex-12*v,ey-134,24*v,134,'#8661aa'); px(c,ex-3*v,ey-134,6*v,134,'#f6e2ba');
    for(let i=0;i<3;i++)ring(c,ex,ey-50,24+clamp((p-.25-i*.08)*3)*50,28+clamp((p-.25-i*.08)*3)*38,i%2?'#d7f6d6':'#dcadea',i%2?2:1);
    for(let i=0;i<20;i++){const a=i*2.399,r=20+clamp((p-.3)*2.5)*(20+i%5*10); line(c,ex+Math.cos(a)*r,ey-50+Math.sin(a)*r*.8,ex+Math.cos(a)*(r+5),ey-50+Math.sin(a)*(r+5)*.8,i%2?'#f8dc9e':'#bd9fe3',1);}
  } c.restore();
}

export function drawBattleScene(c, state, b, time, effect) {
  background(c,b.cameraX,time);
  const enemy=b.enemies[0], source=sprite(enemy.kind), ex=enemy.x-b.cameraX, ey=enemy.y, hx=b.hero.x-b.cameraX, hy=b.hero.y;
  const p=effect?clamp((time-effect.startTime)/effect.duration):0;
  const player=effect?.kind==='player', skill=player&&effect.action==='skill', basic=player&&!skill;
  const windup=effect?.kind==='windup', impact=effect?.kind==='enemy', attack=b.pendingAttack;
  const defense=b.action==='defend'&&['question','feedback'].includes(b.phase);
  const target=(attack?.targetX??b.hero.x)-b.cameraX;
  const lunge=basic?Math.min(22,Math.max(0,ex-hx-52))*Math.sin(p*Math.PI):0;
  const heroX=hx+lunge+(impact&&!effect.dodged?Math.sin(p*30)*(effect.defended?1:4):0);
  let enemyX=ex, enemyY=ey, scaleX=1, scaleY=1;
  if(windup||defense||impact){
    const destination=target+(enemy.pattern==='jump'?0:enemy.pattern==='beam'?ex-target:56);
    if(windup){
      if(enemy.pattern==='jump'){const t=smooth(.15,1,p); enemyX=ex+(destination-ex)*t; enemyY-=Math.sin(t*Math.PI)*112; scaleY=p<.15?.8:1; scaleX=p<.15?1.15:1;}
      else if(enemy.pattern==='melee')enemyX=ex+(destination-ex)*smooth(.05,.8,p);
      else if(enemy.pattern==='ram')enemyX=ex+(destination-ex)*smooth(.5,1,p);
    }else if(defense){enemyX=destination; if(enemy.pattern==='jump')enemyY-=30;}
    else if(impact){enemyX=destination+(ex-destination)*smooth(.4,1,p); if(enemy.pattern==='jump'&&p<.35){scaleX=1.25;scaleY=.68;} }
  }
  c.save();
  if(b.phase==='explore'){
    const gate=b.nextGateX-b.cameraX;
    px(c,gate-2,188,4,63,'#a2dbaa'); ring(c,gate,251,30,8,'#d6dfaa');
    for(let i=0;i<3;i++)line(c,gate-22+i*8,205,gate-16+i*8,212,'#d4e8b4',2);
  }
  if(windup){
    c.save(); c.globalAlpha=.28+p*.25; shape(c,[[target-attack.radius,hy-9],[target+attack.radius,hy-9],[target+attack.radius+8,hy+9],[target-attack.radius-8,hy+9]],enemy.pattern==='beam'?'#c98dcf':'#e1a15a'); c.restore();
    ring(c,target,hy,attack.radius,12,'#ffcf87',2); ring(c,target,hy,attack.radius*(1-p),12*(1-p),'#f3e2b5');
    if(enemy.pattern==='beam'){for(let i=0;i<8;i++)line(c,ex-10+(target-ex)*i/8,ey-50+(hy-ey)*i/8,ex-10+(target-ex)*(i+.45)/8,ey-50+(hy-ey)*(i+.45)/8,'#cc9ce6',1);}
  }
  if(enemy.hp>0||player){
    c.save(); c.globalAlpha=enemy.hp>0?1:1-smooth(.4,.96,p);
    if(player&&effect.damage>0&&p>.35&&p<.68)enemyX+=Math.sin(p*80)*3;
    px(c,enemyX-30,ey+2,60,4,'#1b3234');
    const w=96*scaleX,h=source.height*2*scaleY, bob=enemy.kind==='drone'?Math.round(Math.sin(time*3)*4):b.hero.moving?0:Math.round(Math.sin(time*1.5));
    const x=Math.round(enemyX-w/2),y=Math.round(enemyY-h+bob);
    if(inAttackRange(b)&&enemy.hp>0&&['player','question','feedback'].includes(b.phase)){
      const mask=highlight(enemy.kind); for(const [dx,dy]of[[-2,0],[2,0],[0,-2],[0,2]])c.drawImage(mask,x+dx,y+dy,w,h);
      ring(c,enemyX,ey+4,47,8,'#f2cf7f');
    }
    c.drawImage(source,x,y,w,h);
    if(enemy.armorBroken){line(c,enemyX-20,ey-70,enemyX+20,ey-26,'#e4cb7e',2); px(c,enemyX-10,ey-51,4,7,'#273a3e');}
    if(enemy.exposed)ring(c,enemyX,enemyY-45,22+Math.sin(time*4)*2,22,'#ffd2e9');
    c.restore();
  }
  c.save(); c.globalAlpha=b.hero.hp>0||b.phase==='settling'||b.phase==='finished'?1:.5;
  c.translate(Math.round(heroX),hy); c.scale(2,2); drawCharacter(c,0,0,state.player.gender,basic||skill?'right':b.hero.direction,b.hero.moving?state.player.walkPhase:basic?p*7:0); c.restore();
  if(state.companion){c.save();c.translate(Math.round(hx+(state.companion.x-state.player.x)*2+lunge*.8),Math.round(hy+(state.companion.y-state.player.y)*2));c.scale(1.25,1.25);drawCompanion(c,{x:0,y:0},time,b.hero.direction);c.restore();}
  if(basic){
    if(p>.18&&p<.7){const a=-1.8+smooth(.2,.6,p)*3.7,r=effect.action==='heavy'?48:36;line(c,heroX+16,hy-42,heroX+16+Math.cos(a)*r,hy-42+Math.sin(a)*r,'#d7a65e',5);line(c,heroX+16,hy-42,heroX+16+Math.cos(a)*r,hy-42+Math.sin(a)*r,'#fff2c9',2);}
    if(effect.damage>0&&p>.35&&p<.7){const r=(effect.action==='heavy'?40:26)*Math.sin((p-.35)/.35*Math.PI);line(c,ex-r,ey-42-r,ex+r,ey-42+r,'#fff0c7',2);line(c,ex-r,ey-42+r,ex+r,ey-42-r,'#e6b682',2);}
    if(p>.38)text(c,effect.damage?String(effect.damage):'未命中',ex,ey-source.height*2,(p-.38)/.62,'#ffedb8',effect.action==='heavy');
    if(effect.energyGained&&p>.12&&p<.7)text(c,`+${effect.energyGained} 能量`,hx,hy-91,(p-.12)/.58,'#ddc3ff');
    if(effect.resistanceReduction&&p>.5)text(c,`抗性 −${effect.resistanceReduction}`,ex,ey-15,(p-.5)/.5,'#b6d5bd');
  }
  if(skill){skillEffect(c,heroX,hy,ex,ey,p);if(p>.4){text(c,String(effect.damage),ex,ey-source.height*2-10,(p-.4)/.6,'#ffeab3',true);if(effect.healing)text(c,`+${effect.healing}`,hx,hy-91,(p-.4)/.6,'#b3edbc');}}
  if(impact){
    if(enemy.pattern==='beam'&&p<.45)line(c,ex-12,ey-48,target,hy-24,'#ebb1ec',5*(1-p));
    if(enemy.pattern==='jump'&&p<.5){ring(c,target,hy,18+p*72,5+p*17,'#ffd188',2);for(let i=0;i<8;i++){const a=i*Math.PI/4;px(c,target+Math.cos(a)*p*90,hy+Math.sin(a)*p*30-10,3,3,'#c9a165');}}
    if(effect.defended&&p<.75)ring(c,heroX+13,hy-39,26,44,'#bde7c0',2);
    if(p>.1)text(c,effect.dodged?'闪避':`−${effect.damage}`,heroX,hy-91,(p-.1)/.9,effect.dodged?'#d2efc2':effect.defended?'#c8e8c7':'#efb399');
  }
  c.restore();
}
