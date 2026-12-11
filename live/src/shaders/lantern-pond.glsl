// Lantern Choir: night sky and pond, played by vizard's Custom GLSL scene.
// knob1 world (0 harbor night, 0.5 festival dusk, 1 first snow; between values crossfade)
// knob2 mist; knob3..5 ripple A (x, y within the water, age/2.55 s); knob6..8 ripple B.
precision highp float;
uniform vec2 u_res;
uniform float u_time;
uniform float u_rms;
uniform float u_beat;
uniform float u_bands[16];
uniform float u_knob1, u_knob2, u_knob3, u_knob4;
uniform float u_knob5, u_knob6, u_knob7, u_knob8;

const float HORIZON = 0.46;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 world3(vec3 a, vec3 b, vec3 c, float w) { return w < 0.5 ? mix(a, b, w * 2.0) : mix(b, c, (w - 0.5) * 2.0); }

float bayer4(vec2 p) {
  vec2 q = mod(p, 4.0);
  float i = q.x + q.y * 4.0;
  // 4x4 ordered dither, unrolled for GLSL ES 1.0
  float m = 0.0;
  if (i < 0.5) m = 0.0; else if (i < 1.5) m = 8.0; else if (i < 2.5) m = 2.0; else if (i < 3.5) m = 10.0;
  else if (i < 4.5) m = 12.0; else if (i < 5.5) m = 4.0; else if (i < 6.5) m = 14.0; else if (i < 7.5) m = 6.0;
  else if (i < 8.5) m = 3.0; else if (i < 9.5) m = 11.0; else if (i < 10.5) m = 1.0; else if (i < 11.5) m = 9.0;
  else if (i < 12.5) m = 15.0; else if (i < 13.5) m = 7.0; else if (i < 14.5) m = 13.0; else m = 5.0;
  return m / 16.0;
}

void main() {
  vec2 px = floor(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / u_res;
  float aspect = u_res.x / u_res.y;
  float w = u_knob1;
  float low = (u_bands[0] + u_bands[1] + u_bands[2]) / 3.0;
  float high = (u_bands[10] + u_bands[11] + u_bands[12] + u_bands[13]) * 0.25;

  vec3 skyTop = world3(vec3(0.02, 0.03, 0.10), vec3(0.09, 0.03, 0.13), vec3(0.12, 0.14, 0.24), w);
  vec3 skyLow = world3(vec3(0.08, 0.15, 0.28), vec3(0.62, 0.22, 0.26), vec3(0.46, 0.50, 0.62), w);
  vec3 glowC = world3(vec3(0.28, 0.90, 0.72), vec3(1.00, 0.62, 0.26), vec3(0.78, 0.88, 1.00), w);
  vec3 moonC = world3(vec3(0.96, 0.92, 0.78), vec3(1.00, 0.78, 0.52), vec3(0.97, 0.98, 1.00), w);
  vec3 col;

  if (uv.y > HORIZON) {
    float t = (uv.y - HORIZON) / (1.0 - HORIZON);
    col = mix(skyLow, skyTop, pow(t, 0.65));
    // Aurora ribbon that breathes with the band's loudness.
    float rib = sin(uv.x * 5.0 + u_time * 0.12 + sin(uv.x * 11.0 - u_time * 0.25) * 0.7);
    float ribbon = exp(-pow((t - 0.58 - rib * 0.09) * 8.0, 2.0));
    float curtain = 0.6 + 0.4 * sin(uv.x * 60.0 + u_time * 0.8 + rib * 3.0);
    col += glowC * ribbon * curtain * (0.05 + u_rms * 1.4) * (1.0 - 0.5 * step(0.25, w) * step(w, 0.75));
    // Stars, brighter with the high bands.
    vec2 cell = floor(px / 3.0);
    vec2 sub = mod(px, 3.0);
    float h = hash(cell);
    if (h > 0.972 && sub.x == floor(hash(cell + 7.0) * 3.0) && sub.y == floor(hash(cell + 3.0) * 3.0)) {
      float tw = 0.5 + 0.5 * sin(u_time * (0.8 + h * 4.0) + h * 40.0);
      col += vec3(0.85, 0.88, 1.0) * (0.25 + 0.75 * tw * (0.35 + high * 1.8)) * smoothstep(0.05, 0.35, t);
    }
    // Moon and its halo.
    vec2 d = (uv - vec2(0.78, 0.80)) * vec2(aspect, 1.0);
    float md = length(d);
    col = mix(col, moonC, step(md, 0.052));
    col += glowC * 0.07 * smoothstep(0.28, 0.0, md) * (1.0 + u_beat * 0.6);
    col = mix(col, skyLow * 1.15 + 0.04, u_knob2 * exp(-t * 5.0) * 0.85);
  } else {
    float t = (HORIZON - uv.y) / HORIZON;
    vec3 deep = world3(vec3(0.01, 0.03, 0.08), vec3(0.07, 0.03, 0.08), vec3(0.08, 0.10, 0.17), w);
    col = mix(skyLow * 0.55, deep, pow(t, 0.45));
    // Horizontal glints: bands that widen toward the viewer, each a row of drifting dashes.
    float persp = 1.0 / (t + 0.06);
    float bandIdx = floor(persp * 3.0);
    float inBand = fract(persp * 3.0);
    float dash = sin(uv.x * (70.0 / (1.0 + t * 4.0)) + hash(vec2(bandIdx, 1.0)) * 6.28 + u_time * (0.4 + hash(vec2(bandIdx, 2.0)) * 0.8));
    float glint = step(0.9 - low * 0.35 - u_beat * 0.1, dash) * step(inBand, 0.22);
    col += glowC * glint * 0.16 * (1.0 - t * 0.4);
    // The moon's broken column of light on the water.
    float row = floor(uv.y * u_res.y);
    float shimmer = step(0.55, sin(persp * 8.0 - u_time * 2.0 + hash(vec2(row, 3.0)) * 6.0));
    col += moonC * shimmer * smoothstep(0.045, 0.0, abs(uv.x - 0.78) - t * 0.035) * 0.32;
    // Two ripple rings, squashed by perspective.
    for (int i = 0; i < 2; i++) {
      vec3 r = i == 0 ? vec3(u_knob3, u_knob4, u_knob5) : vec3(u_knob6, u_knob7, u_knob8);
      float age = r.z * 2.55;
      if (age > 0.01 && age < 2.5) {
        vec2 dd = (uv - vec2(r.x, r.y * HORIZON)) * vec2(aspect, 3.4);
        float dist = length(dd);
        float rad = age * 0.2;
        float ring = smoothstep(0.014, 0.0, abs(dist - rad)) + 0.55 * smoothstep(0.01, 0.0, abs(dist - rad * 0.62));
        col += glowC * ring * pow(1.0 - age / 2.5, 1.5) * 0.95;
      }
    }
    col = mix(col, skyLow * 0.8, u_knob2 * exp(-t * 4.0) * 0.75);
  }
  // A small palette: quantize with an ordered dither so gradients read as pixel art.
  col = floor(col * 20.0 + bayer4(px)) / 20.0;
  gl_FragColor = vec4(col, 1.0);
}
