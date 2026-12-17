import { tackleModel } from './tackleModels';
import type { Region } from './regions';
import type { WaterKind } from './world/waterways';

// Append only. Old catch books store the first four species as numeric IDs.
// Gameplay tuning in inches, pounds, Fahrenheit and feet, not survey estimates.
function fish(id:string,name:string,min:number,max:number,rate:number,shape:number,
    waters:WaterKind[],regions:Region[],food:number[],temp:number,depth:number,
    light:'day'|'twilight'|'night',run:'dash'|'dive'|'jump',rare=false,pelagic=false) {
  return {id,name,min,max,rate,shape,waters,regions,food,temp,depth,light,run,rare,pelagic};
}
const north:Region[]=['northeast','greatLakes','plains','atlantic','mountains','northwest'];
const south:Region[]=['atlantic','southeast','gulf'];
const west:Region[]=['northwest','pacific'];
const fresh:WaterKind[]=['lake','pond','river'];
const cool:WaterKind[]=['lake','river','creek'];
export const FISH=[
  fish('yellow_perch','Yellow perch',7,15,14,.00058,fresh,north,[0,3],64,7,'day','dive'),
  fish('channel_cat','Channel catfish',15,33,7,.00042,fresh,[],[0,2,3],79,12,'night','dive'),
  fish('sea_trout','Spotted seatrout',13,28,12,.00031,['ocean'],south,[1,3,4],74,4,'twilight','jump'),
  fish('red_drum','Red drum',18,39,8,.00038,['ocean'],south,[1,2,4],78,7,'twilight','dash'),
  fish('largemouth','Largemouth bass',10,25,12,.00066,fresh,[],[0,3,4],74,4,'twilight','jump'),
  fish('bluegill','Bluegill',5,11,16,.00097,['pond','lake','creek','river'],[],[0],76,3,'day','dash'),
  fish('smallmouth','Smallmouth bass',10,22,15,.00061,cool,[...north,'southeast','pacific'],[3,4,0],66,6,'twilight','jump'),
  fish('rainbow','Rainbow trout',9,25,14,.00039,cool,[...north,'southwest','pacific','southeast'],[0,4],56,4,'day','jump'),
  fish('brook','Brook trout',6,18,25,.00045,['creek','river'],['northeast','atlantic','greatLakes','mountains'],[0,4],52,2,'day','dash',true),
  fish('walleye','Walleye',14,31,15,.00036,['lake','river'],north,[3,4],64,11,'twilight','dive'),
  fish('pike','Northern pike',20,44,13,.00024,['lake','river'],north,[3,4,2],62,6,'day','dash',true),
  fish('crappie','Black crappie',8,16,19,.00069,fresh,[],[3,4],67,8,'twilight','dive'),
  fish('striper','Striped bass',17,43,11,.00039,['ocean','river'],['atlantic','northeast','southeast','pacific'],[2,3,4],63,9,'twilight','dash'),
  fish('fluke','Summer flounder',12,27,14,.00048,['ocean'],['atlantic','northeast','southeast'],[1,3,2],68,13,'day','dive'),
  fish('snook','Common snook',19,40,17,.00031,['ocean'],['southeast','gulf'],[1,3,4],79,5,'night','jump',true),
  fish('surfperch','Redtail surfperch',7,15,20,.00062,['ocean'],west,[0,1],58,5,'day','dash'),
  fish('lingcod','Lingcod',18,40,12,.00042,['ocean'],west,[2,3,4],53,16,'day','dive',true),
  fish('bluefish','Bluefish',13,34,9,.00034,['ocean'],[...south,'northeast'],[2,4],68,5,'day','dash'),
  fish('gar','Spotted gar',16,35,16,.00021,['creek','river','pond'],['gulf','southeast','plains'],[2,3],80,3,'day','dash',true),
  fish('carp','Common carp',15,36,6,.00054,fresh,[],[0],73,9,'day','dive'),
  fish('white_perch','White perch',6,15,14,.00057,['river','ocean'],['atlantic','northeast','southeast'],[0,1,3],66,6,'twilight','dash'),
  fish('mullet','Striped mullet',9,22,9,.0004,['river','ocean'],south,[0,1],73,3,'day','dash'),
  fish('starry','Starry flounder',11,26,14,.00046,['river','ocean'],west,[1,2,0],54,12,'day','dive'),
  fish('yellowfin','Yellowfin tuna',35,63,5,.00057,['ocean'],[...south,'pacific'],[2,3,4],76,12,'day','dive',false,true),
  fish('mahi','Mahi-mahi',30,58,9,.00024,['ocean'],[...south,'pacific'],[3,4,2],78,5,'day','jump',false,true),
  fish('albacore','Albacore tuna',27,45,8,.00054,['ocean'],[...west,'northeast','atlantic'],[2,4],62,10,'twilight','dash',false,true),
  fish('bluefin','Bluefin tuna',48,70,6,.00063,['ocean'],[...west,'northeast','atlantic'],[2,3],64,12,'twilight','dive',true,true),
];
const stock=(id:string,name:string,price:number,weight:number,cells:[number,number]=[1,1])=>
  ({id,name,price,weight,cells,model:tackleModel(id),sold:['property:bait_tackle']});
export const RODS=[
  {...stock('rod_spin','6 ft 6 in Medium spinning rod',35,.28,[3,1]),reach:23,flex:.82},
  {...stock('rod_surf','10 ft Heavy surf rod',110,.48,[4,1]),reach:41,flex:1.16},
  {...stock('rod_ul','5 ft 6 in Ultralight rod',50,.16,[2,1]),reach:16,flex:.65},
];
export const LINES=[{...stock('line_mono','8 lb monofilament',6,.08),test:8},{...stock('line_braid','20 lb braid',19,.09),test:20},{...stock('line_fluoro','4 lb fluorocarbon',13,.06),test:4},{...stock('line_game','50 lb offshore braid',46,.16),test:50}];
export const BAITS=[stock('bait_worm','Nightcrawler',1,.01),stock('bait_shrimp','Live shrimp',2,.02),stock('bait_cut','Cut shad',2,.03),stock('bait_minnow','Live minnow',2,.02),stock('bait_spoon','Silver casting spoon',6,.03)];
export const REELS=[{...stock('reel_2500','2500 spinning reel',30,.25),speed:2.6},{...stock('reel_5000','5000 saltwater reel',85,.48),speed:3.8}];
export const RIGS=[stock('rig_float','Slip float & size 6 hook',4,.03),stock('rig_bottom','Carolina rig & circle hook',5,.07),stock('rig_snap','Snap swivel for spoons',2,.01)];
export const FISHING_STOCK=[...RODS,...REELS,...LINES,...RIGS,...BAITS];
