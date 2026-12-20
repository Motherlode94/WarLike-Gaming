// Original deterministic diagnostic canvas, not an emulator or a game.
export function createDiagnosticAdapter({schedule=cb=>requestAnimationFrame(cb),cancel=id=>cancelAnimationFrame(id)}={}) {
  return {
    systemId:'diagnostic',
    create({surface}) {
      const ctx=surface?.getContext('2d');
      if(!ctx) throw new Error('Canvas 2D indisponible.');
      surface.width=640;surface.height=360;
      let frame=0, handle=null, running=false, disposed=false;
      const draw=()=>{
        const w=surface.width,h=surface.height;
        ctx.fillStyle='#11182a';ctx.fillRect(0,0,w,h);
        ctx.strokeStyle='#26344f';
        for(let x=0;x<w;x+=32){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke();}
        for(let y=0;y<h;y+=32){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();}
        ctx.fillStyle='#bbf45b';ctx.fillRect(24+((frame*3)%Math.max(1,w-80)),Math.floor(h*0.52),32,32);
        ctx.fillStyle='#e3edff';ctx.font='16px monospace';ctx.fillText('DIAGNOSTIC / FRAME '+frame,22,32);
        surface.dataset.frame=String(frame);
      };
      const tick=()=>{handle=null;if(!running||disposed)return;frame++;draw();handle=schedule(tick);};
      const pause=()=>{running=false;if(handle!==null){cancel(handle);handle=null;}};
      return {
        start(){if(disposed)throw new Error('Diagnostic fermé.');frame=0;draw();running=true;handle=schedule(tick);},
        pause,
        resume(){if(disposed||running)return;running=true;handle=schedule(tick);},
        step(){if(!running&&!disposed){frame++;draw();}},
        stop(){pause();frame=0;draw();},
        dispose(){pause();disposed=true;}
      };
    }
  };
}
