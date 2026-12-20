// Original 65C816 program: initialize CGRAM and poll joypad B at VBlank.
// No console firmware, game graphics, or commercial ROM bytes.
export function setSnesChecksum(b){
  b.fill(0,0x7fdc,0x7fe0);
  let sum=0x1fe;for(const byte of b)sum=(sum+byte)&0xffff;
  const inv=sum^0xffff; b.set([inv&255,inv>>8,sum&255,sum>>8],0x7fdc);return b;
}
export function snesFixture({audio=false}={}){
  const b=new Uint8Array(32768),program=[],labels={},fixups=[];
  const emit=(...bytes)=>program.push(...bytes);
  const label=name=>{labels[name]=program.length;};
  const branch=(op,name)=>{emit(op,0);fixups.push([program.length-1,name]);};
  const lda=value=>emit(0xa9,value);
  const sta=address=>emit(0x8d,address&255,address>>8);
  const load=address=>emit(0xad,address&255,address>>8);
  const write=(address,value)=>{lda(value);sta(address);};
  emit(0x78,0x18,0xfb,0xe2,0x30); // SEI; CLC; XCE; SEP #$30
  if(audio)load(0x2140);
  write(0x2100,0x80);
  write(0x2121,0);write(0x2122,0x1f);write(0x2122,0);
  write(0x2100,0x0f);
  label('wait');load(0x4212);emit(0x29,0x80);branch(0xf0,'wait');
  write(0x4016,1);write(0x4016,0);
  load(0x4016);emit(0x29,1);branch(0xd0,'pressed');
  write(0x2121,0);write(0x2122,0x1f);write(0x2122,0);
  branch(0x80,'done');
  label('pressed');write(0x2121,0);write(0x2122,0xe0);write(0x2122,0x03);
  label('done');load(0x4212);emit(0x29,0x80);branch(0xd0,'done');branch(0x80,'wait');
  for(const [i,name] of fixups){const offset=labels[name]-i-1;if(offset< -128||offset>127)throw Error('Branch offset');program[i]=offset&255;}
  b.set(program);b.set(new TextEncoder().encode('WARLIKE COLOR LAB    '),0x7fc0);
  b.set([0x20,0,5,0,1],0x7fd5);b.set([0,0x80],0x7ffc);
  return setSnesChecksum(b);
}

// Original SPC700 code and a synthetic looping BRR waveform. It is not
// copied from any audio driver or firmware.
export function snesToneProgram(){
  const data=new Uint8Array(0x209),code=[];
  const write=(address,value)=>code.push(0x8f,value,address); // MOV dp,#imm
  const dsp=(reg,value)=>{write(0xf2,reg);write(0xf3,value);};
  write(0xf1,0); // RAM visible
  for(const [reg,value] of [[0x6c,0x20],[0x0c,0x70],[0x1c,0x50],[0x00,0x70],[0x01,0x50],[0x02,0],[0x03,0x10],[0x04,0],[0x05,0],[0x07,0x70],[0x5d,3],[0x5c,0],[0x4c,1]])dsp(reg,value);
  write(0xf4,0x57);code.push(0x2f,0xfe); // signal execution; loop
  data.set(code);data.set([0,4,0,4],0x100); // sample/loop directory at $0300
  data[0x200]=0xc3; // BRR range 12, filter 0, end+loop
  for(let i=0;i<8;i++){const a=i<4?5:11;data[0x201+i]=(a<<4)|a;}
  return data;
}
export function snesToneFixture(){
  const data=snesToneProgram(),b=snesFixture(),program=[],labels={},fixups=[];
  const emit=(...bytes)=>program.push(...bytes);
  const label=name=>{labels[name]=program.length;};
  const branch=(op,name)=>{emit(op,0);fixups.push([program.length-1,name]);};
  const write=(addr,value)=>emit(0xa9,value,0x8d,addr&255,addr>>8);
  const compare=(addr,value,name)=>{label(name);emit(0xad,addr&255,addr>>8,0xc9,value);branch(0xd0,name);};
  emit(0x78,0x18,0xfb,0xe2,0x20,0xc2,0x10); // 8-bit A, 16-bit X/Y
  compare(0x2140,0xaa,'ready0');compare(0x2141,0xbb,'ready1');
  write(0x2142,0);write(0x2143,2);write(0x2141,1);write(0x2140,0xcc);
  compare(0x2140,0xcc,'ack');
  emit(0xa2,0,0); // LDX #0
  label('upload');
  emit(0xbf,0,0x90,0,0x8d,0x41,0x21,0x8a,0x8d,0x40,0x21); // LDA $009000,X; STA $2141; TXA; STA $2140
  label('echo');emit(0xcd,0x40,0x21);branch(0xd0,'echo');
  emit(0xe8,0xe0,data.length&255,data.length>>8);branch(0xd0,'upload');
  write(0x2142,0);write(0x2143,2);write(0x2141,0);write(0x2140,(data.length+1)&255);
  compare(0x2140,0x57,'executed');
  write(0x2100,0x80);write(0x2121,0);write(0x2122,0xe0);write(0x2122,3);write(0x2100,0x0f);
  emit(0x80,0xfe);
  for(const [i,name] of fixups){const offset=labels[name]-i-1;if(offset< -128||offset>127)throw Error('Branch offset');program[i]=offset&255;}
  b.fill(0,0,0x7fc0);b.set(program);b.set(data,0x1000);return setSnesChecksum(b);
}
export function snesMappedFixture({hirom=false,fast=false,ramExp=0,battery=false}={}){
  const original=snesFixture();
  if(!hirom){
    original[0x7fd5]=fast?0x30:0x20;original[0x7fd6]=ramExp?(battery?2:1):0;original[0x7fd8]=ramExp;return setSnesChecksum(original);
  }
  const b=new Uint8Array(131072);b.set(original,0x8000);
  b[0xffd5]=fast?0x31:0x21;b[0xffd6]=ramExp?(battery?2:1):0;b[0xffd7]=7;b[0xffd8]=ramExp;
  b[0x10000]=0x71;
  b.fill(0,0xffdc,0xffe0);let sum=0x1fe;for(const byte of b)sum=(sum+byte)&65535;
  const inv=sum^65535;b.set([inv&255,inv>>8,sum&255,sum>>8],0xffdc);
  return b;
}
