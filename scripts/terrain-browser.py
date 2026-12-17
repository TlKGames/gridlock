"""Run after npm run build. Uses a disposable server copy and the production client."""
import json, os, shutil, socket, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.request import urlopen
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
out = Path(sys.argv[1]).resolve()
out.mkdir(parents=True, exist_ok=True)
# Keep replay controls out of the shipped game. Only the isolated server reads the fixture.
fixture = """
    const w=this.room.world, m=w.map.marinas[0];
    const pos=at(m,0,-2);
    console.log('Audit marina',w.seed,m.name,pos,m.nx,m.ny);
    let previous='';
    setInterval(()=>{
      const key=readFileSync('condition','utf8').trim();
      if(!key)return;
      if(key===previous){w.gameMinutes=Number(key.split(' ')[0]);return;}
      previous=key;
      const [time,weather]=key.split(' ');
      w.gameMinutes=Number(time);
      setWeather(w,weather);
      for(let i=0;i<300;i++)stormStep(w,.5);
    },100).unref();
"""
join = """
    if(typeof res!=='string'){
      const w=this.room.world,m=w.map.marinas[0],p=w.peds.get(res.pid)!;
      Object.assign(p.body,at(m,0,-2),{angle:Math.atan2(m.ny,m.nx)});
    }
"""
def replay(pw, seed, width):
    with tempfile.TemporaryDirectory() as tmp:
        work=Path(tmp)
        for f in ['package.json','tsconfig.json','node_modules','dist','content','art']:
            (work/f).symlink_to(root/f,target_is_directory=(root/f).is_dir())
        shutil.copytree(root/'src',work/'src')
        host=work/'src/server/roomHost.ts'
        src=host.read_text()
        target='this.room = new Room(code, seed, mode, month, days, requireSave, env);'
        assert target in src and 'return typeof res' in src
        host.write_text("""import './room';
import {readFileSync} from 'node:fs';
import {at} from '../shared/world/marinas';
import {setWeather} from './game/systems/weather';
import {stormStep} from './game/systems/stormSurge';
"""+src.replace(target,f'this.room = new Room(code, {seed}, mode, 7, days, requireSave, env);'+fixture).replace('return typeof res',join+'return typeof res'))
        condition=work/'condition'
        condition.write_text('720 clear')
        with socket.socket() as s:
            s.bind(('127.0.0.1',0))
            port=s.getsockname()[1]
        base=f'http://127.0.0.1:{port}'
        server=subprocess.Popen(['node','--require',str(root/'scripts/visual-replay/local-only.cjs'),'--import','tsx','src/server/main.ts'],cwd=tmp,
            env=dict(os.environ,GRIDLOCK_PORT=str(port),GRIDLOCK_STORE='memory',GRIDLOCK_DATA=tmp))
        try:
            for _ in range(100):
                try:
                    with urlopen(base+'/api/health',timeout=1) as response:
                        if response.status==200:break
                except OSError:time.sleep(.25)
            browser=pw.chromium.launch(executable_path=os.getenv('CHROME') or shutil.which('chromium'),
                args=['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu-watchdog','--enable-precise-memory-info'])
            page=browser.new_page(viewport={'width':width,'height':width*9//16})
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.on('console',lambda m:print(m.text[:280],flush=True) if m.type=='error' else None)
            page.add_init_script("""localStorage.setItem('gridlock.quality','low');
              window.lost=0; addEventListener('webglcontextlost',()=>lost++,true);
              window.WebSocket=class extends WebSocket{
                constructor(...args){super(...args);this.addEventListener('message',e=>{
                  const msg=JSON.parse(e.data);
                  if(msg.t==='s')window.snap=msg;
                  if(msg.t==='welcome')window.seed=msg.seed;
                })}
              };""")
            page.goto(base+'/?play=Marina')
            page.wait_for_function("window.__game?.you && document.querySelector('#loading').hidden",timeout=240000)
            print(page.evaluate("""()=>{const g=__game,r=g.stage.renderer,gl=r.getContext();
              const m=g.map.marinas[0];g.input.fpYaw=Math.atan2(m.ny,m.nx);
              return [seed,g.stage.quality,g.you.body.slice(0,2),m.name,gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)]}"""),flush=True)
            assert page.evaluate('window.seed')==seed
            for name,minutes,weather,mode in [('day',720,'clear','top'),('low',1080,'clear','chase'),('night',0,'clear','first'),('storm',720,'storm','chase'),('ebb',1080,'storm','top'),('return',720,'clear','first')]:
                (work/'next').write_text(f'{minutes} {weather}')
                (work/'next').replace(condition)
                page.wait_for_function('([t,w])=>Math.abs(snap.gt-t)<1 && snap.wx[1]===w',arg=[minutes,3 if weather=='storm' else 0],timeout=90000)
                result=page.evaluate("""async mode=>{
                  const g=__game,r=g.stage.renderer;
                  for(let i=0;i<3&&g.viewMode!==mode;i++)g.ui('view');
                  const times=[];
                  let frame=r.info.render.frame;
                  const start=performance.now();
                  while(times.length<5){
                    await new Promise(requestAnimationFrame);
                    if(performance.now()-start>90000)throw Error('No draws');
                    if(frame!==r.info.render.frame){times.push(performance.now());frame=r.info.render.frame}
                  }
                  return {menu:g.pane.isOpen,mode:g.viewMode,clock:g.gameMinutes,weather:snap.wx,flood:snap.flood,
                    switch:times[0]-start,ms:times.slice(2).map((t,i)=>t-times[i+1]),
                    heap:performance.memory.usedJSHeapSize,lost,draws:r.info.render.calls}
                }""",mode)
                print(seed,name,json.dumps(result),flush=True)
                assert not result['menu'] and result['mode']==mode and not result['lost'] and result['draws']>0
                assert bool(result.get('flood'))==(weather=='storm')
                page.screenshot(path=out/f'{seed}-{name}.jpg',quality=90,timeout=60000)
            assert not errors,errors
            browser.close()
        finally:
            server.terminate()
            try:server.wait(timeout=8)
            except subprocess.TimeoutExpired:server.kill();server.wait()

with sync_playwright() as pw:
    for seed,width in [(1337,1280),(42,1920)]:
        replay(pw,seed,width)
