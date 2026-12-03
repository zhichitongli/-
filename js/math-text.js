// Existing question wording is preserved. New content may use $...$, $$...$$,
// \(...\), or \[...\] for explicit LaTeX; legacy Unicode math is formatted too.
const SUB = Object.fromEntries([... '₀₁₂₃₄₅₆₇₈₉ₐₑₒₓᵢⱼₖₗₘₙₚₛₜ₊₋'].map((c,i)=>[c,'0123456789aeoxijkl mnpst+-'.replaceAll(' ','')[i]]));
const SUPER_CHARS = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁽⁾ⁿˣᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐᵒᵖʳˢᵗᵘᵛʷʸᶻᴸᵀ';
const SUPER_VALUES = '0123456789+-()nxabcdefghijkl moprstuvwyzLT'.replaceAll(' ','');
const SUP = Object.fromEntries([...SUPER_CHARS].map((c,i)=>[c,SUPER_VALUES[i]]));
const FUNCTIONS = /^(arcsin|arccos|arctan|arccot|sinh|cosh|tanh|sqrt|sin|cos|tan|cot|sec|csc|exp|log|ln|lim|max|min|sup|inf)/;
const OPS = { '→':'\\to', '↔':'\\leftrightarrow', '⇒':'\\Rightarrow', '⇔':'\\Leftrightarrow', '∞':'\\infty', '∼':'\\sim', '≈':'\\approx', '≠':'\\ne', '≤':'\\le', '≥':'\\ge', '∈':'\\in', '∉':'\\notin', '⊂':'\\subset', '∪':'\\cup', '∩':'\\cap', '±':'\\pm', '∂':'\\partial', '∇':'\\nabla', 'ε':'\\varepsilon', 'φ':'\\varphi', 'ξ':'\\xi', 'δ':'\\delta', 'θ':'\\theta', 'α':'\\alpha', 'β':'\\beta', 'π':'\\pi', 'λ':'\\lambda', 'Δ':'\\Delta', 'Σ':'\\Sigma', '…':'\\ldots' };
const RELATIONS = new Set(['=', '<', '>', '→', '↔', '⇒', '⇔', '∼', '≈', '≠', '≤', '≥', '∈', '∉', '⊂']);
const escaped = c => ({'%':'\\%','&':'\\&','#':'\\#','_':'\\_','{':'\\{','}':'\\}'}[c] || OPS[c] || c);

function scripts(text) {
  return text.replace(/[₀₁₂₃₄₅₆₇₈₉ₐₑₒₓᵢⱼₖₗₘₙₚₛₜ₊₋]+/gu,s=>'_{'+[...s].map(c=>SUB[c]).join('')+'}')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁽⁾ⁿˣᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐᵒᵖʳˢᵗᵘᵛʷʸᶻᴸᵀ]+/gu,s=>'^{'+[...s].map(c=>SUP[c]).join('')+'}')
    .replace(/[−–]/gu,'-').replace(/[′’]/gu,"'").replace(/″/gu,"''").replace(/‴/gu,"'''");
}

function tokens(text) {
  const result=[]; let s=scripts(text);
  while(s.length) {
    if (/^\s/.test(s)) { s=s.trimStart(); continue; }
    const n=s.match(/^(?:\d+(?:\.\d+)?|\.\d+)/), fn=s.match(FUNCTIONS), differential=s.match(/^d([a-zA-Zα-ω])/u);
    if (s.startsWith('...')) { result.push({v:'…'}); s=s.slice(3); }
    else if (n) { result.push({v:n[0],kind:'number'}); s=s.slice(n[0].length); }
    else if (fn) { result.push({v:fn[0],kind:'function'}); s=s.slice(fn[0].length); }
    else if (differential) { result.push({v:differential[0],tex:'\\mathrm{d}'+escaped(differential[1])}); s=s.slice(2); }
    else { const c=[...s][0]; result.push({v:c}); s=s.slice(c.length); }
  }
  return result;
}

