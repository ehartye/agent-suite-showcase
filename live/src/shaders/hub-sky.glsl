// The hub's masthead sky, rendered live by vizard with no audio: a dusk horizon with five drifting glows, one per
// piece in its accent colour. knob1..5 how lit each piece is (the one you point at brightens); knob6 pointer x.
precision highp float;
uniform vec2 u_res;
uniform float u_time;
uniform float u_rms;
uniform float u_beat;
uniform float u_bands[16];
uniform float u_knob1, u_knob2, u_knob3, u_knob4;
uniform float u_knob5, u_knob6, u_knob7, u_knob8;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float bayer2(vec2 p) {
  vec2 q = mod(p, 2.0);
  return q.x < 0.5 ? (q.y < 0.5 ? 0.0 : 0.75) : (q.y < 0.5 ? 0.5 : 0.25);
}

void main() {
  vec2 px = floor(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / u_res;
  float aspect = u_res.x / u_res.y;
  vec3 col = mix(vec3(0.13, 0.09, 0.20), vec3(0.035, 0.04, 0.10), pow(uv.y, 0.7));
  vec2 cell = floor(px / 3.0);
  float h = hash(cell);
  vec2 sub = mod(px, 3.0);
  col += vec3(0.85, 0.88, 1.0) * step(0.972, h) * step(abs(sub.x - 1.0), 0.1) * step(abs(sub.y - 1.0), 0.1)
    * (0.35 + 0.65 * (0.5 + 0.5 * sin(u_time * (0.7 + h * 3.0) + h * 40.0))) * smoothstep(0.2, 0.6, uv.y);

  vec3 accents[5];
  accents[0] = vec3(0.96, 0.66, 0.23);
  accents[1] = vec3(0.56, 0.83, 1.00);
  accents[2] = vec3(0.91, 0.75, 0.38);
  accents[3] = vec3(0.78, 0.94, 0.44);
  accents[4] = vec3(0.66, 0.61, 1.00);
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float lit = i == 0 ? u_knob1 : i == 1 ? u_knob2 : i == 2 ? u_knob3 : i == 3 ? u_knob4 : u_knob5;
    vec2 c = vec2(0.18 + fi * 0.16 + 0.03 * sin(u_time * 0.21 + fi * 2.0), 0.30 + 0.05 * sin(u_time * 0.17 + fi * 1.3));
    float d = length((uv - c) * vec2(aspect, 1.0));
    vec3 a = accents[0];
    if (i == 1) a = accents[1]; else if (i == 2) a = accents[2]; else if (i == 3) a = accents[3]; else if (i == 4) a = accents[4];
    col += a * (smoothstep(0.42, 0.0, d) * (0.10 + 0.30 * lit) + smoothstep(0.03, 0.0, d) * (0.4 + 0.6 * lit));
  }
  // A low horizon line of hills, with the pointer's light along it.
  float hill = 0.16 + 0.025 * sin(uv.x * aspect * 5.0 + 1.0) + 0.015 * sin(uv.x * aspect * 13.0);
  if (uv.y < hill) col = vec3(0.03, 0.03, 0.07) + vec3(0.10, 0.08, 0.12) * smoothstep(0.25, 0.0, abs(uv.x - u_knob6)) * step(hill - 0.012, uv.y);
  col = floor(col * 20.0 + bayer2(px)) / 20.0;
  gl_FragColor = vec4(col, 1.0);
}
