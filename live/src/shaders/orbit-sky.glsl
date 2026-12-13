// Orbit Song: the space backdrop (nebula, stars, sun glow), played by vizard's Custom GLSL scene.
// knob1 world (0 blue nebula, 0.5 red giant, 1 binary suns; between values crossfade)
// knob2 sun swell (the visitor's comets singing); knob3..5 comet-pass flare (x, y with y up, age/1.6 s; 0 = none)
// knob6 star burst (the band's beacon); knob7 companion sun's orbit angle (binary world); knob8 nebula swell (the drift pad).
// The piece compiles it with STILL 1 under reduced motion: no flare ring, no nebula drift, no twinkle.
#define STILL 0
precision highp float;
uniform vec2 u_res;
uniform float u_time;
uniform float u_rms;
uniform float u_beat;
uniform float u_bands[16];
uniform float u_knob1, u_knob2, u_knob3, u_knob4;
uniform float u_knob5, u_knob6, u_knob7, u_knob8;

// The stage is 320x180; the sun sits at its centre, stage (160, 90) (matches the piece).
const vec2 STAGE = vec2(320.0, 180.0);
const vec2 SUN = vec2(160.0, 90.0);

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
  vec2 uv = gl_FragCoord.xy / u_res;
  vec2 sp = uv * STAGE;
  vec2 px = floor(sp);
  float w = u_knob1;
  float giant = clamp(1.0 - abs(w - 0.5) * 2.0, 0.0, 1.0);
  float binary = smoothstep(0.5, 1.0, w);
  float high = (u_bands[10] + u_bands[11] + u_bands[12] + u_bands[13]) * 0.25;

  // Each world owns the whole sky: navy and cyan, crimson and ember, deep teal and gold.
  vec3 top = world3(vec3(0.02, 0.04, 0.15), vec3(0.17, 0.02, 0.03), vec3(0.01, 0.11, 0.09), w);
  vec3 low = world3(vec3(0.06, 0.09, 0.27), vec3(0.32, 0.06, 0.04), vec3(0.04, 0.21, 0.15), w);
  vec3 col = mix(low, top, uv.y);

  // Nebula: one domain-warped cloud field in two colours, slowly drifting, swelling with the drift pad.
#if STILL
  vec2 q = sp * 0.011;
#else
  vec2 q = sp * 0.011 + vec2(u_time * 0.006, 0.0);
#endif
  float n = fbm(q);
  float n2 = fbm(q * 1.9 + vec2(n * 2.2, -n * 1.4) + 7.3);
  vec3 cloudA = world3(vec3(0.12, 0.34, 0.78), vec3(0.80, 0.24, 0.07), vec3(0.66, 0.52, 0.12), w);
  vec3 cloudB = world3(vec3(0.44, 0.16, 0.66), vec3(0.48, 0.05, 0.14), vec3(0.07, 0.56, 0.48), w);
  float swell = 0.85 + 0.45 * u_knob8;
  col = mix(col, cloudA, smoothstep(0.38, 0.82, n) * 0.55 * swell);
  col += cloudB * smoothstep(0.48, 0.86, n2) * 0.32 * swell;
  col *= 0.78 + 0.32 * n2;

  // Stars on a 4 px grid, a few hashed per cell; the band's beacon makes them flare.
  vec2 cell = floor(px / 4.0);
  vec2 sub = mod(px, 4.0);
  float h = hash(cell);
  if (h > 0.93 && sub.x == floor(hash(cell + 7.0) * 4.0) && sub.y == floor(hash(cell + 3.0) * 4.0)) {
#if STILL
    float tw = 0.5 + 0.5 * sin(h * 40.0);
#else
    float tw = 0.5 + 0.5 * sin(u_time * (0.6 + h * 2.5) + h * 40.0);
#endif
    vec3 starC = world3(vec3(0.80, 0.90, 1.00), vec3(1.00, 0.82, 0.66), vec3(1.00, 0.95, 0.70), w);
    col += starC * (0.25 + 0.55 * tw + u_knob6 * 0.9 + high * 0.8) * (1.0 - 0.6 * giant * smoothstep(80.0, 20.0, length(sp - SUN)));
  }

  // Sun glow. The binary pair circles its barycentre: the companion on knob7's angle, the primary opposite.
  vec2 off = vec2(cos(u_knob7 * 6.2832) * 30.0, -sin(u_knob7 * 6.2832) * 11.0);
  vec2 sunP = SUN - off * 0.18 * binary; // the piece's COMPANION.bary
  float d = length(sp - sunP);
  float swellSun = 1.0 + 0.7 * u_knob2 + 0.6 * u_rms;
  vec3 glowC = world3(vec3(0.45, 0.65, 1.00), vec3(1.00, 0.34, 0.10), vec3(1.00, 0.78, 0.32), w);
  float reach = mix(mix(24.0, 58.0, giant), 28.0, binary);
  col += glowC * (0.50 + 0.25 * giant) * exp(-d / reach) * swellSun;
  float dc = length(sp - (SUN + off));
  col += vec3(0.45, 1.00, 0.90) * 0.45 * exp(-dc / 13.0) * binary * swellSun;

  // A comet's pass: a flash where it slung past a planet, and a ring that runs out across the sky.
  if (u_knob5 > 0.003) {
    float age = u_knob5;
    float df = length(sp - vec2(u_knob3, u_knob4) * STAGE);
    float fade = 1.0 - age;
    vec3 flareC = world3(vec3(0.55, 0.90, 1.00), vec3(1.00, 0.76, 0.36), vec3(0.96, 0.96, 0.56), w);
    float flash = exp(-df * df / 900.0) * fade * fade * 0.9;
#if STILL
    float ring = 0.0;
#else
    float ring = smoothstep(6.0, 0.0, abs(df - (10.0 + age * 64.0))) * fade * 0.55;
#endif
    col += flareC * (flash + ring);
  }

  col = floor(clamp(col, 0.0, 1.0) * 20.0 + bayer4(px)) / 20.0;
  gl_FragColor = vec4(col, 1.0);
}
