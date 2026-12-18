// Shared procedural pigments. Shader values are in display space throughout.
export const noise = `
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * .1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise2(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float fbm(vec2 p) {
  return noise2(p)*.52+noise2(p*2.1+17.)*.26+noise2(p*4.25)*.14+noise2(p*8.56)*.08;
}
`;
export const screen = `
varying vec2 v;
void main() {
  v=uv;
  gl_Position=vec4(position.xy,.99999,1.);
}
`;
