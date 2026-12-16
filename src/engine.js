import enginePath from './vendor/engine-path.js';
export class Engine {
 constructor(){this.worker=null;this.pending=null;this.ready=null}
 start(){
  if(this.ready)return this.ready;
  this.worker=new Worker(new URL(enginePath,import.meta.url));
  const worker=this.worker;
  this.ready=new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{this.stop();reject(Error('Stockfish не завантажився за 30 с'))},30000);
   this.worker.onmessage=e=>{
    for(const line of String(e.data).split('\n')){
     if(line==='uciok'){worker.postMessage('setoption name Hash value 32');worker.postMessage('isready')}
     if(line==='readyok'){clearTimeout(timer);resolve()}
     this.consume(line);
    }
   };
   this.worker.onerror=e=>{clearTimeout(timer);const err=Error(e.message||'Рушій не запустився');this.pending?.reject(err);this.pending=null;this.stop();reject(err)};
   worker.postMessage('uci');
  });
  return this.ready;
 }
 consume(line){
  const p=this.pending;if(!p)return;
  if(line.startsWith('info ')&&!line.includes(' upperbound ')&&!line.includes(' lowerbound ')){
   const m=line.match(/\bscore (cp|mate) (-?\d+)/),pv=line.match(/\bpv (.+)$/);
   if(m){p.info={type:m[1],value:+m[2],pv:pv?.[1]?.split(' ')||[],depth:Number(line.match(/\bdepth (\d+)/)?.[1]||0)}}
  }
  if(line.startsWith('bestmove ')){
   this.pending=null;clearTimeout(p.timer);
   const best=line.split(' ')[1];
   if(!p.info)p.reject(Error('Stockfish не повернув оцінку'));
   else p.resolve({...p.info,best:best==='(none)'?null:best});
  }
 }
 async evaluate(fen,depth=11){
  await this.start();if(this.pending)throw Error('Рушій зайнятий');
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{this.stop();reject(Error('Перевищено час аналізу позиції'))},45000);
    this.pending={resolve,reject,timer,info:null};
    this.worker.postMessage('position fen '+fen);
    this.worker.postMessage('go depth '+depth);
  });
 }
 stop(){if(this.pending){clearTimeout(this.pending.timer);this.pending.reject(Error('Аналіз зупинено'));this.pending=null}this.worker?.terminate();this.worker=null;this.ready=null}
}
