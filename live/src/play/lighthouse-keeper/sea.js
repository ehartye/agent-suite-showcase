import { noise } from '../stage/atmosphere.js';

export const sky = `
varying vec2 v;
uniform float t, aspect;
${noise}
void main() {
  float x=(v.x-.5)*aspect;
  float y=v.y-.555;
  vec2 p=vec2(x,y);
  vec3 c=mix(vec3(.54,.36,.56),vec3(.035,.055,.18),smoothstep(-.05,.35,y));
  float arch=.19+.052*sin(x*6.+t*.14)+.026*sin(x*18.-t*.18)+.035*fbm(p*17.);
  float drape=fbm(vec2(x*120.+y*15.-t*.65,y*2.));
  float curtain=exp(-abs(y-arch)*mix(12.,65.,step(y,arch)));
  c+=vec3(.07,.66,.54)*curtain*(.4+drape);
  c+=vec3(.18,.08,.35)*exp(-abs(y-arch-.07)*15.)*drape;
  vec2 cells=p*85.;
  float seed=hash(floor(cells));
  float d=length(fract(cells)-.5);
  if(seed>.84) c+=(1.-smoothstep(.0,.14,d))*(.45+.38*sin(seed*327.+t));
  float moon=length(p-vec2(.23*aspect,.225));
  c+=vec3(.98,.81,.52)*(.8*(1.-smoothstep(.053,.054,moon))+.33*exp(-moon*12.));
  c=mix(c,vec3(.55,.39,.61),smoothstep(.52,.85,fbm(p*vec2(5.,45.)+t*.045))*(1.-smoothstep(.02,.2,y)));
  for(int i=0;i<3;i++){
    float fi=float(i);
    float h=fbm(vec2(x*8.,fi*35.));
    h=.012+h*h*.21-.022*fi;
    vec3 hills=mix(vec3(.32,.28,.47),vec3(.055,.105,.22),fi*.5);
    c=mix(c,hills,1.-smoothstep(h,h+.002,y));
    if(i==2 && y<h && y>.005 && hash(floor(p*350.))>.97)c+=vec3(.96,.63,.27);
  }
  c+=(hash(gl_FragCoord.xy)-.5)*.035;
  gl_FragColor=vec4(c,1.);
}
`;

export const ocean = `
varying vec3 world;
uniform float t, beamX, aspect, towerX;
uniform vec4 boats[3];
${noise}
void main(){
  vec2 p=world.xz;
  vec2 uv=p*vec2(1.48,6.);
  float r=noise2(uv*.36+t*.54);
  float wave=noise2(uv+2.6*r-vec2(.5,.92)*t);
  float froth=noise2(uv*2.2-wave*2.+t*.73);
  float swell=wave*.55+froth*.24+r*.21;
  float dist=18.-p.y;
  float x=p.x/dist;
  float ridge=smoothstep(.49,.82,swell);
  vec3 c=mix(vec3(.022,.055,.16),vec3(.03,.45,.51),swell*swell);
  c+=vec3(.1,.35,.3)*ridge;
  c+=vec3(.32,.21,.46)*smoothstep(18.,58.,dist);
  float flicker=abs(x-aspect*.18+(r-.5)*.19);
  c+=vec3(1.,.84,.58)*exp(-flicker*21.)*(.16+1.5*ridge);
  c+=vec3(1.,.43,.18)*exp(-abs(x-towerX/21.+(r-.5)*.1)*24.)*(.18+ridge*1.6);
  float halo=length((p-vec2(beamX,4.))*vec2(1.,1.4));
  c+=vec3(1.,.69,.25)*exp(-halo*.72)*(.42+ridge*2.);
  for(int i=0;i<3;i++){
    vec4 b=boats[i];
    vec2 offset=(p-b.xy)/abs(b.z);
    float aft=dot(offset,vec2(-.872*sign(b.z),-.489));
    float side=abs(dot(offset,vec2(.489*sign(b.z),-.872)));
    float hull=length(vec2(aft*.38,side));
    c*=mix(.28,1.,smoothstep(.38,.96,hull));
    float wake=mix(hull,side-.14*aft,b.w*smoothstep(0.,1.5,aft));
    float foam=exp(-abs(wake+.18*wave-.8)*9.)*(1.-smoothstep(1.,4.,aft));
    c+=vec3(.52,.94,.91)*foam*swell;
  }
  c+=(hash(gl_FragCoord.xy)-.5)*.035;
  gl_FragColor=vec4(c,1.);
}
`;
