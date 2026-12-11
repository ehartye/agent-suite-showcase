precision highp float;
uniform vec2 u_res;
uniform float u_time;
uniform float u_rms;
uniform float u_beat;
uniform float u_bands[16];
uniform float u_knob1, u_knob2, u_knob3, u_knob4;
uniform float u_knob5, u_knob6, u_knob7, u_knob8;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float lo = u_bands[1] + u_bands[2];
  float mid = u_bands[5] + u_bands[6] + u_bands[7];
  float hi = u_bands[11] + u_bands[12] + u_bands[13];
  vec3 col = vec3(0.0);
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float x = uv.x * 1.6 + fk * 1.7;
    float crest = 0.62 - fk * 0.13 + 0.07 * sin(x * 3.0 + u_time * (0.35 + fk * 0.12)) + 0.05 * noise(vec2(x * 3.0, u_time * 0.4 + fk));
    float d = uv.y - crest;
    float curtain = d > 0.0 ? exp(-d * 9.0) : exp(d * d * -220.0);
    float streak = 0.55 + 0.45 * noise(vec2(uv.x * 26.0 + fk * 9.0, u_time * 0.7));
    float drive = 0.18 + 0.55 * mid / 3.0 + 0.35 * lo / 2.0 + 0.25 * u_beat;
    vec3 c = k == 0 ? vec3(0.25, 0.95, 0.72) : (k == 1 ? vec3(0.55, 0.38, 1.0) : vec3(0.98, 0.46, 0.62));
    col += c * curtain * streak * drive;
  }
  vec2 g = floor(uv * vec2(28.0, 84.0));
  float h = hash(g);
  if (h > 0.982) col += vec3(0.9, 0.95, 1.0) * (0.35 + 0.65 * hi / 3.0) * (0.5 + 0.5 * sin(u_time * 5.0 + h * 80.0));
  gl_FragColor = vec4(col, 1.0);
}
