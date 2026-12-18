import { Box3, Group, Vector3, Mesh, MeshLambertMaterial, DoubleSide, type BufferGeometry } from 'three';
import { ITEMS,WEAPONS } from '../../shared/packs';
import { PK } from '../../shared/protocol';
import { weaponModel } from './weaponMesh';
import { itemModel } from '../../shared/itemModels';
import type { WeaponPart } from '../../shared/packs/types';

import { catchSpecies,fishGeometry } from './fishModels';
import { FISH } from '../../shared/fishSpecies';

const catches=new Map<number,BufferGeometry>();
const scales=new MeshLambertMaterial({vertexColors:true,side:DoubleSide});
function landed(i:number){
  let geo=catches.get(i);
  if(!geo){
    const length=(FISH[i].min+FISH[i].max)*.0127;
    geo=fishGeometry(i).scale(length,length,length);
    catches.set(i,geo);
  }
  return new Mesh(geo,scales);
}
const cash:WeaponPart[]=[
  {shape:'box',mat:'#498a55',x:[-.09,.09],y:[-.04,.04],z:[-.02,.02]},
  {shape:'box',mat:'#f2ecc9',x:[-.02,.02],y:[-.041,.041],z:[-.021,.021]}];
const parcel: WeaponPart[] = [
  { shape: 'box', mat: '#b81930', x: [-.31,.31], y: [-.31,.31], z: [0,.5] },
  { shape: 'box', mat: '#ffd463', x: [-.32,.32], y: [-.055,.055], z: [0,.51] },
  { shape: 'box', mat: '#ffd463', x: [-.055,.055], y: [-.32,.32], z: [0,.52] },
];
const specials=new Map([[PK.cash as number,cash],[PK.health,itemModel('medkit')],[PK.armor,itemModel('tac_vest')]]);
export function groundItem(type:number,index:number,gift=false){
  const spec=type===PK.item?ITEMS[index]:type===PK.weapon?WEAPONS[index]:undefined;
  const parts=gift?parcel:spec?.model??specials.get(type);
  const root=new Group();
  if(!parts?.length)return root;
  const key=gift?'pickup/parcel':type===PK.weapon?spec!.id:'pickup/'+(spec?.id??type);
  const species=!gift&&spec?catchSpecies(spec.id):-1;
  const model=species>=0?landed(species):weaponModel(key,parts);
  // Lay the broad face up, with the lower bound resting on the actual floor.
  model.rotation.x=-Math.PI/2;
  const bounds=new Box3().setFromObject(model),center=bounds.getCenter(new Vector3());
  const span=bounds.getSize(new Vector3());
  const scale=Math.max(1,.14/Math.max(span.x,span.z,.01));
  model.scale.setScalar(scale);
  model.position.set(-center.x,-bounds.min.y,-center.z).multiplyScalar(scale);
  root.add(model);
  return root;
}
