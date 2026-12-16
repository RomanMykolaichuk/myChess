import {Chess} from './vendor/chess.js';
export {Chess};
export const score = g => g.result==='W'?1:g.result==='D'?.5:0;
const norm=s=>String(s||'').toLowerCase();
export function parsePGN(raw, username) {
  if (!username.trim()) throw Error('Вкажіть нікнейм гравця.');
  const chunks=raw.replace(/^\uFEFF/,'').trim().split(/\r?\n\s*(?=\[Event\s+")/);
  const games=[], errors=[];
  for(const chunk of chunks){
    if(!chunk.trim())continue;
    try {
      const chess=new Chess(); chess.loadPgn(chunk.trim(),{strict:false});
      const h=chess.getHeaders(), white=norm(h.White)===norm(username), black=norm(h.Black)===norm(username);
      if(!white&&!black)continue;
      if(h.Variant && h.Variant!=='Standard')continue;
      if(!['1-0','0-1','1/2-1/2'].includes(h.Result))continue;
      const history=chess.history({verbose:true}); if(!history.length)continue;
      const color=white?'w':'b', side=white?'White':'Black', opponent=white?'Black':'White';
      const id=h.GameId||h.Site?.match(/lichess\.org\/(?:game\/)?([A-Za-z0-9]{8})\b/)?.[1]||[h.Date,h.UTCTime,h.White,h.Black,history.map(m=>m.san).join(' ')].join('|');
      games.push({id,player:username,color,white:h.White,black:h.Black,opponent:h[opponent],result:h.Result==='1/2-1/2'?'D':(h.Result==='1-0')===white?'W':'L',date:h.UTCDate||h.Date||'',time:h.UTCTime||'',rating:Number(h[side+'Elo'])||null,delta:h[side+'RatingDiff']!==undefined&&Number.isFinite(Number(h[side+'RatingDiff']))?Number(h[side+'RatingDiff']):null,oppRating:Number(h[opponent+'Elo'])||null,timeControl:h.TimeControl||'?',termination:h.Termination||'',eco:h.ECO||'',opening:h.Opening||openingName(history),moves:history.map(m=>({san:m.san,uci:m.from+m.to+(m.promotion||''),before:m.before,after:m.after})),pgn:chunk.trim()});
    } catch(e){errors.push(String(e.message));}
  }
  return {games,errors};
}
export function openingName(h){
  const m=h.map(x=>x.san);
  if(m[0]==='e4'&&m[1]==='e5'&&m[2]==='Nc3'&&m[4]==='f4')return 'Віденський гамбіт';
  if(m[0]==='e4'&&m[1]==='c5'&&m[2]==='d4'&&m[3]==='cxd4'&&m[4]==='c3')return m[5]==='dxc3'?'Гамбіт Морра (прийнятий)':'Гамбіт Морра (відхилений)';
  if(m[0]==='e4'&&m[1]==='c6')return m[4]==='e5'?'Каро — Канн: просування':m[4]==='exd5'?'Каро — Канн: розмін':'Каро — Канн';
  return {'e4 e5':'Відкриті дебюти','e4 c5':'Сицилійський захист','e4 d5':'Скандинавський захист','e4 e6':'Французький захист','e4 d6':'Захист з 1…d6','e4 g6':'Сучасний захист','d4 Nf6':'Індійські побудови'}[m.slice(0,2).join(' ')]||m.slice(0,2).join(' ');
}
export function summarize(games){
  const out={n:games.length,W:0,D:0,L:0,score:0,rating:null,opening:[],colors:[],timeWins:0,timeLosses:0};
  const groups=new Map(),colors=new Map();
  for(const g of games){
    out[g.result]++;out.score+=score(g);
    if(g.termination==='Time forfeit'){out.timeWins+=g.result==='W';out.timeLosses+=g.result==='L'}
    for(const [map,key] of [[groups,g.color+' | '+g.opening],[colors,g.color]]){
      const a=map.get(key)||{key,n:0,points:0,W:0,D:0,L:0};
      a.n++;a.points+=score(g);a[g.result]++;map.set(key,a);
    }
  }
  out.score=games.length?100*out.score/games.length:0;
  const latest=[...games].filter(g=>g.rating).sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time))[0];
  out.rating=latest?latest.rating+(latest.delta??0):null;
  out.opening=[...groups.values()].sort((a,b)=>b.n-a.n);
  out.colors=[...colors.values()];
  return out;
}
export function classify(loss){return loss>=200?'Груба помилка':loss>=100?'Помилка':loss>=50?'Неточність':'Добрий хід'}
export function pov(e,fen,color){const turn=fen.split(' ')[1]; const n=e.type==='mate'?(e.value===0?-100000:Math.sign(e.value)*(100000-Math.abs(e.value)*100)):e.value; return turn===color?n:-n}
export function analyzeMove(before,after,move,color){
  const loss=Math.max(0,pov(before,move.before,color)-pov(after,move.after,color));
  return {loss,category:classify(loss),best:before.best,pv:before.pv};
}
export function findExercises(games,analysis){
  const lookup=new Map(games.map(g=>[g.id,g]));
  return Object.entries(analysis).flatMap(([id,a])=>{
    const g=lookup.get(id); if(!g)return [];
    return (a.errors||[]).filter(e=>e.loss>=100&&e.best&&e.best!==g.moves[e.ply]?.uci).map(e=>({...e, id:id+':'+e.ply,gameId:id,fen:g.moves[e.ply].before,actual:g.moves[e.ply].san,color:g.color,opponent:g.opponent}));
  }).sort((a,b)=>b.loss-a.loss);
}
export function uciMove(chess,uci){ return chess.move({from:uci.slice(0,2),to:uci.slice(2,4),...(uci.length===5?{promotion:uci[4]}:{})})}
