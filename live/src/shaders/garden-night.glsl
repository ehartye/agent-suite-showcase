// Night Garden: the sky, the far hedge and the ground mist, played by vizard's Custom GLSL scene.
// knob1 world (0 moon garden, 0.5 dawn garden, 1 glow cave); knob2 mist swell (the band's bed);
// knob3..8 three firefly halos (x, y each, 0 = none).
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
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.07; a *= 0.5; }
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
  float high = (u_bands[11] + u_bands[12] + u_bands[13] + u_bands[14]) * 0.25;

  vec3 top = world3(vec3(0.02, 0.03, 0.09), vec3(0.16, 0.12, 0.30), vec3(0.01, 0.04, 0.05), w);
  vec3 low = world3(vec3(0.07, 0.12, 0.24), vec3(0.96, 0.58, 0.48), vec3(0.03, 0.10, 0.11), w);
  vec3 col = mix(low, top, pow(uv.y, 0.8));

  // Moon garden: stars and the moon. Dawn: the sun's glow at the horizon. Cave: glowing specks on rock.
  vec2 cell = floor(px / 3.0);
  float h = hash(cell);
  vec2 sub = mod(px, 3.0);
  float starOk = step(0.975, h) * step(abs(sub.x - 1.0), 0.1) * step(abs(sub.y - 1.0), 0.1) * step(0.45, uv.y);
  float twinkle = 0.5 + 0.5 * sin(u_time * (1.0 + h * 3.0) + h * 50.0);
  vec3 starC = world3(vec3(0.9, 0.92, 1.0), vec3(1.0, 0.9, 0.8), vec3(0.4, 1.0, 0.85), w);
  col += starC * starOk * (0.3 + 0.7 * twinkle * (0.4 + high * 1.5)) * (1.0 - 0.7 * step(0.25, w) * step(w, 0.75));
  vec2 md = (uv - vec2(0.80, 0.80)) * vec2(aspect, 1.0);
  col = mix(col, vec3(0.94, 0.95, 1.0), smoothstep(0.06, 0.054, length(md)) * (1.0 - smoothstep(0.0, 0.4, w)));
  col += vec3(0.5, 0.6, 1.0) * 0.08 * smoothstep(0.35, 0.0, length(md)) * (1.0 - smoothstep(0.0, 0.4, w));
  col += vec3(1.0, 0.6, 0.35) * 0.35 * smoothstep(0.55, 0.0, length((uv - vec2(0.3, 0.32)) * vec2(aspect * 0.6, 1.4))) * (1.0 - abs(w - 0.5) * 2.0);
  float rock = fbm(uv * vec2(aspect * 4.0, 4.0));
  col = mix(col, vec3(0.03, 0.06, 0.07) + vec3(0.1, 0.4, 0.36) * step(0.78, fbm(uv * 26.0 + 3.0)) * (0.6 + 0.4 * sin(u_time + rock * 20.0)), smoothstep(0.6, 1.0, w) * smoothstep(0.35, 0.6, uv.y) * 0.9);

  // The far hedge: a soft silhouette line with a few topiary bumps.
  float hedge = 0.40 + 0.03 * sin(uv.x * aspect * 9.0) + 0.05 * pow(max(0.0, sin(uv.x * aspect * 3.1 + 1.0)), 6.0) + 0.012 * noise(vec2(uv.x * 80.0, 0.0));
  vec3 hedgeC = world3(vec3(0.03, 0.06, 0.08), vec3(0.18, 0.12, 0.18), vec3(0.02, 0.07, 0.07), w);
  col = mix(col, hedgeC, step(uv.y, hedge));

  // Ground mist that breathes with the band's bed and the overall loudness.
  float mistN = fbm(vec2(uv.x * 3.0 + u_time * 0.04, uv.y * 7.0 - u_time * 0.03));
  vec3 mistC = world3(vec3(0.45, 0.55, 0.85), vec3(1.0, 0.75, 0.70), vec3(0.30, 0.95, 0.80), w);
  float mist = smoothstep(0.42, 0.12, uv.y) * (0.15 + 0.55 * u_knob2 + u_rms * 0.6) * (0.5 + mistN);
  col = mix(col, mistC, clamp(mist * 0.45, 0.0, 0.6));

  // The garden bed: tilled soil with furrows, and a grass edge where it meets the lawn.
  float bedTop = 0.115 + 0.006 * sin(uv.x * 90.0);
  vec3 soil = world3(vec3(0.16, 0.10, 0.07), vec3(0.30, 0.18, 0.14), vec3(0.06, 0.10, 0.09), w);
  if (uv.y < bedTop) {
    float furrow = step(0.5, fract(uv.y * 34.0 + 0.3 * sin(uv.x * 12.0)));
    col = soil * (0.75 + 0.25 * furrow) * (0.7 + 0.3 * uv.y / bedTop);
    col += soil * 0.4 * step(0.93, hash(floor(px / 2.0)));
  } else if (uv.y < bedTop + 0.02) {
    float blade = step(0.45, hash(vec2(px.x, 1.0))) * step(uv.y, bedTop + 0.02 * hash(vec2(px.x, 2.0)));
    col = mix(col, world3(vec3(0.12, 0.28, 0.16), vec3(0.30, 0.36, 0.20), vec3(0.10, 0.40, 0.32), w), blade);
  }

  // Firefly halos.
  for (int i = 0; i < 3; i++) {
    vec2 f = i == 0 ? vec2(u_knob3, u_knob4) : i == 1 ? vec2(u_knob5, u_knob6) : vec2(u_knob7, u_knob8);
    if (f.x + f.y > 0.001) {
      float d = length((uv - f) * vec2(aspect, 1.0));
      col += world3(vec3(0.9, 1.0, 0.45), vec3(1.0, 0.85, 0.4), vec3(0.4, 1.0, 0.8), w) * (smoothstep(0.12, 0.0, d) * 0.22 + smoothstep(0.03, 0.0, d) * 0.3);
    }
  }

  col = floor(col * 22.0 + bayer2(px)) / 22.0;
  gl_FragColor = vec4(col, 1.0);
}
