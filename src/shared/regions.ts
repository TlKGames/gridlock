// The stable key is stored per room. Never mutate an installed universe's climate.
export const REGIONS = {
  atlantic:{name:'Mid-Atlantic',rain:1,cold:true,leaves:1,grass:1,gulls:1,summer:76},
  northeast:{name:'New England',rain:1.1,cold:true,leaves:1,grass:1.06,gulls:.97,summer:68},
  greatLakes:{name:'Great Lakes',rain:1.05,cold:true,leaves:1,grass:1.09,gulls:.8,summer:71},
  plains:{name:'Great Plains',rain:.72,cold:true,leaves:.95,grass:.83,gulls:.32,summer:79},
  southeast:{name:'Southeast',rain:1.35,cold:false,leaves:.55,grass:1.12,gulls:.85,summer:83},
  gulf:{name:'Gulf Coast',rain:1.45,cold:false,leaves:.32,grass:1.07,gulls:1,summer:86},
  mountains:{name:'Rocky Mountains',rain:.7,cold:true,leaves:.86,grass:.91,gulls:.22,summer:64},
  southwest:{name:'Southwest',rain:.26,cold:false,leaves:.36,grass:.69,gulls:.25,summer:85},
  pacific:{name:'Pacific Coast',rain:.8,cold:false,leaves:.45,grass:.9,gulls:.94,summer:68},
  northwest:{name:'Pacific Northwest',rain:1.65,cold:true,leaves:.62,grass:1.16,gulls:.9,summer:64},
};
export type Region=keyof typeof REGIONS;
export const DEFAULT_REGION:Region='atlantic';
const keys=Object.keys(REGIONS) as Region[];
export const isRegion=(v:unknown):v is Region=>typeof v==='string' && Object.hasOwn(REGIONS,v);
export function nextRegion(current:Region,delta:number) {
  return keys[(keys.indexOf(current)+delta+keys.length)%keys.length];
}
