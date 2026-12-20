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
