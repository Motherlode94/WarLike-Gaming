// Original 68000 lab: VDP backdrop, controller B, simple PSG tone.
// No game assets, BIOS, copyrighted game ROM, or audio recordings.
export function setMdChecksum(bytes){
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let sum=0;
  for(let i=0x200;i<bytes.length;i+=2)sum=(sum+v.getUint16(i))&65535;
  v.setUint16(0x18e,sum);return bytes;
}
export function mdFixture({region='U',h32=false,tone=true}={}){
  const b=new Uint8Array(32768),v=new DataView(b.buffer),code=[],labels={},fixups=[];
  const word=n=>code.push(n>>8&255,n&255),long=n=>{word(n>>>16);word(n);};
  const moveW=(address,value)=>{word(0x33fc);word(value);long(address);};
  const moveL=(address,value)=>{word(0x23fc);long(value);long(address);};
  const moveB=(address,value)=>{word(0x13fc);word(value);long(address);};
  const mark=name=>{labels[name]=code.length;};
  const branch=(op,name)=>{word(op<<8);fixups.push([code.length-1,name]);};
  const color=value=>{moveL(0xc00004,0xc0000000);moveW(0xc00000,value);};
  word(0x46fc);word(0x2700); // disable interrupts
  for(const reg of [0x8004,0x8144,0x8700,h32?0x8c00:0x8c81,0x8f02])moveW(0xc00004,reg);
  color(0x000e);
  moveB(0xa10009,0x40);moveB(0xa10003,0x40); // TH output/high
  if(tone){for(const val of [0x80,0x10,0x92,0xbf,0xdf,0xff])moveB(0xc00011,val);}
  mark('loop');
  word(0x1039);long(0xa10003); // MOVE.B port,D0
  word(0x0200);word(0x10); // ANDI.B #B mask,D0
  branch(0x67,'pressed');color(0x000e);branch(0x60,'loop');
  mark('pressed');color(0x00e0);branch(0x60,'loop');
  for(const [i,name] of fixups){const offset=labels[name]-i-1;if(!offset||offset< -128||offset>127)throw Error('Branch offset');code[i]=offset&255;}
  v.setUint32(0,0x00ffff00);v.setUint32(4,0x200);
  b.fill(0x20,0x100,0x200);
  const write=(offset,s)=>b.set(new TextEncoder().encode(s),offset);
  write(0x100,'SEGA GENESIS    ');write(0x120,'WARLIKE COLOR AND SOUND LAB');write(0x150,'WARLIKE COLOR AND SOUND LAB');
  write(0x190,'J6');v.setUint32(0x1a0,0);v.setUint32(0x1a4,b.length-1);v.setUint32(0x1a8,0xff0000);v.setUint32(0x1ac,0xffffff);
  write(0x1f0,region);b.set(code,0x200);return setMdChecksum(b);
}
