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

// Small original 68000 assembler for the RETRO.04b labs (word branches, so offsets never overflow).
function lab({name,region='U',sram=null,size=32768,io='J6'}){
  const b=new Uint8Array(size),v=new DataView(b.buffer),code=[],labels={},fixups=[];
  const word=n=>code.push(n>>8&255,n&255),long=n=>{word(n>>>16);word(n);};
  const asm={
    word,long,
    moveW:(address,value)=>{word(0x33fc);word(value);long(address);},
    moveL:(address,value)=>{word(0x23fc);long(value);long(address);},
    moveB:(address,value)=>{word(0x13fc);word(value);long(address);},
    readB:address=>{word(0x1039);long(address);},           // MOVE.B (abs).L,D0
    andiB:mask=>{word(0x0200);word(mask);},                   // ANDI.B #mask,D0
    cmpiB:value=>{word(0x0c00);word(value);},                 // CMPI.B #value,D0
    addqB1:address=>{word(0x5239);long(address);},           // ADDQ.B #1,(abs).L
    delay:count=>{word(0x323c);word(count);word(0x51c9);word(0xfffe);}, // MOVE.W #n,D1 ; DBRA D1,*
    mark:label=>{labels[label]=code.length;},
    branch:(op,label)=>{word(op<<8);fixups.push([code.length,label]);word(0);}, // Bcc.W
    color:value=>{asm.moveL(0xc00004,0xc0000000);asm.moveW(0xc00000,value);},
  };
  word(0x46fc);word(0x2700);
  for(const reg of [0x8004,0x8144,0x8700,0x8c81,0x8f02])asm.moveW(0xc00004,reg);
  asm.moveB(0xa10009,0x40);asm.moveB(0xa10003,0x40);
  return {asm,finish(){
    for(const [at,label] of fixups){const d=labels[label]-at;code[at]=d>>8&255;code[at+1]=d&255;}
    v.setUint32(0,0x00ffff00);v.setUint32(4,0x200);
    b.fill(0x20,0x100,0x200);
    const write=(offset,s)=>b.set(new TextEncoder().encode(s),offset);
    write(0x100,'SEGA MEGA DRIVE ');write(0x120,name);write(0x150,name);
    write(0x190,io);v.setUint32(0x1a0,0);v.setUint32(0x1a4,b.length-1);v.setUint32(0x1a8,0xff0000);v.setUint32(0x1ac,0xffffff);
    if(sram){write(0x1b0,'RA');b[0x1b2]=sram.type??0xf8;b[0x1b3]=0x20;v.setUint32(0x1b4,sram.start);v.setUint32(0x1b8,sram.end);}
    write(0x1f0,region);b.set(code,0x200);return setMdChecksum(b);
  }};
}
// Battery RAM lab: shows blue when SRAM byte 1 already holds 0x5A (a restored save), red on a blank
// cartridge; then stores 0x5A and counts boots in SRAM byte 3. Odd-byte SRAM, 8 KiB, as many games use.
export function mdSramFixture({region='U'}={}){
  const {asm,finish}=lab({name:'WARLIKE SRAM LAB',region,sram:{start:0x200001,end:0x203fff}});
  asm.readB(0x200001);asm.cmpiB(0x5a);asm.branch(0x67,'restored');
  asm.color(0x000e);asm.branch(0x60,'store');
  asm.mark('restored');asm.color(0x0e00);
  asm.mark('store');asm.moveB(0x200001,0x5a);asm.addqB1(0x200003);
  asm.mark('idle');asm.branch(0x60,'idle');
  return finish();
}
// 6-button protocol lab: after three TH pulses a 6-button pad answers with a zero low nibble (green),
// a 3-button pad does not (red); on the next TH-high read the X button turns the screen blue.
export function mdPadFixture(){
  const {asm,finish}=lab({name:'WARLIKE PAD LAB'});
  asm.mark('loop');asm.delay(3000);
  for(const value of [0x00,0x40,0x00,0x40,0x00])asm.moveB(0xa10003,value);
  asm.readB(0xa10003);asm.andiB(0x0f);asm.branch(0x66,'three');
  asm.moveB(0xa10003,0x40);asm.readB(0xa10003);asm.andiB(0x04);asm.branch(0x67,'xpressed');
  asm.color(0x00e0);asm.branch(0x60,'loop');
  asm.mark('xpressed');asm.color(0x0e00);asm.branch(0x60,'loop');
  asm.mark('three');asm.moveB(0xa10003,0x40);asm.color(0x000e);asm.branch(0x60,'loop');
  return finish();
}
// Interleaved .smd copy of a raw cartridge (copier header + odd/even 16 KiB blocks).
export function toSmd(raw){
  const out=new Uint8Array(0x200+raw.length);out[8]=0xaa;out[9]=0xbb;
  for(let b=0;b<raw.length/0x4000;b++)for(let i=0;i<0x2000;i++){
    out[0x200+b*0x4000+i]=raw[b*0x4000+i*2+1];out[0x200+b*0x4000+0x2000+i]=raw[b*0x4000+i*2];
  }
  return out;
}
