// Clockwork Orchestra: the workshop wall with turning gears, and an oscilloscope with one beam per felucca part,
// played by vizard's Custom GLSL scene. Beams are driven from exact note events, not from the mix.
// knob1..4 envelopes of drum, bass, keys, horn; knob5 world (0 brass, 0.5 porcelain, 1 midnight);
// knob6 position in the bar (the gears tick with it); knob7 the visitor's pins; knob8 glow.
precision highp float;
uniform vec2 u_res;
uniform float u_time;
uniform float u_rms;
uniform float u_beat;
uniform float u_bands[16];
uniform float u_knob1, u_knob2, u_knob3, u_knob4;
uniform float u_knob5, u_knob6, u_knob7, u_knob8;

const float PI = 3.14159265;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 world3(vec3 a, vec3 b, vec3 c, float w) { return w < 0.5 ? mix(a, b, w * 2.0) : mix(b, c, (w - 0.5) * 2.0); }
float bayer2(vec2 p) {
  vec2 q = mod(p, 2.0);
  return q.x < 0.5 ? (q.y < 0.5 ? 0.0 : 0.75) : (q.y < 0.5 ? 0.5 : 0.25);
}

// A gear silhouette: 1 inside, 0 outside, with a hub hole.
float gear(vec2 p, float r, float teeth, float angle) {
  float a = atan(p.y, p.x) + angle;
  float d = length(p);
  float tooth = step(0.0, sin(a * teeth)) * 0.14 * r;
  float body = step(d, r + tooth);
  float hole = step(d, r * 0.28);
  // Three spokes between hub and rim; the rest of the disc is open.
  float web = step(abs(sin(a * 1.5)), 0.22) + step(r * 0.8, d) + step(d, r * 0.4);
  return body * (1.0 - hole) * min(web, 1.0);
}

float band4(int lo) {
  float s = 0.0;
  for (int i = 0; i < 16; i++) if (i >= lo && i < lo + 4) s += u_bands[i];
  return s * 0.25;
}

void main() {
  vec2 px = floor(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / u_res;
  float aspect = u_res.x / u_res.y;
  vec2 p = vec2(uv.x * aspect, uv.y);
  float w = u_knob5;
  vec3 wall = world3(vec3(0.20, 0.12, 0.07), vec3(0.78, 0.84, 0.90), vec3(0.05, 0.05, 0.14), w);
  vec3 wallLo = world3(vec3(0.11, 0.06, 0.03), vec3(0.58, 0.66, 0.76), vec3(0.02, 0.02, 0.07), w);
  vec3 gearC = world3(vec3(0.42, 0.28, 0.10), vec3(0.62, 0.70, 0.80), vec3(0.16, 0.12, 0.34), w);
  vec3 col = mix(wallLo, wall, uv.y);
  // Wallpaper stripes, faint.
  col *= 0.94 + 0.06 * step(0.5, fract(uv.x * 24.0));

  // Gears tick once per step: the bar position is quantized to sixteenths.
  float tickA = floor(u_knob6 * 16.0) / 16.0 * 2.0 * PI / 3.0;
  float g = 0.0;
  g = max(g, gear(p - vec2(0.18 * aspect, 0.58), 0.22, 12.0, tickA));
  g = max(g, gear(p - vec2(0.43 * aspect, 0.40), 0.12, 8.0, -tickA * 1.5 + 0.2));
  g = max(g, gear(p - vec2(0.84 * aspect, 0.62), 0.26, 14.0, -tickA * 0.86));
  g = max(g, gear(p - vec2(0.66 * aspect, 0.30), 0.09, 6.0, tickA * 2.0));
  col = mix(col, gearC * (0.85 + 0.25 * u_beat), g * 0.75);

  // The oscilloscope: a glass window at the top of the wall.
  vec2 lo = vec2(0.14, 0.70), hi = vec2(0.86, 0.96);
  if (uv.x > lo.x && uv.x < hi.x && uv.y > lo.y && uv.y < hi.y) {
    vec2 s = (uv - lo) / (hi - lo);
    vec3 glass = world3(vec3(0.03, 0.06, 0.04), vec3(0.08, 0.10, 0.14), vec3(0.01, 0.01, 0.04), w);
    col = glass;
    // graticule
    col += vec3(0.08, 0.14, 0.10) * (step(fract(s.x * 10.0), 0.03) + step(fract(s.y * 5.0), 0.05)) * 0.6;
    float glow = 0.006 + u_knob8 * 0.02;
    for (int i = 0; i < 5; i++) {
      float fi = float(i);
      float lane = 0.12 + fi * 0.19;
      float e = 0.0;
      if (i == 0) e = u_knob1; else if (i == 1) e = u_knob2; else if (i == 2) e = u_knob3; else if (i == 3) e = u_knob4; else e = u_knob7;
      float energy = i == 0 ? band4(12) : i == 1 ? band4(0) : i == 2 ? band4(6) : i == 3 ? band4(3) : u_rms;
      float freq = 9.0 + fi * 7.0;
      float wave = sin(s.x * freq * PI + u_time * (3.0 + fi)) * (0.35 + energy) + 0.3 * sin(s.x * freq * 2.7 * PI - u_time * 5.0);
      float y = lane + wave * e * 0.085;
      float d = abs(s.y - y);
      vec3 beam = i == 0 ? vec3(1.0, 0.45, 0.35) : i == 1 ? vec3(0.45, 0.65, 1.0) : i == 2 ? vec3(0.45, 1.0, 0.6) : i == 3 ? vec3(0.8, 0.55, 1.0) : vec3(1.0, 0.85, 0.35);
      col += beam * (smoothstep(glow * 2.5, 0.0, d) * (0.25 + e * 1.1) + smoothstep(glow * 9.0, 0.0, d) * e * 0.35);
    }
  }
  // Window frame.
  vec2 fr = abs(uv - (lo + hi) * 0.5) - (hi - lo) * 0.5;
  float frame = step(max(fr.x, fr.y), 0.012) * step(0.0, max(fr.x, fr.y));
  col = mix(col, gearC * 1.25, frame);

  col = floor(col * 22.0 + bayer2(px)) / 22.0;
  gl_FragColor = vec4(col, 1.0);
}
