import {Chess,parsePGN,summarize,findExercises,analyzeMove,pov,uciMove} from './core.js';
import {get,set} from './storage.js';
import {Engine} from './engine.js';
import {TrainingLine,continuation,acceptableMove,uciOf} from './training.js';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct=x=>x.toFixed(1).replace('.',',')+'%';
const color=c=>c==='w'?'Білі':'Чорні';
const result=r=>({W:'Перемога',D:'Нічия',L:'Поразка'}[r]);
const formatDate=s=>s||'—';
const engine=new Engine();
let games=[], analyses={}, attempts=[], username='', active=null, cursor=0, orientation='w', running=false, cancelled=false, exercise=null, trainingBoard=null, selected=null, answered=false, hintUsed=false, checking=false, page='dashboard';
let lastAttempt=null, trainingLine=null, reviewMode=false, trainingReference=null, reviewEvaluation=null, pendingReply=false, trainingMistakes=0;
const pieceName={p:'пішак',r:'тура',n:'кінь',b:'слон',q:'ферзь',k:'король'};
function notice(msg,error=false){$('notice').textContent=msg;$('notice').className=error?'error':''}
function sortedGames(){return [...games].sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time))}
function show(which){page=which;document.querySelectorAll('.page').forEach(s=>s.hidden=s.id!==which);document.querySelectorAll('[data-page]').forEach(b=>b.classList.toggle('active',b.dataset.page===which));if(which==='dashboard')dashboard();if(which==='games')renderGames();if(which==='analysis')renderAnalysis();if(which==='training'){if(!exercise)chooseExercise();else renderTraining()}}
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>show(b.dataset.page));
document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>show(b.dataset.go));
function chart(canvas,points,{baseline=null,axis=''}={}){
 const ctx=canvas.getContext('2d'),width=Math.max(220,canvas.clientWidth||300),h=Number(canvas.getAttribute('height'))||160,dpr=devicePixelRatio||1;
 canvas.width=width*dpr;canvas.height=h*dpr;canvas.style.height=h+'px';ctx.scale(dpr,dpr);ctx.clearRect(0,0,width,h);ctx.font='11px system-ui';ctx.fillStyle='#667a77';
 if(!points.length){ctx.fillText('Дані ще відсутні',12,26);return}
 const p=points.map(Number),lo=Math.min(...p,baseline??Infinity),hi=Math.max(...p,baseline??-Infinity),min=lo===hi?lo-1:lo,max=lo===hi?hi+1:hi;
 const x=i=>42+i*(width-54)/Math.max(1,p.length-1),y=n=>12+(max-n)*(h-33)/(max-min);
 for(let i=0;i<4;i++){const v=min+i*(max-min)/3,yy=y(v);ctx.strokeStyle='#dce5df';ctx.beginPath();ctx.moveTo(40,yy);ctx.lineTo(width-10,yy);ctx.stroke();ctx.fillText(Math.round(v).toString(),3,yy+4)}
 if(baseline!==null){ctx.strokeStyle='#7c8e87';ctx.setLineDash([4,3]);ctx.beginPath();ctx.moveTo(40,y(baseline));ctx.lineTo(width-10,y(baseline));ctx.stroke();ctx.setLineDash([])}
 ctx.strokeStyle='#13836f';ctx.lineWidth=2;ctx.beginPath();p.forEach((v,i)=>i?ctx.lineTo(x(i),y(v)):ctx.moveTo(x(i),y(v)));ctx.stroke();
 if(p.length===1){ctx.beginPath();ctx.arc(x(0),y(p[0]),3,0,Math.PI*2);ctx.fillStyle='#13836f';ctx.fill()}
 ctx.fillStyle='#667a77';ctx.fillText(axis||'1',42,h-3);ctx.textAlign='right';ctx.fillText(String(p.length),width-10,h-3);ctx.textAlign='left';
}
function dashboard(){
 const s=summarize(games),a=Object.values(analyses).length,ex=findExercises(games,analyses);
 $('welcome').textContent=username?username+' · '+s.n+' завершених партій':'Імпортуйте партії, щоб розпочати аналіз.';
 $('kpis').innerHTML=[['Рейтинг',s.rating??'—','Останнє значення в PGN'],['Партій',s.n,s.W+' перемог · '+s.L+' поразок'],['Очки',pct(s.score),s.D+' нічиїх'],['Проаналізовано',a,ex.length+' позицій для тренування']].map(([l,v,d])=>'<div class="kpi"><span>'+esc(l)+'</span><strong>'+esc(v)+'</strong><small>'+esc(d)+'</small></div>').join('');
 const points=sortedGames().reverse().filter(g=>g.rating).map(g=>g.rating+(g.delta??0));chart($('rating'),points,{axis:'Партії'});
 $('rating-note').textContent=points.length?'За імпортованими партіями; різні контролі часу можуть мати різні рейтинги.':'Імпортуйте файл PGN з рейтингами.';
 $('colors').innerHTML=s.colors.length?s.colors.map(c=>bar(color(c.key),100*c.points/c.n,c.n+' партій')).join(''):'<p class="empty">Немає даних</p>';
 const solved=new Set(attempts.filter(a=>a.correct&&!a.hint).map(a=>a.id)).size;
 $('progress').innerHTML='<p><strong>'+solved+'</strong> вправ розв’язано без підказок · '+attempts.length+' спроб</p><p>За часом: '+s.timeWins+' перемог / '+s.timeLosses+' поразок</p>';
 $('openings').innerHTML=s.opening.length?s.opening.slice(0,20).map(a=>bar(color(a.key.split(' | ')[0])+': '+a.key.split(' | ')[1],100*a.points/a.n,a.n+' партій')).join(''):'<p class="empty">Поки немає імпортованих партій.</p>';
}
function bar(label,p,n){return '<div class="bar-row"><div class="bar-head"><span>'+esc(label)+' <small class="muted">· '+esc(n)+'</small></span><strong>'+pct(p)+'</strong></div><div class="bar '+(p<45?'bad':'')+'"><i style="width:'+Math.max(0,Math.min(100,p))+'%"></i></div></div>'}
function renderGames(){
 const q=$('search').value.trim().toLowerCase(),r=$('filter-result').value,c=$('filter-color').value;
 const list=sortedGames().filter(g=>(!q||[g.opponent,g.opening,g.date,g.eco].join(' ').toLowerCase().includes(q))&&(!r||g.result===r)&&(!c||g.color===c));
 $('game-list').innerHTML=list.length?'<div class="table-scroll"><table><thead><tr><th>Суперник / дебют</th><th>Дата</th><th>Колір</th><th>Результат</th><th>Аналіз</th></tr></thead><tbody>'+list.map((g,i)=>'<tr><td><strong>'+esc(g.opponent)+'</strong><br><small class="muted">'+esc(g.opening)+'</small></td><td>'+esc(formatDate(g.date))+'</td><td>'+color(g.color)+'</td><td><span class="badge '+(g.result==='W'?'win':g.result==='L'?'loss':'')+'">'+result(g.result)+'</span></td><td><button class="game-action" data-i="'+i+'">'+(analyses[g.id]?'Переглянути':'Відкрити')+'</button></td></tr>').join('')+'</tbody></table></div>':'<p class="empty">Немає партій за вибраними умовами.</p>';
 $('game-list').querySelectorAll('button').forEach(b=>b.onclick=()=>openGame(list[+b.dataset.i]));
 $('batch').disabled=running||!games.length;
}
['search','filter-result','filter-color'].forEach(id=>$(id).addEventListener('input',renderGames));
async function mergeGames(incoming){const unique=new Map(games.map(g=>[g.id,g]));let added=0;for(const g of incoming){if(!unique.has(g.id))added++;unique.set(g.id,g)}games=[...unique.values()];await set('games',games);return added}
async function importText(raw,name){if(games.length&&games.some(g=>g.player.toLowerCase()!==name.toLowerCase()))throw Error('Ця база призначена для одного гравця. Для іншого профілю використайте окремий браузерний профіль.');const parsed=parsePGN(raw,name);if(!parsed.games.length)throw Error('Не знайдено завершених стандартних партій для '+name+'. '+(parsed.errors.length?'Помилки PGN: '+parsed.errors.length:''));username=name;await set('username',username);const added=await mergeGames(parsed.games);notice('Імпортовано '+parsed.games.length+' партій · нових '+added+' · помилок PGN '+parsed.errors.length);show('dashboard')}
function nameFromInput(){const name=$('username').value.trim();if(!name)throw Error('Вкажіть нікнейм Lichess');return name}
$('import').onclick=async()=>{try{const f=$('pgn-file').files[0];if(!f)throw Error('Оберіть PGN файл');await importText(await f.text(),nameFromInput())}catch(e){notice(e.message,true)}};
$('sync').onclick=async()=>{const b=$('sync');b.disabled=true;try{const name=nameFromInput();notice('Завантаження завершених партій з Lichess…');const response=await fetch('https://lichess.org/api/games/user/'+encodeURIComponent(name)+'?max=200&clocks=true&evals=true&opening=true&finished=true',{headers:{Accept:'application/x-chess-pgn'}});if(!response.ok)throw Error('Lichess: HTTP '+response.status);await importText(await response.text(),name)}catch(e){notice('Синхронізація не вдалася. '+e.message+'. Використайте PGN.',true)}finally{b.disabled=false}};
$('backup').onclick=()=>{const blob=new Blob([JSON.stringify({version:1,username,games,analyses,attempts})],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='myChess-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
$('restore').onclick=async()=>{try{if(running)throw Error('Зупиніть аналіз перед відновленням');const file=$('restore-file').files[0];if(!file)throw Error('Оберіть JSON');const data=JSON.parse(await file.text());if(data.version!==1||!Array.isArray(data.games)||!Array.isArray(data.attempts)||!data.analyses||typeof data.analyses!=='object')throw Error('Невідомий формат');const validated=[];for(const g of data.games){const p=parsePGN(g.pgn,g.player||data.username||'');if(p.games.length!==1||p.games[0].id!==g.id)throw Error('Неправильна партія у копії');validated.push(p.games[0])}if(games.length&&validated.some(g=>g.player.toLowerCase()!==games[0].player.toLowerCase()))throw Error('Резервна копія іншого гравця');if(validated.some(g=>g.player.toLowerCase()!==validated[0].player.toLowerCase()))throw Error('Резервна копія містить різних гравців');await mergeGames(validated);const ids=new Set(games.map(g=>g.id));for(const [id,a] of Object.entries(data.analyses)){if(ids.has(id)&&Array.isArray(a.evals)&&Array.isArray(a.errors))analyses[id]=a}attempts=[...new Map([...attempts,...data.attempts].filter(x=>x&&typeof x.id==='string'&&typeof x.time==='number').map(x=>[x.id+':'+x.time,x])).values()];username=data.username||username;$('username').value=username;await Promise.all([set('analyses',analyses),set('attempts',attempts),set('username',username)]);exercise=null;notice('Резервну копію об’єднано з локальними даними');show('dashboard')}catch(e){notice(e.message,true)}};
function boardRender(el,fen,flip,{interactive=false,selection=null,legal=[],callback=null}={}){
 const ch=new Chess(fen),ranks=flip==='w'?[8,7,6,5,4,3,2,1]:[1,2,3,4,5,6,7,8],files=flip==='w'?'abcdefgh':'hgfedcba';
 el.replaceChildren();
 for(const rank of ranks)for(const file of files){
  const sq=file+rank,p=ch.get(sq),b=document.createElement(interactive?'button':'div');
  b.className='square '+((file.charCodeAt(0)-97+rank)%2===1?'dark':'light')+(selection===sq?' selected':'')+(legal.includes(sq)?' legal':'');
  b.dataset.square=sq;
  b.style.setProperty('--wood-x',String((file.charCodeAt(0)-97)*100/7)+'%');b.style.setProperty('--wood-y',String((8-rank)*100/7)+'%');
  if(interactive){b.type='button';b.setAttribute('aria-label',sq+(p?' '+(p.color==='w'?'білий ':'чорний ')+pieceName[p.type]:''));b.onclick=()=>callback(sq)}
  if(p){const img=document.createElement('img');img.className='piece';img.src=new URL('./pieces/'+p.color+p.type.toUpperCase()+'.png',import.meta.url).href;img.alt='';img.draggable=false;img.width=256;img.height=256;b.append(img)}
  if(file===files[0]){const label=document.createElement('span');label.className='coord rank';label.textContent=rank;b.append(label)}
  if(rank===ranks.at(-1)){const label=document.createElement('span');label.className='coord file';label.textContent=file;b.append(label)}
  el.append(b);
 }
}
function openGame(g){active=g;cursor=0;orientation=g.color;show('analysis')}
const emptyFen=new Chess().fen();
function renderAnalysis(){
 const g=active,a=g&&analyses[g.id],fen=g?(cursor===0?g.moves[0].before:g.moves[cursor-1].after):emptyFen;
 boardRender($('analysis-board'),fen,orientation);
 $('game-title').textContent=g?g.white+' — '+g.black+' · '+result(g.result)+' · '+g.date:'Оберіть партію в архіві.';
 $('ply-label').textContent=cursor+' / '+(g?.moves.length||0);$('run-analysis').disabled=!g||running||checking;$('stop-analysis').disabled=!running;
 ['first','prev'].forEach(id=>$(id).disabled=!g||cursor===0);['last','next'].forEach(id=>$(id).disabled=!g||cursor===g.moves.length);
 $('move-list').innerHTML=g?g.moves.map((m,i)=>'<button class="'+(cursor===i+1?'current ':'')+(a?.errors?.some(e=>e.ply===i&&e.loss>=100)?'error':'')+'" data-ply="'+(i+1)+'">'+(i%2===0?Math.floor(i/2+1)+'. ':'… ')+esc(m.san)+'</button>').join(''):'<p class="empty">Немає партії</p>';
 $('move-list').querySelectorAll('button').forEach(b=>b.onclick=()=>{cursor=+b.dataset.ply;renderAnalysis()});
 const ev=a?.evals?.[cursor],fenAt=i=>i===0?g.moves[0].before:g.moves[i-1].after;
 $('evaluation').textContent=ev?(ev.type==='mate'?'Мат '+(pov(ev,fen,'w')>0?'білих':'чорних'):(pov(ev,fen,'w')/100).toFixed(2)+' (за білих)'):'—';
 if(!a)chart($('eval-chart'),[],{baseline:0,axis:'Ходи'});
 // chart arrays are passed directly; capped centipawn values.
 if(a)chart($('eval-chart'),a.evals.map((e,i)=>Math.max(-1500,Math.min(1500,pov(e,fenAt(i),'w')))),{baseline:0,axis:'Півходи'});
 const error=a?.errors?.find(e=>e.ply===cursor-1);
 $('move-feedback').innerHTML=error?'<div class="feedback '+(error.loss>=100?'bad':'')+'"><strong>'+esc(error.category)+'</strong><br>'+esc(error.loss>=100000?'Втрата матової оцінки':'Втрата оцінки: '+Math.round(error.loss)+' cp')+'<br>Рекомендація UCI: '+esc(error.best||'—')+'<br><small>'+esc(error.pv?.slice(0,6).join(' ')||'')+'</small></div>':a?'<p class="muted">Позиція оцінена на глибині '+a.depth+'. Графік обмежено ±1500 cp.</p>':'<p class="muted">Запустіть аналіз, щоб отримати оцінки й помилки.</p>';
 $('train-here').hidden=!(error&&error.loss>=100&&error.best&&error.best!==g.moves[error.ply].uci);
 $('train-here').onclick=()=>{const e=findExercises(games,analyses).find(e=>e.gameId===g.id&&e.ply===cursor-1);if(e){loadExercise(e);show('training')}};
}
$('first').onclick=()=>{cursor=0;renderAnalysis()};$('prev').onclick=()=>{cursor=Math.max(0,cursor-1);renderAnalysis()};$('next').onclick=()=>{cursor=Math.min(active?.moves.length||0,cursor+1);renderAnalysis()};$('last').onclick=()=>{cursor=active?.moves.length||0;renderAnalysis()};$('flip').onclick=()=>{orientation=orientation==='w'?'b':'w';renderAnalysis()};
async function evaluatePosition(fen,depth){const ch=new Chess(fen);if(ch.isCheckmate())return {type:'mate',value:0,best:null,pv:[],depth};if(ch.isDraw())return {type:'cp',value:0,best:null,pv:[],depth};return engine.evaluate(fen,depth)}
async function runGames(queue){
 if(running||checking||!queue.length)return;running=true;cancelled=false;renderAnalysis();renderGames();let done=0;
 try{
  for(const g of queue){if(cancelled)break;active=g;cursor=0;orientation=g.color;show('analysis');const depth=+$('depth').value,evals=[],errors=[];const total=g.moves.length+1;
   $('analysis-progress').max=total;$('analysis-progress').value=0;
   for(let i=0;i<total;i++){if(cancelled)throw Error('Аналіз зупинено');$('analysis-status').textContent='Партія '+(done+1)+'/'+queue.length+' · позиція '+(i+1)+'/'+total;
     const fen=i===0?g.moves[0].before:g.moves[i-1].after;evals.push(await evaluatePosition(fen,depth));$('analysis-progress').value=i+1;
   }
   g.moves.forEach((m,i)=>{if(m.before.split(' ')[1]===g.color)errors.push({ply:i,...analyzeMove(evals[i],evals[i+1],m,g.color)})});
   analyses[g.id]={depth,evals,errors,at:Date.now(),engine:'Stockfish 17.1 Lite Single'};await set('analyses',analyses);done++;renderAnalysis();
  }
  notice('Завершено аналіз '+done+' партій. Тренажер оновлено.');$('analysis-status').textContent='Готово';
 }catch(e){notice(e.message, !cancelled);$('analysis-status').textContent=cancelled?'Зупинено. Завершені партії збережені.':'Помилка аналізу'}
 finally{running=false;engine.stop();renderGames();if(page==='analysis')renderAnalysis();if(page==='dashboard')dashboard();if(page==='training')renderTraining()}
}
$('run-analysis').onclick=()=>runGames(active?[active]:[]);$('batch').onclick=()=>runGames(sortedGames().filter(g=>!analyses[g.id]).slice(0,5));$('stop-analysis').onclick=()=>{cancelled=true;engine.stop()};
function chooseExercise(){
 const all=findExercises(games,analyses),lastBy=new Map();for(const a of attempts)lastBy.set(a.id,a);
 const order=[...all].sort((a,b)=>{const aa=lastBy.get(a.id),bb=lastBy.get(b.id);return Number(!!aa?.correct&&!aa.hint)-Number(!!bb?.correct&&!bb.hint)+(aa&&bb&&Boolean(aa.correct&&!aa.hint)===Boolean(bb.correct&&!bb.hint)?(aa.time-bb.time)/1e14:0)||b.loss-a.loss});
 const e=order.find(x=>x.id!==exercise?.id)||order[0];if(e)loadExercise(e);else{exercise=null;reviewMode=false;trainingLine=null;trainingBoard=new Chess();renderTraining()}
}
function loadExercise(e){
 exercise=e;trainingLine=new TrainingLine(e.fen,+$('exercise-length').value);
 trainingBoard=trainingLine.board;selected=null;answered=false;hintUsed=false;lastAttempt=null;
 reviewMode=false;trainingReference=null;reviewEvaluation=null;pendingReply=false;trainingMistakes=0;
 $('exercise-feedback').textContent='';$('engine-output').textContent='';$('training-state').textContent='';renderTraining()
}
function renderTraining(){
 const all=findExercises(games,analyses),busy=checking||running;
 $('exercise-total').textContent=all.length+' вправ із ваших партій';
 $('next-exercise').disabled=!all.length||busy;$('exercise-length').disabled=busy;
 if(!exercise){trainingLine=null;trainingBoard=new Chess()}
 else if(trainingLine)trainingBoard=trainingLine.board;
 if(!trainingBoard)trainingBoard=new Chess();
 const canMove=!!exercise&&!busy&&!trainingBoard.isGameOver()&&(reviewMode||(!answered&&!pendingReply&&trainingBoard.turn()===exercise.color));
 const legal=canMove&&selected?trainingBoard.moves({square:selected,verbose:true}).map(m=>m.to):[];
 boardRender($('training-board'),trainingBoard.fen(),exercise?.color||'w',{interactive:canMove,selection:selected,legal,callback:trainingClick});
 $('turn').textContent=exercise?(trainingBoard.isGameOver()?(trainingBoard.isCheckmate()?'Мат':'Позиція завершена: нічия'):(color(trainingBoard.turn())+' ходять')):'';
 $('exercise-title').textContent=!exercise?'Немає вправ':reviewMode?'Вільний розбір':answered?'Вправу завершено':'Знайдіть найкращий хід';
 $('exercise-info').textContent=exercise?'Партія проти '+exercise.opponent+' · хід '+(Math.floor(exercise.ply/2)+1)+'. '+(reviewMode?'Вивчайте варіанти на дошці.':'Ваші ходи перевіряє Stockfish; суперник відповідає автоматично.'):'Спочатку запустіть аналіз хоча б однієї партії.';
 const goal=trainingLine?.goal||+$('exercise-length').value,done=Math.min(goal,trainingLine?.userMoves||0);
 $('training-progress').max=goal;$('training-progress').value=done;$('training-count').textContent=done+' / '+goal+' ваших ходів';
 $('hint').disabled=!exercise||busy||answered||reviewMode||pendingReply;
 $('reveal').disabled=!exercise||busy||answered||reviewMode;
 $('retry').disabled=!exercise||busy;
 $('review').disabled=!exercise||busy||reviewMode;
 $('review').textContent=reviewMode?'Режим розбору активний':'Розібрати з рушієм';
 $('review-panel').hidden=!reviewMode;$('review-controls').hidden=!reviewMode;
 if(reviewMode){
  const cursor=trainingLine.cursor,n=trainingLine.moves.length;
  $('training-ply').textContent=cursor+' / '+n;
  $('training-start').disabled=$('training-prev').disabled=busy||cursor===0;
  $('training-next').disabled=$('training-end').disabled=busy||cursor===n;
  ['review-eval','review-play','review-line'].forEach(id=>$(id).disabled=busy||trainingBoard.isGameOver());
 }
 const moves=trainingLine?.moves||[];
 $('training-line').innerHTML=moves.length?moves.map((m,i)=>'<button data-line="'+(i+1)+'" class="'+(trainingLine.cursor===i+1?'current':'')+'" '+(!reviewMode||busy?'disabled':'')+'>'+esc((m.color==='w'?'♙ ':'♟ ')+m.san)+'</button>').join(''):'<p class="muted">Зіграні ходи з’являться тут.</p>';
 if(reviewMode)$('training-line').querySelectorAll('button').forEach(b=>b.onclick=()=>seekTraining(+b.dataset.line));
 $('attempts').innerHTML=attempts.slice(-8).reverse().map(a=>'<div class="bar-row"><span class="badge '+(a.correct?'win':'loss')+'">'+(a.correct?'Правильно':'Не знайдено')+'</span> '+esc(a.move||'Рішення відкрито')+(a.goal?(' · '+a.completed+'/'+a.goal+' ходів'):'')+(a.hint?' · з підказкою':'')+'</div>').join('')||'<p class="muted">Ще немає спроб</p>';
}
function trainingFeedback(message,bad=false){$('exercise-feedback').innerHTML='<div class="feedback '+(bad?'bad':'')+'">'+esc(message)+'</div>'}
function trainingDepth(){return analyses[exercise.gameId]?.depth||11}
function clearReviewEvaluation(){reviewEvaluation=null;$('engine-output').textContent=''}
function seekTraining(index){if(!reviewMode||checking||running)return;trainingLine.seek(index);trainingBoard=trainingLine.board;selected=null;clearReviewEvaluation();renderTraining()}
async function record(correct,move){
 attempts.push({id:exercise.id,time:Date.now(),correct,move,hint:hintUsed,goal:trainingLine.goal,completed:Math.min(trainingLine.goal,trainingLine.userMoves),mistakes:trainingMistakes});await set('attempts',attempts)
}
async function referenceForCurrent(){
 const fen=trainingLine.board.fen();
 if(trainingReference?.fen===fen)return trainingReference.value;
 const cached=trainingLine.cursor===0?analyses[exercise.gameId]?.evals?.[exercise.ply]:null;
 const value=cached?.best?cached:await evaluatePosition(fen,trainingDepth());
 trainingReference={fen,value};return value;
}
async function completeTraining(){
 answered=true;pendingReply=false;
 await record(true,trainingLine.moves.filter(m=>m.color===exercise.color).map(m=>m.san).join(' '));
 trainingFeedback('Вправу виконано! '+trainingLine.userMoves+' правильних ходів'+(trainingLine.board.isGameOver()?' · позиція завершена.':'.')+' Можна продовжити у вільному розборі.');
}
async function opponentReply(){
 if(trainingLine.board.isGameOver()||trainingLine.finished){await completeTraining();return}
 pendingReply=true;$('training-state').textContent='Stockfish шукає відповідь суперника…';renderTraining();
 const reply=await evaluatePosition(trainingLine.board.fen(),trainingDepth());
 if(!reply.best)throw Error('Рушій не повернув хід суперника');
 const move=trainingLine.play(reply.best,'engine');trainingBoard=trainingLine.board;trainingReference=null;pendingReply=false;
 if(trainingLine.board.isGameOver()){await completeTraining();return}
 trainingFeedback('Правильно! Stockfish відповідає '+move.san+'. Знайдіть наступний хід.');
}
async function trainingClick(sq){
 if(!exercise||checking||running||(!reviewMode&&(answered||pendingReply||trainingBoard.turn()!==exercise.color)))return;
 const p=trainingBoard.get(sq);
 if(!selected||p?.color===trainingBoard.turn()){selected=p?.color===trainingBoard.turn()?sq:null;renderTraining();return}
 const moves=trainingBoard.moves({square:selected,verbose:true}).filter(m=>m.to===sq);
 if(!moves.length){selected=null;renderTraining();return}
 let m=moves[0];
 if(moves.length>1){const promotion=window.prompt('Перетворення пішака: q, r, b, n','q');if(promotion===null)return;m=moves.find(m=>m.promotion===promotion)||moves.find(m=>m.promotion==='q')||m}
 const uci=uciOf(m);selected=null;
 if(reviewMode){trainingLine.play(uci,'review');trainingBoard=trainingLine.board;clearReviewEvaluation();renderTraining();return}
 checking=true;$('training-state').textContent='Stockfish перевіряє ваш хід…';renderTraining();
 try{
  const fen=trainingLine.board.fen(),ref=await referenceForCurrent(),candidate=new Chess(fen);uciMove(candidate,uci);
  let correct=uci===ref.best;
  if(!correct){const evaluated=await evaluatePosition(candidate.fen(),trainingDepth());correct=acceptableMove(ref,fen,evaluated,candidate.fen(),exercise.color)}
  if(!correct){trainingMistakes++;trainingFeedback('Хід '+m.san+' поступається рекомендованому. Спробуйте ще раз.',true);await record(false,m.san);lastAttempt=false;return}
  trainingLine.play(uci,'user');trainingBoard=trainingLine.board;trainingReference=null;
  if(trainingLine.finished){await completeTraining();lastAttempt=true}
  else await opponentReply();
 }catch(err){trainingFeedback('Не вдалося продовжити: '+err.message+(pendingReply?' · Розберіть позицію або повторіть вправу.':''),true)}
 finally{checking=false;engine.stop();$('training-state').textContent='';renderTraining();if(page==='analysis')renderAnalysis()}
}
function beginReview(){
 if(!exercise||checking||running)return;
 reviewMode=true;selected=null;pendingReply=false;answered=true;clearReviewEvaluation();renderTraining()
}
$('next-exercise').onclick=chooseExercise;
$('retry').onclick=()=>{if(exercise)loadExercise(exercise)};
$('exercise-length').onchange=()=>{if(exercise)loadExercise(exercise);else renderTraining()};
$('review').onclick=beginReview;
$('hint').onclick=async()=>{
 if(!exercise||checking||running||answered||reviewMode)return;
 checking=true;hintUsed=true;$('training-state').textContent='Stockfish шукає підказку…';renderTraining();
 try{const ref=await referenceForCurrent();if(!ref.best)throw Error('Немає легальних ходів');const c=new Chess(trainingLine.board.fen()),m=uciMove(c,ref.best);trainingFeedback('Підказка: зверніть увагу на фігуру на полі '+m.from+'.')}
 catch(e){trainingFeedback(e.message,true)}finally{checking=false;engine.stop();$('training-state').textContent='';renderTraining();if(page==='analysis')renderAnalysis()}
};
$('reveal').onclick=async()=>{
 if(!exercise||checking||running||answered||reviewMode)return;
 hintUsed=true;checking=true;$('training-state').textContent='Stockfish будує продовження…';renderTraining();
 try{
  const ref=await referenceForCurrent(),fen=trainingLine.board.fen(),remaining=Math.max(1,trainingLine.goal-trainingLine.userMoves);
  const pv=continuation(fen,ref.pv?.length?ref.pv:[ref.best],remaining*2-1);
  if(!pv.length)throw Error('Немає доступного продовження');
  const start=trainingLine.cursor;for(const m of pv)trainingLine.play(m.uci,'solution');
  trainingLine.seek(start);trainingBoard=trainingLine.board;answered=true;reviewMode=true;
  await record(false,pv.map(m=>m.san).join(' '));
  trainingFeedback('Рекомендований варіант: '+pv.map(m=>m.san).join(' ')+' · Переглядайте ходи стрілками під дошкою.');
 }catch(e){trainingFeedback(e.message,true)}finally{checking=false;engine.stop();$('training-state').textContent='';renderTraining();if(page==='analysis')renderAnalysis()}
};
$('training-start').onclick=()=>seekTraining(0);$('training-prev').onclick=()=>seekTraining(trainingLine.cursor-1);
$('training-next').onclick=()=>seekTraining(trainingLine.cursor+1);$('training-end').onclick=()=>seekTraining(trainingLine.moves.length);
function showReviewEval(fen,ev){
 const cp=pov(ev,fen,'w'),label=ev.type==='mate'?(cp>0?'Мат за білих':'Мат за чорних')+' ('+Math.abs(ev.value)+')':(cp>=0?'+':'')+(cp/100).toFixed(2)+' за білих';
 const pv=continuation(fen,ev.pv?.length?ev.pv:[ev.best],8);
 $('engine-output').innerHTML='<strong>'+esc(label)+'</strong>Глибина '+ev.depth+' · '+(pv.length?'Рекомендація: '+esc(pv.map(m=>m.san).join(' ')):'Немає ходів');
}
async function reviewAction(kind){
 if(!reviewMode||checking||running||trainingLine.board.isGameOver())return;
 checking=true;selected=null;$('training-state').textContent='Stockfish аналізує позицію…';renderTraining();
 try{
  const fen=trainingLine.board.fen(),ev=reviewEvaluation?.fen===fen?reviewEvaluation.value:await evaluatePosition(fen,trainingDepth());
  reviewEvaluation={fen,value:ev};
  if(kind==='eval')showReviewEval(fen,ev);
  else if(kind==='play'){
   if(!ev.best)throw Error('Немає легальних ходів');
   const m=trainingLine.play(ev.best,'engine');trainingBoard=trainingLine.board;clearReviewEvaluation();
   trainingFeedback('Stockfish зіграв '+m.san+'. Можна продовжити розбір.');
  }else{
   const line=continuation(fen,ev.pv?.length?ev.pv:[ev.best],8),cursor=trainingLine.cursor;
   if(!line.length)throw Error('Немає продовження');
   for(const m of line)trainingLine.play(m.uci,'engine');trainingLine.seek(cursor);trainingBoard=trainingLine.board;showReviewEval(fen,ev);
   trainingFeedback('Варіант Stockfish додано до списку. Переглядайте його стрілками.');
  }
 }catch(e){trainingFeedback(e.message,true)}finally{checking=false;engine.stop();$('training-state').textContent='';renderTraining();if(page==='analysis')renderAnalysis()}
}
$('review-eval').onclick=()=>reviewAction('eval');$('review-play').onclick=()=>reviewAction('play');$('review-line').onclick=()=>reviewAction('line');
window.addEventListener('resize',()=>{if(page==='dashboard')dashboard();else if(page==='analysis')renderAnalysis()});
(async()=>{try{[games,analyses,attempts,username]=await Promise.all([get('games',[]),get('analyses',{}),get('attempts',[]),get('username','')]);$('username').value=username;dashboard();renderGames();renderAnalysis();if(page==='training')chooseExercise();else renderTraining()}catch(e){notice('Помилка локального сховища: '+e.message,true)}})();
