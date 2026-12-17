import type { Camera, Scene } from 'three';
import { ShoreRod } from '../render/shoreRod';
import type { FishCommand, LineState, Tackle } from '../../shared/fishing';

// The float is anchored to the server's line endpoint in the live scene.
export class ReelView {
  private root=document.createElement('div');
  private surface=document.createElement('div');
  private rod:ShoreRod;
  get fishing(){return !!this.charge || this.pending;}
  private abort=new AbortController();
  private aim=0;
  private charge=0;
  private pending=false;
  private wind=false;
  private lift=false;
  private drag=.48;
  private next=0;
  private splash=0;
  private state?:LineState;
  private status:HTMLElement;
  private gauge:HTMLElement;
  private slider:HTMLInputElement;
  private direction:HTMLInputElement;
  get grip(){return this.rod.grip;}
  get heading(){return this.bearing+this.aim;}
  get pitch(){return Math.min(.7,.13+Math.atan2(1.55,this.state?.distance??14));}

  constructor(parent:HTMLElement,private bearing:number,private tackle:Tackle,private send:(m:FishCommand)=>void){
    this.rod=new ShoreRod(tackle.rod);
    parent.classList.add('reel-active');
    this.root.className='angler';
    this.root.innerHTML=`<section><strong></strong><div class="line-level"><i></i></div>
      <label>Aim · A / D<input type="range" min="-140" max="140" value="0"></label>
      <label>Drag · wheel<input type="range" min="8" max="100" value="48"></label>
      <div><button>Cast / reel · Space</button><button>Lift · Shift</button><button>Tackle</button></div></section>`;
    this.root.prepend(this.surface);
    parent.append(this.root);
    this.status=this.root.querySelector('strong')!;
    this.gauge=this.root.querySelector('i')!;
    [this.direction,this.slider]=this.root.querySelectorAll('input');
    this.direction.oninput=()=>this.aim=+this.direction.value/100;
    this.slider.oninput=()=>{this.drag=+this.slider.value/100;this.control();};
    const [wind,lift,stop]=this.root.querySelectorAll('button');
    stop.onclick=()=>send({t:'fish',op:'release'});
    const options={signal:this.abort.signal};
    for(const el of [wind,lift,this.surface]){
      el.onpointerdown=e=>{
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        const up=el===lift||e.button===2;
        this.hold(up,true);
        el.onpointercancel=()=>{if(this.charge){this.charge=0;this.rod.hide();}};
        el.onlostpointercapture=()=>this.hold(up,false);
      };
    }
    this.surface.onpointermove=e=>{
      if(!this.charge)return;
      this.direction.value=String(+this.direction.value+Math.round(e.movementX*.32));
      this.aim=+this.direction.value/100;
    };
    this.root.oncontextmenu=e=>e.preventDefault();
    this.root.onwheel=e=>{e.preventDefault();this.adjust(-Math.sign(e.deltaY)*4);};
    window.addEventListener('keydown',this.key,options);
    window.addEventListener('keyup',this.key,options);
    window.addEventListener('blur',()=>{if(this.charge)this.rod.hide();this.charge=0;this.lift=this.wind=false;this.control();},options);
  }
  destroy(){
    this.rod.dispose();
    this.abort.abort();
    this.root.parentElement?.classList.remove('reel-active');
    this.root.remove();
  }
  line(state:LineState){
    if(!this.state)this.splash=performance.now();
    this.state=state;
  }
  private adjust(step:number){
    this.slider.value=String(+this.slider.value+step);
    this.drag=+this.slider.value/100;
    this.control();
  }
  private key=(e:KeyboardEvent)=>{
    const down=e.type==='keydown';
    if(e.code==='Space'||e.code.startsWith('Shift')){
      e.preventDefault();
      if(!e.repeat)this.hold(e.code!=='Space',down);
    } else if(down && !this.pending && (e.code==='KeyA'||e.code==='KeyD')){
      this.direction.value=String(+this.direction.value+(e.code==='KeyA'?-4:4));
      this.aim=+this.direction.value/100;
    } else if(down && (e.code==='Equal'||e.code==='Minus'))this.adjust(e.code==='Equal'?4:-4);
  };
  private hold(lift:boolean,down:boolean){
    if(this.state){
      if(lift)this.lift=down;else this.wind=down;
      this.control();
    } else if(!lift && !this.pending){
      if(down)this.charge=performance.now();
      else if(this.charge){
        this.pending=this.direction.disabled=true;
        this.send({t:'fish',op:'cast',tackle:this.tackle,aim:this.aim,power:this.power()});
        this.charge=0;
      }
    }
  }
  private power(){return this.charge?Math.min(1,(performance.now()-this.charge)/1350):0;}
  private control(){
    if(!this.state)return;
    this.send({t:'fish',op:'control',drag:this.drag,lift:this.lift,wind:this.wind});
    this.next=performance.now()+300;
  }
  draw(scene:Scene,camera:Camera,own:{x:number;y:number}){
    const now=performance.now(),s=this.state,load=s?.tension??this.power(),bite=s?.phase==='bite';
    if(s && now>=this.next && (this.wind||this.lift||s.drag!==this.drag))this.control();
    const tip=!s?(this.pending?'Casting…':this.charge?'Aim and release to cast':'Aim, then hold left click to cast'):
      bite?'Bite! Lift now · right click':s.phase==='waiting'?(this.tackle.rig===2?'Reel in short bursts':'Watch for a bite'):
      load>.88?'Ease off!':s.energy<.32?'Reel to shore and lift':s.running?'Running · ease drag':'Hold left click to reel';
    this.status.textContent=tip+'  ·  '+(s?Math.round(s.distance*3.28084)+' ft out · '+s.feet+' ft deep · Drag '+Math.round(this.drag*100):Math.round(load*100))+'%';
    this.status.style.color=bite?'#ffcc66':'white';
    this.gauge.style.width=Math.min(load*100,100)+'%';
    this.gauge.style.background=s&&load>.85?'#ff654d':'#62dac6';
    if(this.fishing)this.rod.draw(scene,camera,own,s,this.power(),this.lift,Math.min(1,(now-this.splash)/470),this.wind);
  }
}
