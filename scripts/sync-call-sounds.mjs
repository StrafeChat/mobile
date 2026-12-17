import {readFileSync, writeFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../web/src/lib/voice/sounds.ts',import.meta.url),'utf8');
const literal=source.slice(source.indexOf('const SOUNDS:')).match(/= ([\s\S]*?);\n/)[1];
const sounds=vm.runInNewContext(`(${literal})`);
for(const [name,notes] of Object.entries(sounds)){
 const rate=24000,length=Math.ceil((Math.max(...notes.map(n=>n.at+n.dur))+.03)*rate),data=Buffer.alloc(length*2);
 for(let i=0;i<length;i++){const t=i/rate;let sample=0;for(const n of notes){const x=t-n.at;if(x>=0&&x<n.dur){const envelope=x<.012?Math.pow(.0001,1-x/.012):Math.exp(Math.log(.0001)*(x-.012)/(n.dur-.012));sample+=Math.sin(x*n.freq*2*Math.PI)*Math.min(1,envelope)*(n.gain??1)*.22;}}data.writeInt16LE(Math.round(Math.max(-1,Math.min(1,sample))*32767),i*2);}
 const header=Buffer.alloc(44);header.write('RIFF');header.writeUInt32LE(36+data.length,4);header.write('WAVEfmt ',8);header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(1,22);header.writeUInt32LE(rate,24);header.writeUInt32LE(rate*2,28);header.writeUInt16LE(2,32);header.writeUInt16LE(16,34);header.write('data',36);header.writeUInt32LE(data.length,40);
 writeFileSync(new URL(`../src/platform/voice/assets/${name}.wav`,import.meta.url),Buffer.concat([header,data]));
}
