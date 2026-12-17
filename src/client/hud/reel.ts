import type { Camera, Scene } from 'three';
import { ShoreRod } from '../render/shoreRod';
import { FISH, type FishCommand, type LineState } from '../../shared/fishing';

// No DOM or input listeners. The normal game input loop owns the rod.
export class ReelView {
  private rod:ShoreRod;
  rig=0;
  private angle=0;
  private charge?:number;
  private pending=false;
  private wind=false;
  private lift=false;
  private drag=.48;
  private speed=1;
  private next=0;
  private splash=0;
  private state?:LineState;
  get fishing(){return this.charge!==undefined||this.pending;}
  get grip(){return this.rod.grip;}
  get heading(){return this.state?.angle??this.angle;}
  railPitch(height:number,offset:number){
    const range=this.state?this.state.distance-offset:14;
    return Math.min(1.15,.07+Math.atan2(height,Math.max(.6,range)));
  }
  get pitch(){return Math.min(.7,.07+Math.atan2(1.55,this.state?.distance??14));}
  constructor(readonly model:number,private send:(m:FishCommand)=>void,private notice:(s:string)=>void){
    this.rod=new ShoreRod(model);
  }
  reset(){
    this.charge=this.state=undefined;
    this.pending=false;
    this.rod.hide();
  }
  cancel(){
    if(this.pending)this.send({t:'fish',op:'close'});
    this.reset();
  }
  destroy(){this.reset();this.rod.dispose();}
  line(state:LineState){
    if(state.resume){
      this.pending=true;
      this.rig=state.resume.rig;
      this.drag=state.drag;this.speed=state.resume.speed;
      this.state=state;this.splash=performance.now()-500;this.next=0;
    }
    if(!this.pending)return;
    if(!this.state){this.splash=performance.now();this.next=0;}
    this.state=state;
    if(state.fish){
      const f=state.fish;
      this.notice(FISH[f.species].name+' · '+f.pounds+' lb · '+f.inches+' in · Left to keep, right to release');
    }
  }
  adjust(dy:number,speed:boolean){
    const d=-Math.sign(dy);
    if(speed)this.speed=Math.min(1.5,Math.max(.3,this.speed+d*.1));
    else this.drag=Math.min(1,Math.max(.08,this.drag+d*.04));
    this.notice((speed?'Retrieve ':'Drag ')+Math.round(100*(speed?this.speed:this.drag))+'%');
    this.control();
  }
  input(fire:boolean,lift:boolean,angle:number,enabled:boolean){
    if(!enabled){
      this.charge=undefined;
      if(this.wind||this.lift){this.wind=this.lift=false;this.control();}
      return;
    }
    const left=fire&&!this.wind,right=lift&&!this.lift,changed=fire!==this.wind||lift!==this.lift;
    this.wind=fire;this.lift=lift;
    if(this.state?.fish){
      if(left||right)this.send({t:'fish',op:left?'keep':'release'});
    }else if(this.pending){
      if(changed||performance.now()>=this.next)this.control();
    }else{
      this.angle=angle;
      if(left)this.charge=performance.now();
      if(!fire && this.charge!==undefined){
        this.pending=true;
        this.send({t:'fish',op:'cast',aim:angle,power:this.power()});
        this.charge=undefined;
      }
    }
  }
  private power(){return this.charge===undefined?0:Math.min(1,(performance.now()-this.charge)/1350);}
  private control(){
    if(!this.state||this.state.fish)return;
    this.send({t:'fish',op:'control',drag:this.drag,speed:this.speed,lift:this.lift,wind:this.wind});
    this.next=performance.now()+300;
  }
  draw(scene:Scene,camera:Camera,own:{x:number;y:number},visible:boolean){
    if(!visible)return this.rod.hide();
    this.rod.draw(scene,camera,own,this.state,this.power(),this.lift,
      Math.min(1,(performance.now()-this.splash)/470),this.wind && !!this.state,this.rig,this.speed);
  }
}
