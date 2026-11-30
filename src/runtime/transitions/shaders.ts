/** GLSL bodies for glide's own transitions (not in `@vfx-js/transitions`). */

/** Fade the old slide out fully, then fade the new one in. */
export const FADE = `
vec4 transition(vec2 uv, float t) {
  return t < 0.5 ? readFrom(uv) * (1.0 - 2.0 * t) : readTo(uv) * (2.0 * t - 1.0);
}
`;

/**
 * Both slides keep zooming in toward `center` (uv, y up) while they crossfade:
 * the old one grows from 1x to `zoom`, the new one from 1/`zoom` to 1x.
 * A radial blur with RGB split peaks halfway.
 * With `mirror`, the new slide repeats as its mirror image around itself instead of leaving gaps.
 */
export const ZOOM_IN = `
uniform vec2 center;
uniform float zoom;
uniform float mirror;
const float TAPS = 16.0;

float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

vec4 read(vec2 p, bool to) {
  if (!to) return readFrom(p);
  return readTo(mirror > 0.5 ? 1.0 - abs(1.0 - mod(p, 2.0)) : p);
}

// Radial blur toward \`center\` of a slide drawn at scale s.
vec4 zoomRead(vec2 uv, float s, float blur, float jitter, bool to) {
  vec2 d = (uv - center) / s;
  vec4 c = vec4(0.0);
  for (float n = 0.0; n < TAPS; n += 1.0) {
    float i = n + jitter;
    vec4 r = read(d * (1.0 - blur * i * 0.02) + center, to);
    vec4 g = read(d * (1.0 - blur * i * 0.03) + center, to);
    vec4 b = read(d * (1.0 - blur * i * 0.04) + center, to);
    c += vec4(r.r, g.g, b.b, (r.a + g.a + b.a) / 3.0);
  }
  return c / TAPS;
}

vec4 transition(vec2 uv, float t) {
  float blur = sin(t * 3.141593);
  float jitter = ign(gl_FragCoord.xy);
  vec4 from = zoomRead(uv, pow(zoom, t), blur, jitter, false);
  vec4 to = zoomRead(uv, pow(zoom, t - 1.0), blur, jitter, true);
  return mix(from, to, t);
}
`;
