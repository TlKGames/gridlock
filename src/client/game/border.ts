import { editableTarget } from './browserKeys';
import type { Side } from '../../shared/world/frontier';
import type { Connection } from '../net/connection';

export class BorderPrompt {
  private clear?:()=>void;
  show(conn:Connection,text:string,side?:Side){
    this.clear?.();
    if(!text||!side)return;
    const box=document.createElement('div');
    box.style.cssText='position:fixed;z-index:10000;left:50%;top:17%;transform:translateX(-50%);padding:18px 24px;background:#0d1a24ef;border-top:3px solid #ffc548;color:white;text-align:center;font:600 18px system-ui;box-shadow:0 8px 30px #0007;pointer-events:auto';
    const title=document.createElement('div');
    title.textContent=text;
    box.append(title);
    const choose=(yes:boolean)=>{
      this.clear?.();
      if(yes){
        conn.send({t:'cross',side});
        box.textContent='Opening the route…';
        document.body.append(box);
        this.clear=()=>box.remove();
        setTimeout(()=>box.remove(),15000);
      }
    };
    const key=(e:KeyboardEvent)=>{
      if(e.defaultPrevented||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||editableTarget(e.target))return;
      if(e.repeat||!['KeyY','KeyN'].includes(e.code))return;
      e.preventDefault();e.stopImmediatePropagation();choose(e.code==='KeyY');
    };
    for(const yes of [true,false]){
      const button=document.createElement('button');
      button.textContent=yes?'Y   Travel':'N   Keep going';
      button.style.cssText='margin:14px 6px 0;padding:8px 16px;border:0;border-radius:4px;cursor:pointer;font:600 15px system-ui;background:'+(yes?'#ffc548':'#cad9df');
      button.onclick=()=>choose(yes);
      box.append(button);
    }
    window.addEventListener('keydown',key,true);
    document.body.append(box);
    this.clear=()=>{window.removeEventListener('keydown',key,true);box.remove();};
  }
}
