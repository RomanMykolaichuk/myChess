import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,cp} from 'node:fs/promises';
await mkdir('src/vendor',{recursive:true});
await cp('node_modules/chess.js/dist/esm/chess.js','src/vendor/chess.js');
const {Chess}=await import('../src/core.js');
const {TrainingLine,continuation,acceptableMove}=await import('../src/training.js');
test('Вправа на 3 власні ходи: суперник не збільшує прогрес',()=>{
 const line=new TrainingLine(new Chess().fen(),3);
 ['e2e4','e7e5','g1f3','b8c6','f1b5'].forEach((m,i)=>line.play(m,i%2?'engine':'user'));
 assert.equal(line.userMoves,3);assert.equal(line.finished,true);
 line.seek(2);assert.equal(line.userMoves,1);assert.equal(line.board.turn(),'w');
 line.play('f1c4','review');assert.equal(line.moves.length,3);assert.equal(line.cursor,3);
});
test('Розбір: PV повертається у SAN, нелегальна частина відкидається',()=>{
 const line=continuation(new Chess().fen(),['e2e4','e7e5','g1f3','a1a8']);
 assert.deepEqual(line.map(x=>x.san),['e4','e5','Nf3']);
});
test('Оцінка з погляду гравця та збереження мату',()=>{
 const before=new Chess().fen(),after=new Chess();after.move('e4');
 assert.equal(acceptableMove({type:'cp',value:40},before,{type:'cp',value:-10},after.fen(),'w'),true);
 assert.equal(acceptableMove({type:'cp',value:40},before,{type:'cp',value:80},after.fen(),'w'),false);
 assert.equal(acceptableMove({type:'mate',value:2},before,{type:'mate',value:-4},after.fen(),'w'),true);
 assert.equal(acceptableMove({type:'mate',value:2},before,{type:'cp',value:-500},after.fen(),'w'),false);
});
