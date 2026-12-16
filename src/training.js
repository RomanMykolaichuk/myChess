import {Chess,uciMove,pov} from './core.js';
export function uciOf(move){return move.from+move.to+(move.promotion||'')}
export function continuation(fen,pv=[],limit=8){
 const board=new Chess(fen),line=[];
 for(const uci of pv.slice(0,limit)){
  if(board.isGameOver())break;
  try { const move=uciMove(board,uci);line.push({uci,san:move.san,color:move.color}); } catch {break}
 }
 return line;
}
// Mate evaluations use outcome first: a shorter forced mate is not the only valid solution.
export function acceptableMove(reference, beforeFen, candidate, afterFen, color, tolerance=50){
 const ref=pov(reference,beforeFen,color),cur=pov(candidate,afterFen,color);
 if(ref>=90000)return cur>=90000;
 if(ref<=-90000)return cur>=ref-100; // avoid substantially shortening an unavoidable mate
 return ref-cur<=tolerance;
}
export class TrainingLine{
 constructor(fen,goal=3){this.fen=fen;this.goal=goal;this.color=new Chess(fen).turn();this.moves=[];this.cursor=0;this.board=new Chess(fen)}
 get userMoves(){return this.moves.slice(0,this.cursor).filter(m=>m.color===this.color).length}
 get finished(){return this.board.isGameOver()||this.userMoves>=this.goal}
 play(uci,source='user'){
  const move=uciMove(this.board,uci);
  this.moves=this.moves.slice(0,this.cursor);
  this.moves.push({uci,san:move.san,color:move.color,source});
  this.cursor++;return move;
 }
 seek(cursor){
  this.cursor=Math.max(0,Math.min(this.moves.length,cursor));this.board=new Chess(this.fen);
  for(const m of this.moves.slice(0,this.cursor))uciMove(this.board,m.uci);
 }
}