export function legacyMathToLatex(text) {
  const list=tokens(text); let cursor=0;
  const peek=()=>list[cursor]?.v;
  const atom=tex=>({tex,kind:'symbol'});
  const interior=n=>n.kind==='group'?n.inner:n.tex;
  function group() {
    const open=list[cursor++].v, close={ '(':')','[':']','{':'}' }[open];
    const inner=expression(0,new Set([close,')',']','}'])).tex;
    const actual=[')',']','}'].includes(peek())?list[cursor++].v:close;
    return {kind:'group',inner,tex:(open==='{'?'\\{':open)+inner+(actual==='}'?'\\}':actual)};
  }
  function argument() {
    if (peek()==='{') { const g=group(); return g.inner; }
    if (peek()==='('||peek()==='[') return group().tex;
    if (peek()==='-'||peek()==='+') return list[cursor++].v+primary().tex;
    const t=list[cursor++]; return t ? t.tex||escaped(t.v) : '';
  }
  function bounds() {
    let value='';
    while(peek()==='_'||peek()==='^') { const mark=list[cursor++].v; value+=mark+'{'+argument()+'}'; }
    return value;
  }
  function primary() {
    if (cursor>=list.length) return atom('');
    let n; const token=list[cursor], v=token.v;
    if (v==='('||v==='['||v==='{') n=group();
    else if(v==='+'||v==='-') { cursor++; n=atom(v+expression(29,new Set([')',']','}',','])).tex); }
    else if(v==='|') { cursor++; const inner=expression(0,new Set(['|'])).tex; if(peek()==='|')cursor++; n=atom('\\lvert '+inner+'\\rvert'); }
    else if(v==='∫'||v==='∑'||v==='lim') {
      cursor++; let prefix=v==='∫'?'\\int':v==='∑'?'\\sum':'\\lim';
      if(v==='lim'&&peek()==='(') prefix+='_{'+group().inner+'}';
      prefix+=bounds();
      n=atom(prefix+' '+expression(6,new Set([')',']','}',','])).tex);
    } else if(token.kind==='function'||v==='√') {
      cursor++; const power=bounds();
      const arg=peek()&&!RELATIONS.has(peek())&&!['+', '-', '/', '*', '×','·',',',')',']','}'].includes(peek())?primary():atom('');
      n=atom(v==='sqrt'||v==='√'?'\\sqrt{'+interior(arg)+'}':'\\'+v+power+' '+arg.tex);
    } else {
      cursor++; n={tex:token.tex || (v==='d'&&peek()==='/'?'\\mathrm{d}':escaped(v)),kind:token.kind||'symbol'};
    }
    while(cursor<list.length) {
      if (peek()==='^'||peek()==='_') {const mark=list[cursor++].v;n={tex:n.tex+mark+'{'+argument()+'}',kind:'power'};}
      else if(peek()==="'") {let count=0;while(peek()==="'"){cursor++;count++;}n={tex:n.tex+'^{'+Array(count).fill('\\prime').join(' ')+'}',kind:'prime'};}
      else if(peek()==='!') {cursor++;n={tex:n.tex+'!',kind:'factorial'};}
      else if(peek()==='('&&['symbol','prime','power','call'].includes(n.kind)){n={tex:n.tex+group().tex,kind:'call'};}
      else break;
    }
    return n;
  }
  function expression(min=0,stops=new Set()) {
    if(cursor>=list.length||stops.has(peek()))return atom('');
    let left=primary();
    while(cursor<list.length&&!stops.has(peek())&&![')',']','}'].includes(peek())) {
      const op=peek();
      const precedence=RELATIONS.has(op)?5:[';',',',':'].includes(op)?2:['+','-','±'].includes(op)?10:20;
      if(precedence<min)break;
      const binary=RELATIONS.has(op)||[';',',',':','+','-','±','/','*','×','·','÷'].includes(op);
      if(binary)cursor++;
      const before=cursor, right=expression(precedence+1,stops);
      if(cursor===before&&!binary){cursor++;left=atom(left.tex+' '+escaped(op));continue;}
      if(op==='/'||op==='÷')left=atom('\\frac{'+interior(left)+'}{'+interior(right)+'}');
      else left=atom(left.tex+(binary?' '+(op==='*'||op==='×'||op==='·'?'\\cdot':escaped(op))+' ':' ')+right.tex);
    }
    return left;
  }
  return expression().tex;
}

function isMath(text) {
  const s=text.trim();
  if(!s)return false;
  if(/^[A-Za-z]{4,}$/.test(s)&&!FUNCTIONS.test(s))return false;
  return /[A-Za-z0-9α-ωΑ-Ω∫∑√∞]/u.test(s);
}

export function mathSegments(text) {
  const parts=String(text).split(/(\$\$[\s\S]*?\$\$|\$[^$\n]+?\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\])/g);
  const segments=parts.flatMap(part=>{
    if(!part)return [];
    if(part.startsWith('$$')&&part.endsWith('$$'))return [{text:part,tex:part.slice(2,-2),display:true}];
    if(part.startsWith('$')&&part.endsWith('$'))return [{text:part,tex:part.slice(1,-1)}];
    if((part.startsWith('\\(')&&part.endsWith('\\)'))||(part.startsWith('\\[')&&part.endsWith('\\]')))return [{text:part,tex:part.slice(2,-2),display:part.startsWith('\\[')}];
    return part.split(/([\u3400-\u9fff\u3000-\u303f\uff00-\uffef\n]+)/u).filter(Boolean).map(s=>isMath(s)?{text:s,tex:legacyMathToLatex(s)}:{text:s});
  });
  return segments.reduce((list,part)=>{
    if(!part.tex&&list.length&&!list.at(-1).tex)list.at(-1).text+=part.text;
    else list.push(part);
    return list;
  },[]);
}

export function renderMathText(element,text) {
  element.replaceChildren();
  for(const part of mathSegments(text)) {
    if(!part.tex||!globalThis.katex) { element.appendChild(document.createTextNode(part.text)); continue; }
    const span=document.createElement('span'); span.className='math-formula';
    try { globalThis.katex.render(part.tex,span,{displayMode:!!part.display,throwOnError:true,strict:'ignore',trust:false,maxExpand:1000,maxSize:10}); }
    catch { span.textContent=part.text; }
    element.appendChild(span);
  }
}
