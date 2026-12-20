// MBC3 RTC, independent of the legacy core's wall-clock implementation.
// Protocol reference: https://gbdev.io/pandocs/MBC3.html
// No browser storage or network. Persist only the live clock, not the latch.
const DAY=86400,PERIOD=512*DAY;
export function validateRtcState(state){
  if(!state||!Number.isInteger(state.seconds)||state.seconds<0||state.seconds>=PERIOD||
     !Number.isFinite(state.fraction)||state.fraction<0||state.fraction>=1000||
     typeof state.halted!=='boolean'||typeof state.carry!=='boolean')throw Error('Horloge RTC de sauvegarde invalide.');
  return {seconds:state.seconds,fraction:state.fraction,halted:state.halted,carry:state.carry};
}
export function createGbRtc({now=()=>performance.now()}={}){
  let seconds=0,last=now(),fraction=0,halted=false,carry=false,latchValue=255,latched=null;
  function sync(){
    const next=now();
    if(!Number.isFinite(next)||next<last)return;
    const elapsed=next-last;last=next;
    if(halted)return;
    fraction+=elapsed;
    const whole=Math.floor(fraction/1000);fraction-=whole*1000;
    seconds+=whole;
    if(seconds>=PERIOD){carry=true;seconds%=PERIOD;}
  }
  function registers(){
    const days=Math.floor(seconds/DAY);
    return [seconds%60,Math.floor(seconds/60)%60,Math.floor(seconds/3600)%24,days&255,(days>>8)|(halted?0x40:0)|(carry?0x80:0)];
  }
  function latch(value){
    value&=255;sync();
    if(latchValue===0&&value===1)latched=registers();
    latchValue=value;
  }
  function read(register){
    if(register<8||register>12)return 0xff;
    sync();return (latched||registers())[register-8];
  }
  function write(register,value){
    sync();value&=255;
    const r=registers();
    switch(register){
      case 8:r[0]=Math.min(value&63,59);fraction=0;break;
      case 9:r[1]=Math.min(value&63,59);break;
      case 10:r[2]=Math.min(value&31,23);break;
      case 11:r[3]=value;break;
      case 12:r[4]=value&0xc1;halted=Boolean(value&0x40);carry=Boolean(value&0x80);break;
      default:return;
    }
    const days=r[3]+((r[4]&1)<<8);
    seconds=days*DAY+r[2]*3600+r[1]*60+r[0];
  }
  function snapshot(){sync();return {seconds,fraction,halted,carry};}
  function restore(state,elapsed=0){
    const value=validateRtcState(state);
    if(!Number.isSafeInteger(elapsed)||elapsed<0)throw Error('Durée RTC invalide.');
    ({seconds,fraction,halted,carry}=value);
    if(!halted){
      const remainder=fraction+elapsed%1000;
      seconds+=Math.floor(elapsed/1000)+Math.floor(remainder/1000);fraction=remainder%1000;
      if(seconds>=PERIOD){carry=true;seconds%=PERIOD;}
    }
    last=now();latched=null;latchValue=255;
  }
  return {sync,latch,read,write,snapshot,restore};
}
