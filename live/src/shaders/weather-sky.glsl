// Weather Engine: the sky over the valley, played by vizard's Custom GLSL scene.
// knob1 world (0 meadow day, 0.5 mesa sunset, 1 alpine), knob2 wind (0.5 calm, 0 west gale, 1 east gale),
// knob3 rain, knob4 fog, knob5 lightning flash, knob6 flash x, knob7 storminess, knob8 thunder rumble.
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
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}
vec3 world3(vec3 a, vec3 b, vec3 c, float w) { return w < 0.5 ? mix(a, b, w * 2.0) : mix(b, c, (w - 0.5) * 2.0); }
float bayer2(vec2 p) {
  vec2 q = mod(p, 2.0);
  return q.x < 0.5 ? (q.y < 0.5 ? 0.0 : 0.75) : (q.y < 0.5 ? 0.5 : 0.25);
}

void main() {
  vec2 px = floor(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / u_res;
  float aspect = u_res.x / u_res.y;
  float w = u_knob1;
  float wind = (u_knob2 - 0.5) * 2.0;
  float storm = u_knob7;
  float flash = u_knob5;

  vec3 clearTop = world3(vec3(0.24, 0.48, 0.80), vec3(0.20, 0.13, 0.38), vec3(0.42, 0.55, 0.76), w);
  vec3 clearLow = world3(vec3(0.70, 0.86, 0.97), vec3(0.98, 0.60, 0.34), vec3(0.86, 0.91, 0.97), w);
  vec3 stormTop = world3(vec3(0.10, 0.12, 0.17), vec3(0.14, 0.08, 0.14), vec3(0.30, 0.33, 0.40), w);
  vec3 stormLow = world3(vec3(0.27, 0.31, 0.36), vec3(0.42, 0.24, 0.22), vec3(0.58, 0.62, 0.70), w);
  vec3 col = mix(mix(clearLow, clearTop, uv.y), mix(stormLow, stormTop, uv.y), storm);

  // Sun (or a hazy disc), only through thin cloud.
  vec2 sd = (uv - vec2(0.76, 0.72 - w * 0.18)) * vec2(aspect, 1.0);
  float sun = smoothstep(0.075, 0.068, length(sd));
  col = mix(col, world3(vec3(1.0, 0.97, 0.86), vec3(1.0, 0.78, 0.45), vec3(1.0, 1.0, 0.97), w), sun * (1.0 - storm) * 0.95);
  col += vec3(1.0, 0.85, 0.6) * 0.12 * smoothstep(0.5, 0.0, length(sd)) * (1.0 - storm);

  // A rainbow once the storm has cleared (not in the alpine haze).
  float rb = length((uv - vec2(0.28, -0.25)) * vec2(aspect * 0.55, 1.0));
  float arc = (rb - 0.78) / 0.09;
  if (arc > 0.0 && arc < 1.0) {
    vec3 bow = clamp(abs(fract(arc * 0.85 + vec3(0.0, 0.33, 0.67)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
    col = mix(col, bow, smoothstep(0.18, 0.0, storm) * 0.32 * smoothstep(0.25, 0.5, uv.y + 0.15) * (1.0 - smoothstep(0.7, 1.0, w)));
  }

  // Clouds: two layers driven by the wind; cover thickens with the storm.
  vec2 cp = vec2(uv.x * aspect, uv.y) * vec2(2.2, 4.0);
  float drift = u_time * (0.03 + abs(wind) * 0.22) * sign(wind + 0.0001);
  float c1 = fbm(cp + vec2(drift, 0.0));
  float c2 = fbm(cp * 1.7 + vec2(drift * 1.6 + 3.0, 1.7));
  float cover = mix(0.62, 0.30, storm);
  float dens = smoothstep(cover, cover + 0.18, c1 * 0.7 + c2 * 0.3) * smoothstep(0.25, 0.55, uv.y);
  vec3 cloudCol = mix(world3(vec3(0.97, 0.98, 1.0), vec3(1.0, 0.80, 0.68), vec3(0.95, 0.97, 1.0), w), vec3(0.22, 0.24, 0.29), storm);
  float under = smoothstep(0.0, 0.3, c2 - c1 + 0.1);
  cloudCol *= 0.8 + 0.25 * under;
  // Lightning lights the cloud base from inside; thunder warms the low cloud.
  float fx = abs(uv.x - u_knob6) * aspect;
  cloudCol += vec3(0.85, 0.88, 1.0) * flash * (exp(-fx * 3.0) * 1.4 + 0.35);
  cloudCol += vec3(0.30, 0.20, 0.30) * u_knob8 * (1.0 - uv.y);
  col = mix(col, cloudCol, dens);
  col += vec3(0.75, 0.80, 1.0) * flash * 0.22;

  // Fog: a band low in the valley that the wind pushes along.
  float fogN = fbm(vec2(uv.x * 3.0 + u_time * wind * 0.08, uv.y * 6.0 + u_time * 0.02));
  float fogBand = smoothstep(0.62, 0.25, uv.y) * u_knob4 * (0.55 + 0.6 * fogN);
  col = mix(col, mix(stormLow, clearLow, 0.5) * 1.1, clamp(fogBand, 0.0, 0.85));

  // Rain (or snow in the alpine world), slanted by the wind.
  float rain = u_knob3;
  if (w < 0.75) {
    vec2 q = px;
    q.x += q.y * wind * 0.55 + u_time * wind * 60.0;
    float colId = floor(q.x / 2.0);
    float y = q.y + u_time * (150.0 + hash(vec2(colId, 9.0)) * 70.0);
    float cell = floor(y / 26.0);
    float seg = fract(y / 26.0);
    float drop = step(hash(vec2(colId, cell)), rain * 0.55) * step(seg, 0.22 + rain * 0.12);
    col = mix(col, vec3(0.78, 0.84, 0.95), drop * 0.45);
  } else {
    vec2 q = px + vec2(u_time * wind * 25.0 + sin(px.y * 0.07 + u_time) * 3.0, u_time * 20.0);
    vec2 cellF = floor(q / 5.0);
    float flake = step(hash(cellF), rain * 0.35) * step(length(mod(q, 5.0) - 2.0), 0.8);
    col = mix(col, vec3(1.0), flake * 0.9);
  }

  col = floor(col * 22.0 + bayer2(px)) / 22.0;
  gl_FragColor = vec4(col, 1.0);
}
