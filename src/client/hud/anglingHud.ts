import { coverNames, flowName } from '../../shared/fishHabitat';
import {BAITS, FISH, LINES, type LineState,type Tackle} from '../../shared/fishing';
import {tacklePicture} from './fieldArt';

// Mounted in the normal HUD. No focus, controls or independent game loop.
export class AnglingHud {
  private root?:HTMLElement;
  private previous='';
  private item='';
  hide(){
    this.root?.remove();this.root=undefined;this.previous=this.item='';
  }
  draw(parent:HTMLElement,s:LineState|undefined,t:Tackle,power:number,drag:number,speed:number,wind:boolean,casting:boolean){
    if(!this.root){
      this.root=document.createElement('div');this.root.className='angling';
      this.root.innerHTML='<section><b></b><div><i></i></div><small></small></section><aside><img alt=""><span></span><strong></strong><small></small></aside>';
      parent.appendChild(this.root);
    }
    const el=this.root,bar=el.querySelector('section')!,aside=el.querySelector('aside')!;
    const bait=BAITS[t.bait],fight=s?.phase==='fight',fish=s?.fish;
    if(this.item!==bait.id){
      this.item=bait.id;aside.querySelector('img')!.src=tacklePicture(this.item);
    }
    const load=Math.round(100*(s?s.tension:power));
    const label=fish?FISH[fish.species].name+' · '+fish.pounds+' lb · '+fish.inches+' in':
      fight?(s.running?'Fish running':load>=96?'Ease drag':load<12?'Slack line':'Line tension')+'  '+load+'%':
      !s?(casting?'Casting':'Cast power  '+load+'%'):wind?'Retrieving':'';
    const distance=s?Math.round(s.distance*3.28084)+' ft':'';
    const help=fish?'Left  Keep     ·     Right  Release':fight?'Left  Reel     ·     Right  Lift':
      !s&&!casting?'Release to cast':wind?'R + wheel  Retrieve speed':'';
    const values='Drag '+Math.round(drag*100)+'%   ·   '+speed.toFixed(1)+'×';
    const reading=s?.phase==='waiting' && s.cover && s.hookFeet!==undefined && s.flow!==undefined?
      '\n'+coverNames[s.cover]+' · '+flowName(s.flow)+' current\nHook '+s.hookFeet.toFixed(1)+' ft · Bottom '+s.feet+' ft':'';
    const key=[reading,label,distance,help,values,bait.id,t.line].join('/');
    if(this.previous===key)return;
    this.previous=key;
    bar.hidden=!label;
    bar.querySelector('b')!.textContent=label;
    bar.querySelector('small')!.textContent=help;
    bar.querySelector('div')!.hidden=!!fish||!!s&&!fight||casting;
    bar.querySelector('i')!.style.transform='scaleX('+Math.min(1,load/100)+')';
    bar.classList.toggle('fight',fight);
    aside.querySelector('span')!.textContent=bait.name;
    aside.querySelector('strong')!.textContent=values;
    aside.querySelector('small')!.textContent=LINES[t.line].name+(distance?'  ·  '+distance:'')+reading;
  }
}
