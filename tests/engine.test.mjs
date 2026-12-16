import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readdir} from 'node:fs/promises';
test('Stockfish 17.1 WASM UCI engine returns bestmove', {timeout:20000}, async()=>{
 const dir='node_modules/stockfish/src';
 const js=(await readdir(dir)).find(f=>/^stockfish-17\.1-lite-single-.*\.js$/.test(f));
 assert.ok(js);
 await new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,[dir+'/'+js],{stdio:['pipe','pipe','pipe']});
  let buffer='',stage=0;
  const timer=setTimeout(()=>{child.kill();reject(Error('UCI timeout'))},15000);
  child.stdout.on('data',data=>{
   buffer+=data;
   if(stage===0&&buffer.includes('uciok')){stage=1;child.stdin.write('isready\n')}
   if(stage===1&&buffer.includes('readyok')){stage=2;child.stdin.write('position startpos\ngo depth 7\n')}
   if(stage===2&&/bestmove [a-h][1-8][a-h][1-8]/.test(buffer)){stage=3;clearTimeout(timer);child.stdin.write('quit\n');resolve()}
  });
  child.on('error',err=>{clearTimeout(timer);reject(err)});
  child.on('exit',code=>{if(stage!==3){clearTimeout(timer);reject(Error('Unexpected engine exit '+code+' '+buffer))}});
  child.stdin.write('uci\n');
 });
});
