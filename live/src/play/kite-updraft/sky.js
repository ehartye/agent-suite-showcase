import { noise } from '../stage/atmosphere.js';

// Layers of cloud, backlit snow and folded mountain ridges.
export const valley = `
varying vec2 v;
uniform float t, aspect;
${noise}
void main() {
  vec2 p=vec2((v.x-.5)*aspect,v.y);
  float sun=length(p-vec2(-aspect*.245,.655));
  vec3 c=mix(vec3(1.,.66,.43),vec3(.06,.44,.68),smoothstep(.4,1.08,p.y));
  c+=vec3(.54,.32,.02)*exp(-sun*4.5);
  vec2 q=p*vec2(3.7,13.)+vec2(t*.027,0.);
  float cloud=fbm(q+fbm(q*.5)*.8);
  float skirt=fbm(q+vec2(0.,-.28));
  c=mix(c,mix(vec3(1.,.59,.53),vec3(1.,.94,.76),smoothstep(.35,.65,skirt)),
    smoothstep(.47,.68,cloud)*.93);
  c=mix(c,vec3(1.,.99,.85),1.-smoothstep(.069,.071,sun));
  c+=vec3(.38,.2,.1)*exp(-sun*12.);
  for(int i=0;i<5;i++){
    float fi=float(i);
    float ridge=fbm(vec2(p.x*4.6,3.7+23.*fi));
    float peak=.28 + ridge*.28 - fi*.063+.052*sin(6.*p.x+2.*fi)+.02*abs(p.x);
    float slopes=fbm((p+vec2(-p.y*.68,fi))*vec2(19.,4.));
    float cap=peak-.1*pow(max(0.,peak-.38)*8.,2.);
    float snow=smoothstep(cap,cap+.035,p.y+slopes*.09-.05);
    vec3 hill=mix(vec3(.57,.4,.5),vec3(.08,.33,.37),fi*.25);
    hill+=vec3(.47,.26,.13)*smoothstep(.39,.7,slopes);
    hill=mix(hill,vec3(1.,.86,.70),snow);
    hill+=vec3(.38,.22,.14)*(1.-smoothstep(.03,.44,p.y));
    hill+=vec3(.55,.28,.14)*exp(-sun*4.);
    c=mix(c,hill,1.-smoothstep(peak,peak+.002,p.y));
  }
  c+=(hash(gl_FragCoord.xy)-.5)*.052;
  gl_FragColor=vec4(c,1.);
}
`;

// The sail's surface uses local coordinates to keep the design registered
// to the bamboo spine through turns.
export const silk = `
varying vec2 v;
${noise}
void main(){
  vec2 p=v-vec2(0.,.15);
  float d=length(p);
  float a=atan(p.y,p.x);
  vec3 red=vec3(.88,.12,.105), ivory=vec3(1.,.92,.68), blue=vec3(.02,.22,.33);
  vec3 c=mix(red,vec3(.99,.32,.1),step(0.,p.x*p.y));
  float chevron=abs(p.y)+abs(p.x)*1.2;
  c=mix(c,blue,step(.55,chevron));
  c=mix(c,ivory,step(.61,chevron)*step(chevron,.64));
  c=mix(c,red,step(.7,chevron));
  float flower=.28+.066*cos(8.*a);
  c=mix(c,ivory,step(d,flower));
  c=mix(c,blue,step(d,flower*.78));
  c=mix(c,ivory,step(d,.115));
  c=mix(c,red,step(d,.078));
  c+=(hash(gl_FragCoord.xy)-.5)*.08;
  gl_FragColor=vec4(c,1.);
}
`;
