// Shared by the local seabed and tiled pool. Thin moving bands of sunlight
// disperse with depth. The host material supplies its own lighting and fog.
export const caustics=`
  uniform float causticTime;
  float causticLight(vec2 p,float depth){
    float t=causticTime*.74;
    vec2 a=p*3.8;
    a+=.66*sin(a.yx*1.12+t)+.48*cos(a.yx*.7-t*.8);
    vec2 b=a+vec2(.57,-.84)*t;
    float ridge=abs(sin(b.x)+cos(b.y)+.46*sin(dot(a,vec2(.8,-1.3))+t));
    return 1.+exp(-depth*.39)*(.78*pow(max(0.,1.-ridge),7.)-.06);
  }
`;
