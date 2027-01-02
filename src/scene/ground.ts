import * as THREE from 'three';
import { CONCRETE as POURED, FENCE, PLACES } from './concrete';
import { PLOTS } from './cover';
import { MIRRORS } from './film/mirror';
import { BEAMS, LIT, POINTS } from './light';
import { patch, world } from './materials';
import { soils } from './textures';

// What lies under the wheels: asphalt, concrete, stone, lawn, earth, gravel, beach. Colours are honest linear ones, so that any light falls on them as it does outside:
// dry asphalt reflects about 0.12 of it, wet 0.05, concrete 0.35 to 0.45, grass about 0.1 in green.

/** Scans with their heights, see tools/pack-ground.mjs. The numbers are the order of SOILS in textures.ts. */
const SOIL = /* glsl */ `
#define TARMAC 0
#define CONCRETE 1
#define PAVERS 2
#define TURF 3
#define EARTH 4
#define LEAVES 5
#define SHINGLE_ 6
#define LITTER 7
#define CHIPS 8
uniform sampler2DArray uSoilC, uSoilN; uniform vec3 uSoilMean[9]; uniform float uFine, uBlades, uBaseWet;
// Direct3D writes out every round of a loop whose start and end it knows. This start it does not know.
#define ZERO int(min(uFine, 0.))
/** How many metres a scan is wide. */
const float SPAN[9] = float[9](2., 3., 2., 1.4, 2.35, 2.14, 2.17, 2.3, 2.1);
struct Soil { vec3 rel; vec2 n; float r; float h; };
// What every function here needs to know about the point: the way to the eye, straight up from the ground, how far at moves to the next pixel, the distance. sShade: how much sun small bumps leave.
// gLean: how far whatever stands upright here leans the light towards the sun.
// gTurn: cosine and sine of the angle by which m is turned against the world.
vec3 gEye, gUp; vec2 gX, gY, gTurn = vec2(1., 0.); float gFar, sShade = 1., gLean = 0.;
vec2 along_(vec2 v) { return vec2(v.x * gTurn.x - v.y * gTurn.y, v.x * gTurn.y + v.y * gTurn.x); }
vec2 spin(vec2 p, float a) { float s = sin(a), c = cos(a); return vec2(p.x * c - p.y * s, p.x * s + p.y * c); }
/** One copy of a scan, turned and shifted by its number. */
vec3 copy_(int l, vec2 m, float i, out vec2 x, out vec2 y) {
  float a = i * 2.4; vec2 p = spin(m, a) / SPAN[l] + fract(vec2(.37, .71) * i), k = vec2(1., -1.); x = spin(gX, a) / SPAN[l] * k; y = spin(gY, a) / SPAN[l] * k; return vec3(p * k, float(l));
}
Soil one_(int l, vec2 m, float i) {
  vec2 x, y; vec3 uv = copy_(l, m, i, x, y); vec4 n = textureGrad(uSoilN, uv, x, y); return Soil(textureGrad(uSoilC, uv, x, y).rgb / uSoilMean[l], spin(n.xy * 2. - 1., -i * 2.4), n.z, n.a);
}
float copies_(int l, vec2 m) { return l == PAVERS ? 0. : vnoise(m * (.45 / SPAN[l]) + float(l) * 7.) * 9.; }
/** A scan that never repeats: everywhere lie two of many copies, and what stands out of one covers what lies low in the other.
 * deep: close to the eye its heights count, so many metres apart. The line of sight is followed down to where it meets the ground, and from there towards the sun. */
Soil soil(int l, vec2 m, float deep) {
  float near_ = deep > 0. ? uFine * (1. - smoothstep(7., 13., gFar)) : 0.;
  if (near_ > 0.) {
    float i = floor(copies_(l, m) + .5), up = max(dot(gEye, gUp), .1), t = 0., h = 0., t0 = 0., h0 = 1.; vec2 x, y, k = vec2(1., -1.) / SPAN[l], go = -along_((gEye - gUp * dot(gEye, gUp)).xz) / up * deep * near_;
    vec3 uv = copy_(l, m, i, x, y), way = vec3(spin(go, i * 2.4) * k, 0.);
    for (int j = ZERO; j < 7; j++) { t = float(j) / 6.; h = textureGrad(uSoilN, uv + way * t, x, y).a; if (h >= 1. - t) break; t0 = t; h0 = h; }
    float a = 1. - t0 - h0, b = h - 1. + t; t = mix(t0, t, clamp(a / (a + b + 1e-4), 0., 1.)); m += go * t; uv += way * t;
    float rise = max(uSun.y, .06) / max(length(uSun.xz), .05), far_ = min(deep / rise, .16) * .25, dark = 0.; way = vec3(spin(along_(normalize(uSun.xz + 1e-4)), i * 2.4) * k * far_, 0.); h = textureGrad(uSoilN, uv, x, y).a;
    for (int j = ZERO + 1; j < 5; j++) dark = max(dark, (textureGrad(uSoilN, uv + way * float(j), x, y).a - h) * deep - far_ * float(j) * rise);
    sShade *= 1. - .85 * near_ * smoothstep(0., deep * .3, dark);
  }
  float k = copies_(l, m), i = floor(k), f = k - i; Soil a = one_(l, m, f > .84 ? i + 1. : i);
  if (f >= .16 && f <= .84) { Soil b = one_(l, m, i + 1.); f = smoothstep(.42, .58, f + (b.h - a.h) * .25); a = Soil(mix(a.rel, b.rel, f), mix(a.n, b.n, f), mix(a.r, b.r, f), mix(a.h, b.h, f)); }
  return a;
}
/** skinOf and skinFree for a place inside a branch. dx and dy: how far m moves to the next pixel. Left to find that out itself, Direct3D works out every branch for every pixel. */
Skin skin_(int l, vec2 m, float size, vec2 dx, vec2 dy, bool free) {
  vec2 k = vec2(1., -1.) / size, uv = m * k, go = vec2(0.); dx *= k; dy *= k; float f = 0., i = 0.; if (free) { f = vnoise(uv * .55 + 7.) * 9.; i = floor(f); f = smoothstep(.25, .75, f - i); go = sin(vec2(3., 7.) * i); }
  vec4 n = textureGrad(uMatN, vec3(uv + go, float(l)), dx, dy); Skin s; s.raw = textureGrad(uMatC, vec3(uv + go, float(l)), dx, dy).rgb;
  if (f > 0.) { go = sin(vec2(3., 7.) * (i + 1.)); n = mix(n, textureGrad(uMatN, vec3(uv + go, float(l)), dx, dy), f); s.raw = mix(s.raw, textureGrad(uMatC, vec3(uv + go, float(l)), dx, dy).rgb, f); }
  s.rel = s.raw / uMean[l]; s.n = n.xy * 2. - 1.; s.r = n.z; return s;
}
/** A line on the ground, d metres from its middle and w wide to each side. e: half a pixel. What is thinner than that grows pale instead of flickering. */
float ink(float d, float w, float e) { return (1. - smoothstep(w - e, w + e, abs(d))) * min(1., w / e); }
/** vnoise, and which way it rises. */
float sloping_(vec2 p, out vec2 up) {
  vec2 i = floor(p), f = fract(p), g = f * f * (3. - 2. * f); float a = h21(i), b = h21(i + vec2(1, 0)), c = h21(i + vec2(0, 1)), d = h21(i + vec2(1, 1));
  up = 6. * f * (1. - f) * vec2(mix(b - a, d - c, g.y), mix(c - a, d - b, g.x)); return mix(mix(a, b, g.x), mix(c, d, g.x), g.y);
}
/** How level the ground is: 1 where water stands, 0 where it runs off. gPool: how much of a mirror the place is. gStream: how much water covers the kerbside. */
float gWet, gLevel = 1., gPool = 0., gStream = 0., gReflection = 1.;
/** Rain an hour ago. hold: how well the place keeps water, 0 to 1. x: a damp film, y: water that stands. */
vec2 rain(float wet, float hold) {
  if (gWet < .01) return vec2(0.);
  float l = hold * .55 + wet, dry = 1. - gWet * 1.35, deep = .93 - gWet * .5;
  float off = smoothstep(18., 80., gFar); // far away a pool is a thin bright line at most, and its edge is lost
  return vec2(smoothstep(dry - .13, dry + .13, l), smoothstep(deep - .03, deep + .05 + .12 * off, l) * smoothstep(0., .4, gLevel) * (1. - .5 * off));
}
/** Water darkens what soaks it up, and smooths it. */
void soak(vec2 w, float dark, inout vec3 c, inout vec2 slope, inout float rough) { c *= mix(1., dark, w.x) * mix(1., .72, w.y); slope *= 1. - .94 * w.y; rough = mix(mix(rough, .42, w.x * .85), .04, w.y); }
`;

const RUNOFF = /* glsl */ `
uniform vec2 uRunoff;
// One strand of noise at each corner. Turn about those corners, not the
// origin, so the threads stay together where the slope changes.
vec4 strands_(vec4 p) {
  vec4 f = fract(p), a = fract(floor(p) * .1031), b = fract((floor(p) + 1.) * .1031);
  a *= a + 33.33; b *= b + 33.33;
  return mix(fract(a * (a + a)), fract(b * (b + b)), f * f * (3. - 2. * f)) - .5;
}
vec3 wakes_(vec2 p, vec2 along, bool deep) {
  float bend = vnoise(p * 3.3) - .5;
  float grain = vnoise(p * 14. + bend) - .5;
  if (uFine < .5) return vec3(grain, bend, 0.);
  vec2 f = fract(p), w = smoothstep(0., 1., f);
  vec4 x = f.x - vec4(0., 1., 0., 1.), y = f.y - vec4(0., 0., 1., 1.);
  vec4 share = vec4(1. - w.x, w.x, 1. - w.x, w.x) * vec4(1. - w.yy, w.yy);
  vec4 seed = mod(dot(floor(p), vec2(47., 91.)) + vec4(0., 47., 91., 138.), 4096.);
  vec4 spacing = 22. + 16. * fract(seed * .357);
  float thread = dot(share, strands_(seed + (y * along.x - x * along.y) * spacing + 2.2 * bend + .45 * grain));
  float crest = dot(share, strands_(-seed + (x * along.x + y * along.y) * 14. + grain));
  float broken = deep ? vnoise(p * 78.) - .5 : 0.;
  return vec3(thread + .23 * broken, .35 * grain + .42 * bend + .29 * smoothstep(.27, .48, crest + .23 * grain) + .17 * broken,
              deep ? smoothstep(.42, .73, thread + .7 * broken) : 0.);
}
/** dx and dy: how far the place moves to the next pixel. gridX and gridY: the same for vGrid. */
void runoff_(vec3 dx, vec3 dy, vec2 gridX, vec2 gridY, vec2 at, float kind, float sub, bool stoneRoad, bool rill, bool channel, float big, inout vec2 water, inout vec3 c, inout vec2 slope, inout float rough) {
  bool gutter = kind == 0. && (sub == 2. || channel || rill), street = kind == 0. && sub > 0. && sub != 7. || stoneRoad;
  float half_ = vTint.g * 255. / 8., edge = gutter ? vGrid.y : half_ - abs(vGrid.y);
  vec2 to = vec2(0., gutter ? 1. : -sign(vGrid.y));
  if (rill) {
    float end_ = dot(vTint.rg, vec2(256., 1.)) * (255. / 64.);
    to = vec2(max(abs(vGrid.x) - end_, 0.) * sign(vGrid.x), vGrid.y); edge = length(to); to /= max(edge, 1e-6);
  }
  vec2 step_ = vec2(dot(to, gridX), dot(to, gridY));
  if (gFar >= 48. || gUp.y < .5 || !(kind < 1.5 || kind == 13. || kind == 14.)) return;
  float near_ = 1. - smoothstep(9., mix(22., 48., uFine), gFar), film = (1. - gLevel) * uRunoff.x * near_;
  float reach = uRunoff.y * near_ * float(gutter);
  if (film + reach < .001) return;
  vec4 n = noises(at.x * vec4(1.7, 6., .53, 2.4) + vec4(0., 0., 8., 0.), at.y * vec4(1.7, 6., .53, 2.4) + vec4(0., 0., 8., 0.)), m = noises(at.x * vec4(.72, .64, 0., 0.) + vec4(21., 13., 0., 0.), at.y * vec4(.72, .64, 0., 0.) + vec4(21., 13., 0., 0.));
  vec2 down = gUp.xz / max(.1, gUp.y), way = down / max(length(down), .001);
  float grade = 0., still = 0., width = 0., stream = 0.;
  vec2 along = vec2(0.);
  if (street) {
    // Follow a line at constant distance from the kerb, including its actual rise.
    vec3 tangent = dx * step_.y - dy * step_.x;
    along = tangent.xz / max(length(tangent.xz), 1e-8);
    vec2 across = vec2(along.y, -along.x) * sign(dx.x * dy.z - dx.z * dy.x);
    way = normalize(way + .34 * across * (gutter ? 1. : smoothstep(0., .8, half_ - edge)) + 1e-6);
    if (reach > 0.) {
      // The kerb steers the water, but turning across a hill doesn't make it level.
      grade = length(down);
      still = gLevel;
      float fall = dot(down, along);
      along = mix(way, along * sign(fall), smoothstep(0., .04, abs(fall)) * float(fall * tangent.y < 0.));
      float spread = .24 + .72 * vTint.b + .27 * still - .06 * smoothstep(.04, .32, grade);
      width = .04 + uRunoff.y * (min(spread, .76 + .3 * still) + .2 * (n.x - .5) + .07 * (n.y - .5));
      if (channel) {
        // Away from the kerb both banks wander. Flare over the corner streams.
        float end_ = min(vGrid.x, 1. - vGrid.x), corner = 1. - smoothstep(.03, .23, end_);
        float centre = .69 - .18 * corner + .32 * (n.z - .5) + .09 * (n.w - .5);
        float wide = mix(.67, 1.33, smoothstep(.15, .85, m.x));
        width *= .5 * mix(wide, 1.45, corner);
        reach *= smoothstep(0., .09, end_) * smoothstep(0., .22, min(edge, 1.4 - edge));
        edge = abs(edge - centre);
      }
      stream = 1. - smoothstep(width, width + .17, edge);
    }
  }
  if (film + stream * reach < .001) return;
  float detail = (1. - still * stream) * (1. - smoothstep(.012, channel ? .075 : .043, max(length(dx), length(dy))));
  vec3 wave = vec3(0.); vec2 axis = way;
  if (detail > .001) {
    float speed = min(1.05, .12 + 2.7 * length(down));
    float rush = (1. - still) * (.28 + 1.1 * min(grade * 3., 1.)) * (.72 + .66 * vTint.b) * (.55 + .45 * uRunoff.y);
    vec2 velocity = mix(way * speed, along * rush, stream);
    // Pick a new patch only while the other hides it. Keep the same ripple
    // strength in the overlap, where two unrelated patterns tend to cancel.
    vec2 clock = uTime * .8 + .24 * big + vec2(0., .5), phase = fract(clock) - .5;
    vec2 seed = fract(floor(clock) * vec2(.3727, .618) + vec2(.13, .79)) * 113.;
    float blend = smoothstep(0., .5, abs(phase.x));
    vec2 travel = velocity / .8; axis = normalize(velocity + 1e-6);
    for (int j = ZERO; j < 2; j++) wave += detail * (j == 0 ? 1. - blend : blend) * wakes_(at + seed[j] - travel * phase[j], axis, stream > 0.);
    wave.xy *= inversesqrt(blend * blend + (1. - blend) * (1. - blend));
  }
  float e = .09 + .6 * length(step_), rim = edge - width + .065 * wave.y;
  vec2 tilt = wave.x * vec2(-axis.y, axis.x) + .62 * wave.y * axis;
  if (channel) {
    // Only a thin mirror. Leave the paving and its paint to the road underneath.
    gStream = .8 * reach * (1. - smoothstep(-.18 - e, .14 + e, rim));
    float glint = smoothstep(-.06, .23, wave.y - dot(tilt, gEye.xz));
    c += normalize(uLow + 1e-5) * (.022 + .085 * glint);
    slope = .27 * tilt;
    rough = .13;
    return;
  }
  // Leave the grain under a moving sheet. Its long ripples catch the sky at a low angle.
  float depth = .72 * m.y + .28 * big + .28 * wave.x;
  float sheet = film * smoothstep(.12, .52, depth) * (kind == 1. ? .7 : 1.);
  float margin = reach * (1. - smoothstep(-e, .13 + e, rim));
  float cover_ = max(sheet, .86 * margin);
  float grazing = 1. - smoothstep(.05, .7, dot(gEye, gUp));
  slope = mix(slope, .42 * slope + .32 * tilt, cover_);
  rough = mix(rough, .32 + .1 * smoothstep(.04, .32, length(down)) + .1 * wave.x - .07 * grazing, cover_);
  c *= 1. - .18 * cover_;
  c += uLow * (.035 * grazing * sheet * smoothstep(-.28, .35, wave.x));
  gStream = reach * (1. - smoothstep(-e, e, rim));
  if (gStream > 0.) {
    water = max(water, vec2(gStream, still * gStream));
    slope = mix(slope, .36 * tilt, gStream);
    rough = mix(rough, mix(.17, .04, still), gStream);
    // A rill lies over the paving. Let the real joints show through it, as in a crossing.
    float deep = 1. - smoothstep(0., width + e, edge);
    float veil = (.42 + .34 * deep) * (1. - .16 * smoothstep(.45, .95, dot(gEye, gUp)));
    if (rill) gStream *= veil;
    else c = mix(c, vec3(.016, .019, .021), gStream * veil);
    float froth = smoothstep(.06, .22, grade) * (1. - .8 * smoothstep(.02, .18, edge));
    float glint = smoothstep(.05, .38, wave.y - dot(tilt, gEye.xz));
    c += (rill ? 1. : gStream) * (uLow * (.035 * grazing + .28 * glint) + vec3(.81, .9, 1.) * .4 * wave.z * froth);
  }
}
`;

/** Fallen leaves, blown together in heaps. */
const LEAVES = /* glsl */ `
/** Leaves cut out of a scan, each with a number: many says which part of them lies here. Two sizes, the larger ones maple. rgb and how surely there is one; dark: their shadow beside them. */
vec4 strewn(vec2 at, float many, out vec2 n, out float dark) {
  vec4 o = vec4(0.); n = vec2(0.); dark = 1.; many = min(many, 1.); if (many < .004) return o;
  float far_ = smoothstep(9., 26., gFar); vec2 k = vec2(1., -1.), sun = normalize(uSun.xz + 1e-4) * .016;
  for (int q = ZERO; q < 2; q++) {
    float size = SPAN[LEAVES] * (q == 0 ? 1.15 : 2.3), a = q == 0 ? .5 : 2.1; vec2 p = spin(at, a) / size + float(q) * .37, x = spin(gX, a) / size * k, y = spin(gY, a) / size * k; float own = h21(floor(p) + float(q) * 31.);
    vec4 N = textureGrad(uSoilN, vec3(p * k, float(LEAVES)), x, y); float on = smoothstep(.08, .2, N.a) * (1. - smoothstep(many - .012, many + .012, fract(N.b + own))); on = mix(on, .17 * many, far_);
    if (far_ < .9) { vec4 S = textureGrad(uSoilN, vec3((p + spin(sun, a) / size) * k, float(LEAVES)), x, y); dark *= 1. - .6 * (1. - far_) * smoothstep(.1, .3, S.a) * (1. - smoothstep(many - .012, many + .012, fract(S.b + own))); }
    if (on < .01) continue;
    vec3 c = mix(textureGrad(uSoilC, vec3(p * k, float(LEAVES)), x, y).rgb, uSoilMean[LEAVES], far_ * .7); c *= mix(vec3(.62, .6, .5), vec3(.85, .7, .5), own) * (.55 + .6 * N.a);
    o = vec4(mix(o.rgb, c, on), max(o.a, on)); n = mix(n, spin(N.xy * 2. - 1., -a), on);
  }
  return o;
}`;
/** What the lawn and the blades on it must agree about. */
export const GRASSY = /* glsl */ `
float hash_(vec2 p, vec2 q) { return dot(p.xyx, q.yxx); }
vec4 hashes_(vec4 x, vec4 y) {
  vec4 u = x + 33.33, v = y + 33.33, d = vec4(hash_(vec2(x.x, y.x), vec2(u.x, v.x)), hash_(vec2(x.y, y.y), vec2(u.y, v.y)), hash_(vec2(x.z, y.z), vec2(u.z, v.z)), hash_(vec2(x.w, y.w), vec2(u.w, v.w)));
  x += d; y += d; return fract((x + y) * x);
}
/** vnoise at four places at once, for little more than the price of one. Word for word as h21 does it, the dot too: its products are large, and another last bit turns an almost 1 into a 0. */
vec4 noises(vec4 x, vec4 y) {
  vec4 i = floor(x), j = floor(y), f = x - i, g = y - j, a = fract(i * .1031), b = fract((i + 1.) * .1031), c = fract(j * .1031), d = fract((j + 1.) * .1031);
  f *= f * (3. - 2. * f); g *= g * (3. - 2. * g); return mix(mix(hashes_(a, c), hashes_(b, c), f), mix(hashes_(a, d), hashes_(b, d), f), g);
}
/** The same as fbm. */
float clouds(vec2 p) { const vec4 k = vec4(1., 2.03, 4.1209, 8.365427), o = vec4(0., 17., 51.51, 121.5653); return dot(noises(p.x * k + o, p.y * k + o), vec4(.5, .25, .125, .0625)); }
uniform sampler2DArray uPlots; uniform vec4 uPlot[${PLOTS}];
/** How surely the ground is paved here and how light it is, from the aerial photo. x is -1 where nothing is known. z is above 0 where there is no photo: then x is a guess, and y says whether the quarter is an old one. */
vec3 photo_(vec2 at, float layer, vec2 dx, vec2 dy) {
  if (layer < .5) return vec3(-1.);
  int i = int(layer - .5); vec2 u = (at - uPlot[i].xy) * uPlot[i].z; if (any(lessThan(u, vec2(-1e-3))) || any(greaterThan(u, vec2(1.001)))) return vec3(-1.);
  return vec3(textureGrad(uPlots, vec3(u, float(i)), dx * uPlot[i].z, dy * uPlot[i].z).rg, uPlot[i].w);
}
/** The green of a photo, that knows no colours but only how dry the place is. */
vec3 photoGreen(float dry) { return mix(vec3(.115, .2, .05), vec3(.235, .215, .1), dry); }
/** Nobody mows a meadow: dry stands beside green hollows, seen from far away too. */
vec3 meadow_(vec2 at, vec3 g) { const vec4 o = vec4(20., 0., 3., 0.); vec4 n = noises(at.x * vec4(.045, .4, .13, 1.1) + o, at.y * vec4(.045, .4, .13, .6) + o); return mix(g, g * vec3(.55, .78, .5), smoothstep(.42, .7, n.x * .7 + n.y * .3)) * (.42 + .62 * n.z + .46 * n.w); }
/** How tall the grass grows. sub 1: a meadow, 2: a playing field. */
float tall_(vec2 at, float sub) { float a = vnoise(at * .23 + 71.), b = vnoise(at * 1.1 + 5.); return sub > 1.5 ? .032 : sub > .5 ? .2 + .4 * a + .12 * b : .042 + .05 * a * a + .035 * smoothstep(.6, .9, b); }
/** The colour of the grass. No lawn is one green: clover, moss where it is damp, yellow where it is thin. worn: bare earth, moss. */
vec3 green_(vec2 at, vec3 c, float dry, out vec2 worn) {
  const vec4 k = vec4(.055, .21, 1.3, .16), o = vec4(9., 5., 17., 31.); vec4 n = noises(at.x * k + o, at.y * k + o); float a = clouds(at * .5), wide = n.x, b = n.y, t = n.z; vec3 g = c * .5;
  g = mix(g, g * vec3(1.3, 1.06, .62), smoothstep(.5, .9, wide + dry * .6) * .55); g = mix(g, g * vec3(.72, .92, .95), smoothstep(.5, .66, b * .7 + t * .3));
  worn = vec2(smoothstep(.77, .92, n.w * .72 + t * .28 + dry * .1), smoothstep(.56, .72, vnoise(at * .17 + 51.) * .7 + t * .3) * (1. - dry));
  return mix(g, vec3(.085, .105, .018), .6 * worn.y) * (.6 + .62 * a + .2 * wide);
}`;
const STONES = /* glsl */ `
/** Stones laid in rows: how light the place is (x) and which way it leans (yz). one: length and width of a stone. dx and dy: how far p moves to the next pixel.
 * Joints this fine would flicker, so every pixel takes four looks along its longer side, and what is smaller than that turns into the mean. */
vec3 rows_(vec2 p, vec2 one, float bond, vec2 dx, vec2 dy) {
  vec2 far_ = dot(dx, dx) > dot(dy, dy) ? dx : dy, thin = dot(dx, dx) > dot(dy, dy) ? dy : dx, wide = (abs(far_) * .3 + abs(thin)) / one, seen = 1. - smoothstep(vec2(.22), vec2(.75), wide); vec3 sum = vec3(0.);
  for (int k = ZERO; k < 4; k++) {
    vec2 q = (p + far_ * (float(k) - 1.5) * .25) / one; float row = floor(q.y); q.x += row * bond + .3 * h21(vec2(row, 3.)); vec2 i = floor(q), f = fract(q) - .5, e = (.5 - abs(f)) * one, gap = 1. - smoothstep(vec2(.003), vec2(.011) + wide * one * .6, e);
    sum += vec3((1. - .62 * max(gap.x * seen.x, gap.y * seen.y)) * (1. + (h21(i + 11.) - .5) * .44 * min(seen.x, seen.y)), sign(f) * smoothstep(vec2(.22), vec2(.5), abs(f)) * seen);
  }
  sum *= .25; sum.x *= 1. - .16 * (1. - min(seen.x, seen.y)); return sum;
}
/** Street bricks, u along the street and v across it: a row of broad ones, a row of narrow ones, each shifted by half a brick. x: how much of it is joint, yz: which way it leans, w: the brick's own number. Four looks for each pixel, as above. */
vec4 courses_(vec2 p, vec2 dx, vec2 dy) {
  const float BROAD = .115, NARROW = .079, LONG = .226; vec4 sum = vec4(0.);
  vec2 far_ = dot(dx, dx) > dot(dy, dy) ? dx : dy, thin = dot(dx, dx) > dot(dy, dy) ? dy : dx, wide = abs(far_) * .3 + abs(thin), seen = 1. - smoothstep(vec2(.22), vec2(.75), wide / vec2(.097, LONG)); float all_ = min(seen.x, seen.y);
  for (int k = ZERO; k < 4; k++) {
    vec2 q = p + far_ * (float(k) - 1.5) * .25; float two = floor(q.x / (BROAD + NARROW)), x = q.x - two * (BROAD + NARROW), odd = step(BROAD, x), w = mix(BROAD, NARROW, odd), row = two * 2. + odd; x -= odd * BROAD;
    float y = q.y / LONG + .5 * odd + .12 * h21(vec2(row, 3.)), i = floor(y), f = y - i; vec2 e = vec2(min(x, w - x), min(f, 1. - f) * LONG) + .004 * (vec2(h21(vec2(row, i)), h21(vec2(i, row))) - .5), gap = 1. - smoothstep(vec2(.0035), vec2(.0095) + wide * .5, e);
    sum += vec4(max(gap.x * seen.x, gap.y * seen.y), sign(x - w * .5) * smoothstep(.2, .5, abs(x / w - .5)) * seen.x, sign(f - .5) * smoothstep(.4, .5, abs(f - .5)) * seen.y, mix(.5, h21(vec2(row, i) + 11.), all_));
  }
  sum *= .25; sum.x += .13 * (1. - all_); return sum;
}
/** Setts across the street, or in arcs as on old squares; and bricks where the colour is that of bricks. */
vec3 setts_(vec2 p, bool arcs, vec3 c, vec2 dx, vec2 dy) {
  bool brick = c.r > c.g * 1.5; vec2 size = brick ? vec2(.21, .1) : vec2(.19, .145);
  if (arcs && !brick) { float x = (fract(p.x / 1.36) - .5) * 1.36, up = .9 * (1. - sqrt(max(.05, 1. - x * x))); p = vec2(x + floor(p.x / 1.36) * 7.7, p.y - up * 1.25); size = vec2(.1); }
  else { p = p.yx; dx = dx.yx; dy = dy.yx; }
  return rows_(p, size, .5, dx, dy);
}`;

/** The surfaces themselves. Each fills in colour, slope and roughness; hold is how well it keeps water. */
const KINDS = /* glsl */ `
struct Look { vec3 c; vec2 n; float r; float hold; };
Soil plain_() { return Soil(vec3(1.), vec2(0.), .85, .5); }
vec2 gRoad;
/** Asphalt. live: 1 on the lanes, 0 at the kerb and wherever nobody drives. across: from the middle of the street, wide: half its width. pp: half a pixel along and across. */
Look tarmac(vec2 at, float across, float wide, float live, vec2 pp, Soil s) {
  // The age of a stretch of paving, then the smaller scuffs and stains. Turn the grids against one another.
  vec2 p = spin(at, .63), turned = spin(at, -.39) * .083; float lanes = max(1., floor(wide * 2. / 3.3 + .4)), one = wide * 2. / lanes, lane = (abs(across) + wide) / one;
  vec4 n = noises(vec4(p.x * .019 + 5., turned.x, p.x * .67, at.x * 2.3), vec4(p.y * .019 + 5., turned.y, p.y * .67, at.y * 2.3)),
    far_ = noises(vec4(at.x * .17 + 60., p.x * .13 + floor(lane) * 7., at.x * .07 + abs(across) * 2.3, at.x * .34), vec4(at.y * .17 + 60., p.y * .13 + floor(lane) * 7., at.y * .07 + abs(across) * 1.1, at.y * .34));
  float detail = 1. - smoothstep(.12, .4, max(length(gX), length(gY)));
  float age = smoothstep(.18, .82, n.x), mid = n.y, grit = n.z, small_ = mix(.5, n.w, detail); Look o;
  o.c = vec3(.124, .119, .111) * mix(vec3(1.), s.rel, .95) * (.68 + .35 * age + .19 * mid + .12 * grit + .06 * small_);
  o.n = s.n * .85; o.r = .8 - .1 * s.h; o.hold = .22 + .3 * (1. - s.h) + .62 * gLevel * smoothstep(.61, .77, far_.x * .68 + .2 * grit + .12 * mid);
  // The roughness channel holds cracks, already turned and blended with the gravel.
  float worn = smoothstep(.42, .88, age * .55 + mid * .45), net = detail * worn * (1. - smoothstep(.23, .46, s.r));
  float spill = smoothstep(.67, .84, .46 * grit + .38 * small_ + .16 * mid);
  o.c *= 1. - .34 * spill - .44 * net; o.r -= .18 * spill; o.hold += .12 * net;
  if (live > .001) {
    // Distance along a way starts over at a map cut. Keep only distance across it and put all the wear in world metres.
    float y = abs(fract(lane) - .5) * one, side = floor(lane + .5) * one - wide;
    float track = exp(-pow(abs(y - .82) / .32, 2.)), oil = exp(-pow(y / .4, 2.)), rut = far_.y, streak = far_.z - .5;
    vec4 m = noises(vec4(at.x * .043 + side, p.x * .024 + side + 40., at.x * .58, 0.), vec4(at.y * .043 + side, p.y * .024 + side + 40., at.y * .58, 0.));
    o.c *= 1. + live * (.12 * track - .2 * oil * (.35 + rut) + .16 * streak);
    o.r -= live * .08 * track; o.hold -= live * (.2 * track + .05);
    o.hold += .6 * gLevel * live * track * smoothstep(.55, .72, rut);
    // A cut for a pipe lies square to the lane, here and there. Leave room for its corners even at the greatest shift.
    vec2 cell = floor(p / 14.), v = spin(p - (cell + .5) * 14. + (vec2(h21(cell), h21(cell + 7.)) - .5) * 4.8, -.63), q = vec2(dot(v, gRoad), dot(v, vec2(-gRoad.y, gRoad.x))), e = pp + .004; float h = h21(cell + 3.);
    q = abs(q) + .03 * (small_ - .5) - vec2(.8 + 3.2 * h21(cell + 9.), .45 + .75 * h21(cell + 5.));
    vec2 inside = 1. - smoothstep(-e, e, q); float some = live * detail * step(h, .56);
    float seal = some * max(ink(q.x, .024, e.x) * inside.y, ink(q.y, .024, e.y) * inside.x);
    o.c *= mix(1., h < .4 ? .68 : 1.16, inside.x * inside.y * some);
    o.c = mix(o.c, vec3(.028), .8 * seal); o.r = mix(o.r, .55, seal);
    // The seam between lanes, sometimes sealed. Here and there a split works its way across the road.
    float on = smoothstep(.33, .55, m.x), sealed = smoothstep(.47, .56, m.y);
    vec2 drift = vec2(far_.w - .5, grit - .5) * vec2(.31, .22) + .05 * (small_ - .5);
    float d = abs(across + dot(drift, gRoad)) - side - .13 * min(1., side);
    float black = on * (1. - sealed) * ink(d, .007 + .008 * small_, pp.y), tar = on * sealed * ink(d, .023 + .019 * grit, pp.y + .003);
    cell = floor(at / 21.); float k = h21(cell + 17.); v = at - (cell + .5) * 21. + (vec2(k / .74, h21(cell)) - .5) * 6.;
    float split = dot(v + .32 * (vec2(grit, m.z) - .5) + .07 * (small_ - .5), gRoad), wide_ = step(k, .38);
    float w = step(k, .74) * detail * ink(split, mix(.01, .032, wide_), pp.x + .003) * (1. - smoothstep(4., 7., abs(dot(v, vec2(-gRoad.y, gRoad.x)))));
    tar = max(tar, w * wide_); black = max(black, w * (1. - wide_));
    o.c = mix(o.c, vec3(.012), .85 * live * black); o.hold += live * .35 * black; o.c = mix(o.c, vec3(.022, .021, .021), .9 * live * tar); o.r = mix(o.r, .5, live * tar); o.n *= 1. - .7 * live * tar;
  }
  return o;
}
/** Poured concrete in panels one metres long and wide. tone: how light. pp: half a pixel in g. large: clouds that are wider than the panels. */
Look concrete(vec2 at, vec2 g, vec2 one, float tone, vec2 pp, float seen, float large, Soil s, bool close_) {
  vec2 i = floor(g / one), q = (fract(g / one) - .5) * one, d = one * .5 - abs(q); float h = h21(i + 5.), k = h21(i + 71.), j = min(d.x, d.y); Look o;
  const vec4 o1 = vec4(11., 0., 21., 0.), k1 = vec4(.9, 3.1, .37, 7.), k2 = vec4(9., 8., 29., 0.); vec4 n = noises(at.x * k1 + o1, at.y * k1 + o1), m = noises(at.x * k2, at.y * k2);
  float dirt = smoothstep(.45, .8, n.x * .6 + n.y * .4);
  o.c = vec3(1.02, 1., .955) * tone * mix(vec3(1.), pow(s.rel, vec3(1.3)), .9) * (.78 + .34 * large) * (h > .86 ? 1.13 : .93 + .1 * h) * (1. - .2 * dirt); o.r = .84 - .08 * dirt; o.hold = .3 + .16 * k;
  // Every panel has sunk a little in its own way, and its edges were rounded off with a trowel.
  o.n = s.n * .55 + (vec2(h, k) - .5) * .035 * seen; vec2 side = d.x < d.y ? vec2(sign(q.x), 0.) : vec2(0., sign(q.y)); o.n += side * .3 * seen * (1. - smoothstep(.008, .03, j));
  if (k > .93 && close_) { float net = textureGrad(uSoilN, vec3(spin(at, k * 90.) / 3.1, float(TARMAC)), spin(gX, k * 90.) / 3.1, spin(gY, k * 90.) / 3.1).b, w = 1. - smoothstep(.16, .36, net); o.c *= 1. - .7 * w; o.hold += .3 * w; }
  // The joint: dirt, and moss where it stays damp.
  float e = d.x < d.y ? pp.x : pp.y, moss = smoothstep(.42, .66, n.z), w = .005 + .012 * moss * n.w, line = ink(j, w, e + .001), rim = (1. - smoothstep(w, w + .05 + .05 * moss, j)) * seen;
  o.c *= 1. - .22 * rim; o.c = mix(o.c, mix(vec3(.05, .046, .04), vec3(.04, .062, .016), moss), .88 * line); o.hold += .07 * rim; o.c = mix(o.c, vec3(.07, .095, .03), .4 * moss * rim * smoothstep(.45, .7, m.x));
  float gum = smoothstep(.87, .9, m.y * .8 + .2 * m.z) * seen; o.c *= 1. - .35 * gum;
  return o;
}
/** Pale chips in a dark scan would lie there like confetti. */
vec3 calm(vec3 r) { float l = dot(r, vec3(.3, .59, .11)); return mix(vec3(l), r, .45) / (.55 + .45 * max(l, 1.)); }
/** Bare earth: trodden, with small stones, and leaves and roots where nobody walks. a and b: scans of earth and of gravel, large: wide clouds. */
Look earth(vec3 c, float trodden, float large, float n, Soil a, Soil b, bool close_) {
  if (!close_) return Look(c * (.8 + .4 * large), vec2(0.), .95, .45);
  float k = smoothstep(.4, .6, n * .6 + .55 * trodden - .2 + (b.h - a.h) * .4);
  return Look(c * mix(mix(vec3(1.), calm(a.rel), .85), mix(vec3(1.), b.rel, .7) * 1.12, k) * (.74 + .5 * large), mix(a.n, b.n, k) * .9, mix(a.r, b.r, k) * .3 + .68, .4 + .3 * (1. - mix(a.h, b.h, k)));
}
/** A lawn, a meadow (sub 1), a playing field (sub 2). g and worn come from green_, s and e are scans of turf and of earth. */
Look lawn(vec2 at, vec3 g, vec2 worn, float sub, Soil s, Soil e, bool close_) {
  Look o; o.hold = .5; o.r = .92; o.n = s.n * (1. - .4 * worn.y);
  g *= mix(vec3(1.), mix(vec3(dot(s.rel, vec3(.3, .59, .11))), s.rel, .55), .95); if (sub > .5 && sub < 1.5) g = meadow_(at, mix(g, vec3(dot(g, vec3(.3, .59, .11))) * vec3(1.75, 1.36, .56), .35 * vnoise(at * .4) + .55));
  if (worn.x > 0. && close_) { float bare = smoothstep(.35, .65, worn.x + (e.h - s.h) * .5); g = mix(g, vec3(.1, .074, .048) * calm(e.rel), bare * .85); o.n = mix(o.n, e.n * .8, bare); o.hold += .25 * bare; }
  if (sub > .5 && sub < 1.5) g *= mix(vec3(1.), vec3(.93, .95, .6), smoothstep(8., 23., gFar)); // light that comes through dry blades is golden
  // Blades stand upright and catch a low sun that the ground hardly gets.
  // Between the blades it is dark. Farther off, where there are none, the ground itself has to look like them.
  float gap = sub > .5 && sub < 1.5 ? .34 + .66 * smoothstep(8., 30., gFar) : .58 + .42 * smoothstep(8., 23., gFar); o.c = g * mix(1., gap, uBlades * (1. - worn.x)); gLean += .24 * (1. - worn.x); return o;
}
/** The floor of a wood: old leaves and needles, moss, here and there earth. s and e: scans of litter and of earth, a: wide clouds. */
Look woodland(float a, vec3 n, Soil s, Soil e, bool close_) {
  float moss = smoothstep(.48, .7, n.x * .65 + n.y * .35); vec3 brown = vec3(.075, .05, .03), green = vec3(.05, .072, .016);
  if (!close_) return Look(mix(brown, green, moss * .6) * (.7 + .6 * a), vec2(0.), .93, .5);
  float k = smoothstep(.4, .6, n.z + (e.h - s.h) * .4 - .12); vec3 c = mix(brown * s.rel, brown * .8 * calm(e.rel), k);
  return Look(mix(c, green * (.5 + .8 * s.h), .8 * smoothstep(.35, .65, moss + (.5 - s.h) * .5)) * (.66 + .7 * a), mix(s.n, e.n, k), .93, .5);
}`;

// A surface is one of sixteen kinds, and some are told apart further: those have names here.
const NAMES = ['GUTTER_', 'PANELS_', 'SETTS_', 'BRICKS_', 'SUNKEN_', 'CAST_', 'WATER_', 'OPEN_', 'FAR_', 'WOODS_', 'LOOSE_', 'SAND_', 'BURIED_', 'TILES_', 'STRIP_', 'BOARDS_'].map((n, i) => `#define ${n} ${i + 20}\n`).join('') + '#define GRASS_ 2\n#define PLAIN_ 7\n';
// The four bits below say more about some of them: see STREET and its neighbours in src/worker/geom.ts.
const SURFACE = NAMES + /* glsl */ `
  float sRough = .95, sMetal = 0.; vec3 sGlow = vec3(0.);
  float byte_ = floor(vTint.a * 255. + .5), kind = floor(byte_ / 16. + .5), sub = byte_ - kind * 16., dist = length(vViewPosition);
  // The tunnel roof blocks direct sun even where the shadow map leaks at a joint.
  bool covered = sub == 7.;
  gWet = covered ? uBaseWet : uWet;
  if (covered) sub = 0.;
  vec3 c = vTint.rgb; vec2 slope = vec2(0.); vec2 at = vSpot.xz;
  #ifndef DOUBLE_SIDED
  bool channel = kind == 0. && sub == 6., rill = kind == 0. && sub == 4.;
  if ((channel || rill) && uRunoff.y == 0.) discard;
  bool stoneRoad = kind == 13. && sub >= 2.;
  if (stoneRoad) {
    // On these roads the colour bytes carry the gutter instead of the town's usual stones.
    sub -= 2.;
    c = (sub == 1. ? vec3(127., 82., 67.) : floor(sRGBTransferOETF(vec4(uStone, 1.)).rgb * 255. + .5)) / 255.;
  }
  #endif
  c = pow(c, vec3(2.2));
  gUp = normalize(vNormal * mat3(viewMatrix)); gEye = normalize((vec4(vViewPosition, 0.) * viewMatrix).xyz); gFar = dist;
  vec3 spotX = dFdx(vSpot), spotY = dFdy(vSpot);
  const vec4 wideK = vec4(.09, .31, 1.9, .06), wideO = vec4(0., 3., 8., 0.), wetK = vec4(.21, .13, .83, 4.1), wetO = vec4(80., 40., 3., 0.); vec4 wide_ = noises(at.x * wideK + wideO, at.y * wideK + wideO), wet_ = noises(at.x * wetK + wetO, at.y * wetK + wetO);
  float big = wide_.x, fine = 1. - smoothstep(12., 45., dist), upright = step(abs(gUp.y), .5); gLevel = 1. - smoothstep(.018, .06, length(gUp.xz) / max(gUp.y, .1));
  #ifndef DOUBLE_SIDED
  // Check both the triangle and the surrounding hill. Neither a small flat face
  // nor a smoothed normal at a fold is enough to hold a puddle.
  if (!covered && uRunoff.x > 0.) {
    vec3 face = cross(spotX, spotY);
    float grade = length(face.xz) / max(abs(face.y), 1e-10);
    gLevel *= 1. - uRunoff.x * smoothstep(.018, .055, grade);
  }
  #endif
  vec2 pp = fwidth(vGrid), atX = dFdx(at), atY = dFdy(at), gridX = dFdx(vGrid), gridY = dFdy(vGrid); bool close_ = dist < 170.; Skin s; s.rel = vec3(1.); s.n = vec2(0.); s.r = .85; gX = atX; gY = atY; pp = max(pp * .6, .0008);
  // Follow a line of constant distance from the kerb. Camera space keeps the differences small and precise far from town.
  vec2 along = ((dFdx(vViewPosition) * gridY.y - dFdy(vViewPosition) * gridX.y) * mat3(viewMatrix)).xz;
  gRoad = along * inversesqrt(max(dot(along, along), 1e-20));
  float litter = 0., many = .035 + .3 * smoothstep(.5, .85, wide_.y * .65 + wide_.z * .35); vec2 water = vec2(0.);
  float wet = .55 * .32 * smoothstep(.7, .84, wet_.x) + wet_.y * .27 + wet_.z * .13 + wet_.w * .05;
  #ifdef SNOW
  float powder = smoothstep(.42, .79, abs(gUp.y) + (big - .5) * .18);
  #endif
  // Only roofs, railings and retaining walls are drawn on both sides. Leave the whole street out of their shader.
  #ifndef DOUBLE_SIDED
  vec3 cv = kind > 8.5 && kind < 9.5 ? photo_(at, vGrid.y, atX, atY) : vec3(-1.);
  #ifdef SNOW
  vec2 piste = vec2(0.);
  if (cv.z > 2.5) {
    cv.z -= 3.;
    if (cv.y > .25) { piste = cv.xy; cv.xy = vec2(0.); }
    else cv.y *= 4.;
  }
  #endif
  #endif
  vec2 face_ = upright > .5 ? vec2(vGrid.x, vSpot.y) : at;
  // A number for each thing that can lie here: its kind, or one of the names above.
  int what = int(kind); if (kind == 11.) what = 10;
  #ifdef DOUBLE_SIDED
  if (kind < 2.5 || kind > 12.5 || kind == 9.) what = GRASS_; if (kind == 3. || kind == 4.) what = 5; if (kind == 8.) what = PLAIN_; if (kind == 6. && sub > 0.) what = TILES_;
  #else
  bool cast_ = byte_ > 194. && byte_ < 201., arcs = kind == 14., street = sub > .5, gutter = kind == 0. && sub == 2., guess = cv.z > .5;
  if (kind == 0.) what = sub > 2.5 ? PANELS_ : sub > 1.5 ? GUTTER_ : 0;
  if (kind == 13. || kind == 14.) what = c.r <= c.g * 1.5 ? SETTS_ : sub > .5 ? BRICKS_ : SUNKEN_;
  if (kind == 3. || kind == 8.) what = sub > 3.5 ? SAND_ : sub > 2.5 ? WOODS_ : sub > .5 ? LOOSE_ : kind == 8. ? SAND_ : 3;
  if (kind == 9. || kind == 16.) what = guess || cv.x > -.5 ? OPEN_ : FAR_;
  if (cast_) what = CAST_; if (channel || rill) what = WATER_;
  #endif
  if (kind == 7. && sub == 2.) what = STRIP_; if (kind == 7. && sub == 3.) what = BOARDS_;
  #ifdef SNOW
  #ifndef DOUBLE_SIDED
  if (powder == 1. && (kind == 2. || (kind == 3. && sub == 3.) || (kind == 9. && cv.x <= .1))) what = BURIED_;
  #endif
  #endif

  // All noise of a kind is made here, up to eight of them: how fine and where from. Some follow the grid instead.
  // Direct3D compiles a function anew wherever it is called, and works on a chain of else-ifs as often as it is deep: called from every kind in such a chain, all this took it a minute.
  vec4 nk = vec4(0.), no = nk, mx = nk, my = nk;
  if (what == PLAIN_) nk = vec4(.5, 2.7, 0., 0.);
  if (what == 10) { nk = vec4(1.3, 0., 2.3, .3); no.w = 6.; }
  #ifndef DOUBLE_SIDED
  if (what == SETTS_) { nk = vec4(.8, .4, 0., 0.); no.y = 4.; }
  if (what == SUNKEN_) { nk = vec4(1.7, .4, 0., 0.); no.y = 4.; }
  if (what == BRICKS_) { nk = vec4(1.3, .33, 0., 0.); no = vec4(2., 4., 0., 0.); }
  if (what == PANELS_) nk = vec4(1.1, 1.3, 0., 0.);
  if (what == GUTTER_) { nk = vec4(.6, 3.7, 23., 1.3); no = vec4(7., 0., 0., 7.); mx = at.x * vec4(.12, .9, .35, 2.) + vec4(9., 0., 3., 0.); my = at.y * vec4(.12, .9, .35, 2.) + vec4(9., 0., 3., 0.); }
  if (what == 1) nk.x = .7;
  if (what == OPEN_ || what == FAR_) nk = vec4(1.7, .3, .22, .8);
  if (what == 3) { nk.x = .7; no.x = 3.; }
  if (what == WOODS_) { nk = vec4(.34, 1.9, .27, 0.); no = vec4(13., 0., 2., 0.); }
  if (what == LOOSE_) { nk.x = .5; no.x = 6.; }
  if (what == SAND_) nk = vec4(.22, 1.1, 0., 0.);
  if (what == 4) nk = vec4(5., 1.1, 17., .9);
  #endif
  vec4 nx = at.x * nk + no, ny = at.y * nk + no;
  if (what == 10) { nx.y = vGrid.x * 1.7; ny.y = 3.; }
  if (what == 12) { nx.xyz = vGrid.x * vec3(1.7, 6., 22.); ny.xyz = vSpot.y * vec3(.3, 6., 22.); }
  if (what == PLAIN_) { nx.zw = vGrid.x * vec2(6. / .17, 1.3); ny.zw = vGrid.y * vec2(.7, .12); }
  if (what == BOARDS_) { nx.x = vGrid.x * 82. + floor(vGrid.x / .21); ny.x = vGrid.y * 2. + floor(vGrid.x / .21); }
  #ifdef DOUBLE_SIDED
  if (what == TILES_) { nx.x = vGrid.x * 55.; ny.x = vGrid.y * 55.; }
  #else
  if (what == 15) { nx.x = vGrid.x * .7; ny.x = 2.; }
  if (what == PANELS_) { nx.zw = vGrid.x * vec2(.13, .05); ny.zw = vec2(7., vGrid.y * 2.7); mx = vec4(vGrid.y * vec2(.23, 1.3), vGrid.x * vec2(.23, 1.3)); my = vec4(3., 12., 5., 14.); }
  ${PLACES}
  #endif
  vec4 n_ = noises(nx, ny), m_ = vec4(.5);
  #ifndef DOUBLE_SIDED
  if (what == PANELS_ || what == GUTTER_ || what == CAST_) m_ = noises(mx, my);
  #endif

  // Now what is needed of scans, of asphalt, concrete, lawn and laid stones. Each of these is then made in one place.
  int first = -1, second = -1, third = -1, skin = -1; bool grassy = what == GRASS_; vec2 spot = at, broad = vec2(0.), skinAt = vGrid, skinX = gridX, skinY = gridY;
  float deep = 0., finer = 1., skinSize = 2.4, dry = 0., sort = grassy ? sub : 0.; vec3 turf = c;
  #ifndef DOUBLE_SIDED
  bool asphalt = what == 0 || what == GUTTER_, poured = what == PANELS_ || what == GUTTER_ && vTint.r > .5 || what == 1 && uOld <= .5, laid = what == SETTS_, bow = arcs || what != SETTS_; vec2 panel = vec2(1.5), slabAt = vGrid, slabPp = pp; vec3 laidOf = c;
  // On streets the colour carries other things: green the half width in eighths of a metre.
  float wide = street ? vTint.g * 255. / 8. : 5., live = what == 0 && street ? smoothstep(1.35, 2.1, wide - abs(vGrid.y)) : 0., tone = .27, mended = 0., pv = 0.;
  if (what == 1) { tone = .37 * clamp(c.g / .38, .8, 1.15); if (!poured) skin = 2; }
  if (what == GUTTER_) { slabAt = vec2(vGrid.x, vGrid.y + 10.); panel = vec2(3., 100.); }
  if (what == PANELS_) { panel = vec2(4.6, wide * 2. / max(1., floor(wide * 2. / 3.6 + .4))); slabAt = vec2(vGrid.x, vGrid.y + wide); }
  if (what == CAST_) { first = CONCRETE; spot = face_; }
  if (what == SETTS_) { first = CONCRETE; spot = at * 1.6; }
  if (what == BRICKS_) { first = CONCRETE; spot = at * 1.7; broad = vec2(.23, 6.); }
  if (what == SUNKEN_) {
    first = PAVERS; deep = .016; broad.x = .3; spot = arcs ? at : vGrid; vec2 cell = floor(spot / vec2(11., 6.5)), w = abs(spot - (cell + .5 + (vec2(h21(cell), h21(cell + 4.)) - .5) * .4) * vec2(11., 6.5)) - vec2(.7 + 2.4 * h21(cell + 2.), .5 + h21(cell + 6.));
    mended = (1. - smoothstep(-.01, .01, max(w.x, w.y))) * float(h21(cell + 9.) < .16); asphalt = mended > 0.;
  }
  if ((what == BRICKS_ || what == SUNKEN_) && !arcs) { gX = gridX; gY = gridY; float k = max(dot(atX, atX), 1e-9); gTurn = normalize(vec2(dot(atX, gridX), atX.x * gridX.y - atX.y * gridX.x) / k + vec2(1e-6, 0.)); }
  if (what == FAR_ && vGrid.x + (n_.z - .5) * .2 <= .5) { what = GRASS_; grassy = true; sort = sub; }
  if (what == FAR_) broad.x = .5;
  if (what == OPEN_) {
    float soft = clamp((length(atX) + length(atY)) * .2, .02, .3); pv = smoothstep(.5 - soft, .5 + soft, cv.x + (n_.x - .5) * (guess ? .1 : .16) * fine);
    dry = guess ? 0. : smoothstep(.45, .95, cv.y); grassy = pv < .99; if (!guess) turf = photoGreen(dry);
    bool paved = pv > .01; laid = paved && guess && cv.y > .5; bool slabs = paved && !laid && cv.z > 1.5; asphalt = paved && !guess && !slabs && 1. - smoothstep(.62, .76, cv.y + (n_.y - .5) * .06) > .5; poured = paved && !laid && !slabs && !asphalt;
    if (laid) { laidOf = uStone; third = CONCRETE; finer = 1.6; } if (slabs) { skin = 2; skinAt = at; skinX = atX; skinY = atY; broad.x = .33; }
    slabAt = at; panel = vec2(guess ? 3.2 : 4.5); tone = guess ? .29 : .3 * clamp(cv.y * 1.25, .8, 1.3); slabPp = max((abs(atX) + abs(atY)) * .6, .0008);
  }
  if (what == 3) { first = EARTH; deep = .014; second = SHINGLE_; broad.x = close_ ? .9 : .3; }
  if (what == WOODS_) { first = LITTER; deep = .03; second = EARTH; broad.x = .4; }
  if (what == LOOSE_) { first = sub > 1.5 ? CHIPS : SHINGLE_; deep = sub > 1.5 ? .026 : .02; broad.x = sub > 1.5 ? .8 : .35; }
  if (what == SAND_) { first = SHINGLE_; broad.x = 1.3; }
  if (what == 4) first = TARMAC;
  if (poured) { broad = vec2(.13, 8.); third = CONCRETE; } if (asphalt) { if (poured) second = CONCRETE; third = TARMAC; }
  #endif
  if (what == 10) { first = CONCRETE; spot = face_ * 1.4; }
  if (what == PLAIN_) { first = CONCRETE; spot = face_; }
  if (what == 12) { skin = 3; skinAt = vec2(vGrid.x, vSpot.y); skinX = vec2(gridX.x, spotX.y); skinY = vec2(gridY.x, spotY.y); }
  if (what == 5) { skin = 3; skinSize = 3.; broad.x = .4; }
  float red = uOld * (1. + step(c.g * 1.7, c.r)); if (what == 6) { skin = red > 1.5 ? 12 : red > .5 ? 11 : 14; skinSize = red > 1.5 ? 2.6 : 2.2; }
  vec2 worn = vec2(0.); if (grassy) { first = TURF; deep = .025; turf = green_(at, turf, dry, worn); worn *= sort > 1.5 ? 0. : sort > .5 ? .12 : 1.; if (worn.x > 0.) second = EARTH; }
  float large = broad.x > 0. ? clouds(at * broad.x + broad.y) : 0.; Soil one = plain_(), two = one, three = one;
  for (int j = close_ ? 0 : 3; j < 3; j++) {
    int l = j == 0 ? first : j == 1 ? second : third; if (l < 0) continue;
    Soil q = soil(l, j == 0 ? spot : j == 1 ? at : at * finer, j == 0 ? deep : j == 2 && l == TARMAC ? .005 : 0.);
    if (j == 0) one = q; if (j == 1) two = q; if (j == 2) three = q;
  }
  if (close_ && skin >= 0) s = skin_(skin, skinAt, skinSize, skinX, skinY, what == 5);
  Look lawn_ = Look(c, vec2(0.), .9, .3); if (grassy) lawn_ = lawn(at, turf, worn, sort, one, two, close_);
  #ifndef DOUBLE_SIDED
  Look road = Look(c, vec2(0.), .9, .3), slab = road; vec3 t = vec3(0.); if (asphalt) road = tarmac(at, vGrid.y, wide, live, pp, three); if (poured) { if (asphalt) three = two; slab = concrete(at, slabAt, panel, tone, slabPp, fine, large, three, close_); } if (laid) t = setts_(bow ? at : vGrid, bow, laidOf, bow ? atX : gridX, bow ? atY : gridY);
  #endif

  // What each kind makes of it. hold: how well it keeps water (below -5: none soaks in), dark: how dark that makes it, sink and stays: how much of the film and of the standing water counts for that and for what follows,
  // shine: how much of the wet shine is left in the end, least: the least roughness.
  float hold = -9., dark = .55, shine = 1., least = 0.; vec2 sink = vec2(1.), stays = vec2(1.); vec3 rel = one.rel; float l = dot(rel, vec3(.3, .59, .11));
  #ifndef DOUBLE_SIDED
  ${POURED}
  if (what == 15) { // a rail in the street: worn steel with a groove beside it, sealed with tar. Far away the three are one dark line
    float k = abs(vGrid.y) - .72, near_ = 1. - smoothstep(.012, .05, pp.y * 1.6), e = .004 + pp.y * .8, steel = 1. - smoothstep(.026 - e, .026 + e, abs(k)), groove = smoothstep(-.062 - e, -.062 + e, k) * (1. - step(-.024, k));
    c = mix(vec3(.075), mix(mix(vec3(.05, .05, .049), vec3(.008), groove), vec3(.3, .3, .31) * (.8 + .4 * n_.x), steel), near_); sMetal = .85 * steel * near_; sRough = mix(.85, mix(.36, .24, gWet), steel * near_);
  }
  if (what == BRICKS_) { // as American towns laid them: rose and plum mixed, worn round, pale grit in the joints
    vec4 t = courses_(vGrid, gridX, gridY); float damp_ = smoothstep(.55, .75, n_.y);
    vec3 b = c * mix(mix(vec3(.5, .74, 1.02), vec3(1.16, 1.12, 1.1), smoothstep(.26, .38, t.w)), vec3(1.3, 1.02, .88), smoothstep(.84, .9, t.w)) * (.86 + .28 * fract(t.w * 7.3));
    c = mix(b * mix(1., l, .75), mix(vec3(.15, .135, .118), vec3(.05, .05, .032), damp_) * mix(1., l, .6), t.x * .8) * (.66 + .46 * large + .2 * n_.x);
    vec2 n = t.yz * .3 + one.n * .5; slope = vec2(n.x * gTurn.x + n.y * gTurn.y, n.y * gTurn.x - n.x * gTurn.y); sRough = mix(.68, .9, t.x); hold = .3 + .4 * t.x; dark = .5; litter = many * (.8 + t.x);
  }
  if (what == SUNKEN_) { // bricks laid along the street, sunken and mended here and there
    float tone = h21(floor(spot / vec2(.7, 1.1)) + 3.), low = 1. - smoothstep(.2, .45, one.h);
    vec3 b = c * mix(vec3(1.), mix(vec3(l), rel, .7), .95) * (.62 + .4 * large + .22 * n_.x) * (.94 + .12 * tone); b = mix(b, vec3(.09, .085, .078) * (.7 + .6 * one.h), .5 * low); b = mix(b, vec3(.05, .07, .02), .6 * low * smoothstep(.5, .7, n_.y));
    c = mix(b, road.c, mended * .9); slope = mix(vec2(one.n.x * gTurn.x + one.n.y * gTurn.y, one.n.y * gTurn.x - one.n.x * gTurn.y), road.n, mended); sRough = mix(.62 + .3 * low, road.r, mended); hold = .3 + .5 * low; dark = .5; litter = many * (1. + low);
  }
  if (what == SETTS_) {
    float joint = 1. - smoothstep(.5, .75, t.x); c *= mix(vec3(1.), pow(rel, vec3(1.8)), .8) * t.x * (.7 + .34 * big + .26 * n_.x); slope = t.yz * .55 + one.n * .5; sRough = .8 - .16 * smoothstep(.9, 1.15, t.x);
    c = mix(c, vec3(.05, .07, .02), .5 * joint * smoothstep(.5, .7, n_.y)); hold = .3 + .4 * joint; dark = .5; litter = many * (1. + joint);
  }
  if (what == WATER_) c = channel ? vec3(.077, .079, .08) : vec3(.016, .019, .021);
  if (what == PANELS_) { // concrete panels with tar in the joints
    vec2 d = (.5 - abs(fract(slabAt / panel) - .5)) * panel, far_ = (m_.xz - .5) * .7 + (m_.yw - .5) * .16 + (vec2(vnoise(vec2(vGrid.y * 6., 8.)), vnoise(vec2(vGrid.x * 6., 10.))) - .5) * .035; d -= .01 * far_; road = slab;
    float w = max(ink(d.x, .017 + .012 * n_.x, pp.x + .002), ink(d.y, .017 + .012 * n_.y, pp.y + .002)), y = (fract(slabAt.y / panel.y) - .5) * panel.y; road.c = mix(road.c, vec3(.022), .85 * w) * (1. - smoothstep(.6, 1.4, wide - abs(vGrid.y)) * (.3 * exp(-pow(abs(y / .42), 2.)) * (.4 + n_.z) + .2 * (n_.w - .5))); road.r = mix(road.r, .5, w); road.hold -= .1;
  }
  if (what == GUTTER_) { // vGrid.y is how far the kerb is away
    float y = vGrid.y + .03 * (m_.w - .5), in_ = 1. - smoothstep(.0, .9, y), k = !poured ? 0. : vTint.r > .9 ? 1. : 1. - smoothstep(-.006, .006, vGrid.y - .4);
    road.c = mix(mix(road.c, slab.c, k), vec3(.02), poured && k < 1. ? .8 * ink(vGrid.y - .405, .009, pp.y) : 0.); road.n = mix(road.n, slab.n, k); road.r = mix(road.r, slab.r, k);
    // Silt and leaves gather, water runs here and stands longest.
    float silt = smoothstep(.42, .75, n_.x * .5 + n_.y * .2 + .5 * (1. - smoothstep(0., .34, y))); road.c = mix(road.c, vec3(.07, .057, .042) * (.6 + .8 * n_.z), .75 * silt) * (1. - .45 * (1. - smoothstep(0., .07, vGrid.y))); road.r = mix(road.r, .95, silt);
    road.hold += max(.4 * in_ * in_, .8 * gLevel * smoothstep(.44, .6, m_.x * .8 + .2 * m_.y) * (1. - smoothstep(.7, 1.3, y + .5 * (n_.w - .5)))); // the street has sunk beside the kerb
    litter = many * .6 + in_ * in_ * (.2 + 1.2 * smoothstep(.35, .7, m_.z));
  }
  if (kind == 0. && what != WATER_ && what != CAST_) { c = road.c * (street ? 1. : clamp(c.g / .1, .8, 1.4)); slope = road.n; sRough = road.r; hold = road.hold; dark = .42; if (litter == 0.) litter = many * .5; }
  if (what == 1) { // pavement: poured concrete, or slabs
    if (poured) { c = slab.c; slope = slab.n; sRough = slab.r; hold = slab.hold; } else { c *= s.rel * (.78 + .3 * big + .12 * n_.x); slope = s.n * .8; sRough = clamp(s.r + .1, .5, 1.); hold = .34; }
    litter = many * .7;
  }
  if (what == OPEN_) { // open ground, as seen from above or guessed from the map
    if (asphalt) { slab = road; slab.c *= clamp(cv.y * 2., .75, 1.3); }
    if (laid) slab = Look(uStone * mix(vec3(1.), pow(three.rel, vec3(1.8)), .8) * t.x * (.74 + .34 * big + .2 * n_.w), t.yz * .55 + three.n * .5, .75, .35);
    if (skin >= 0) slab = Look(vec3(.31, .298, .272) * s.rel * (.72 + .3 * big + .26 * large), s.n * .8, .86, .35);
    gLean *= 1. - pv; c = mix(lawn_.c, slab.c, pv) * (1. - .35 * fine * (1. - smoothstep(0., .5, abs(pv - .5)))); slope = mix(lawn_.n, slab.n, pv); sRough = mix(lawn_.r, slab.r, pv); hold = mix(lawn_.hold, slab.hold, pv); sink.y = .4 * smoothstep(.75, .98, pv); dark = mix(.8, guess ? .55 : .48, pv); shine = pv; litter = guess ? many : many * 1.2;
  }
  if (what == FAR_) { c = mix(vec3(.26, .25, .235), vec3(.35, .337, .305), uOld) * (.72 + .5 * large); sRough = .92; hold = .3; dark = .6; stays = vec2(0.); } // the same from far away
  if (what == 3) { Look o = earth(c, 1. - smoothstep(.2, 1.1, abs(vGrid.y)), large, n_.x, one, two, close_); c = o.c; slope = o.n; sRough = o.r; hold = o.hold; sink.y = .5; litter = many; }
  if (what == WOODS_) { Look o = woodland(large, n_.xyz, one, two, close_); c = o.c; slope = o.n; sRough = o.r; hold = o.hold; sink.y = .5; litter = many * 1.5 + .06; least = .75; } // leaves and needles drink the rain, as a lawn does: under a lamp every wet crumb would be a white dot
  if (what == LOOSE_) { // bark mulch; gravel and beach: small stones, sorted by size here and there
    bool bark = sub > 1.5; c = (bark ? vec3(.13, .078, .046) * (.6 + .6 * large) : c * (.66 + .42 * large + .2 * n_.x)) * mix(vec3(1.), rel, .95); slope = one.n * (bark ? 1. : .6 + .6 * n_.x); sRough = bark ? .93 : .9; hold = .5; sink.y = .5; litter = bark ? many * 1.4 : kind > 7.5 ? 0. : many;
  }
  if (what == SAND_) { // where the waves reach it: dark and smooth where the last one ran up, and in uneven tongues
    float damp = sub > 3.5 ? 1. - smoothstep(1.2, 4., vGrid.x + (n_.x - .5) * 2.4 + (n_.y - .5) * .5) : 0.;
    c *= .8 * mix(vec3(1.), rel, .25) * (.8 + .4 * large) * mix(vec3(1.), vec3(.5, .47, .44), damp); slope = one.n * .25 * (1. - .7 * damp); sRough = mix(.95, .42, damp); hold = .5; sink.y = .5;
  }
  if (what == 4) { // paint, worn off where the asphalt stands up
    float off_ = smoothstep(.58, .8, n_.x * .42 + n_.y * .4 + n_.z * .16 + (one.h - .5) * .22); hold = .3; dark = mix(.72, .45, off_);
    c = mix(c * .78 * (.72 + .28 * l) * (.86 + .2 * n_.w), vec3(.105) * l, off_ * .8); slope = one.n * .55; sRough = mix(.6, .82, off_);
  }
  #endif
  if (what == GRASS_) { c = lawn_.c; slope = lawn_.n; sRough = lawn_.r; hold = lawn_.hold; dark = .8; sink.y = 0.; shine = 0.; litter = many * (sub > .5 && sub < 1.5 ? .2 : 1.3); }
  if (what == 12) { // quay walls: blocks of stone in courses, or poured concrete, dark and wet at the foot
    vec2 b = vec2(vGrid.x, vSpot.y); float row = floor(b.y / .46), x = b.x + .55 * mod(row, 2.) + .3 * h21(vec2(row, 1.)), i = floor(x / 1.1), tone = h21(vec2(i, row)); bool hewn = sub == 1., blocks = uOld > .5 || hewn;
    vec2 e = vec2(.5 - abs(fract(x / 1.1) - .5), .5 - abs(fract(b.y / .46) - .5)) * vec2(1.1, .46);
    if (hewn) { c *= mix(vec3(1.), vec3(1.15, .94, .68), smoothstep(.72, .96, tone)); e += .012 * (n_.z - .5); slope += s.n * .55; }
    c *= blocks ? (.8 + .34 * tone) * (1. - .55 * fine * (1. - smoothstep(.006, .022, min(e.x, e.y)))) : 1. - .3 * fine * (1. - smoothstep(.01, .03, (.5 - abs(fract(b.x / 6.) - .5)) * 6.));
    c *= mix(vec3(1.), s.rel, .8) * (.72 + .4 * n_.x + .1 * n_.y) * mix(1., .7, gWet); sRough = mix(.9, .5, gWet);
  }
  if (what == 10) { // kerbstones: granite or poured concrete, one after the other, chipped, dark from tyres and dirt at the foot
    float i = floor(vGrid.x / 1.15), j = (.5 - abs(fract(vGrid.x / 1.15) - .5)) * 1.15;
    c *= .8 * mix(vec3(1.), pow(rel, vec3(1.5)), .9) * (.76 + .3 * h21(vec2(i, 4.)) + .12 * n_.x) * (1. - .6 * fine * (1. - smoothstep(.004, .012, j))) * (upright > .5 ? .42 + .58 * smoothstep(.0, .13, vGrid.y + .05 * (n_.y - .5)) : 1.);
    c = mix(c, vec3(.06, .08, .025), .45 * fine * smoothstep(.55, .8, n_.z * .6 + .4 * n_.w) * (upright > .5 ? 1. - smoothstep(.02, .1, vGrid.y) : .4)); slope = one.n * .7; sRough = .82; hold = .34; sink = stays = vec2(1., 1. - upright);
  }
  if (what == 5) { c *= mix(vec3(1.), s.rel, .6) * (.78 + .36 * large); slope = s.n * .6; } // flat roofs
  #ifdef DOUBLE_SIDED
  if (what == TILES_) {
    vec2 m = vGrid;
    if (sub == 1.) { // Giwa: the caps run downhill, with a short overlap between tiles.
      float u = m.x / .27, v = m.y / .38, rib = fract(u + .5) - .5, seen = (1. - smoothstep(.035, .11, pp.x)) * (1. - smoothstep(45., 110., dist));
      float roll = 1. - smoothstep(.04, .31, abs(rib)), joint = 1. - smoothstep(.01, .06 + pp.y, abs(fract(v + .24 * step(.3, abs(rib))) - .5));
      c *= (.85 + .29 * big) * (1. + seen * (.78 * roll - .32 - .34 * joint + .25 * h21(floor(vec2(u + .5, v)))));
      slope = normalize(vec2(-gUp.z, gUp.x) + 1e-5) * rib * roll * seen * 4.;
      sRough = mix(.78, .37, gWet);
    } else if (sub == 2.) { // Mortar plugs above a darker row of rafter ends.
      vec2 d = abs(fract(vec2(m.x / .27, m.x / .36) + .5) - .5) * vec2(.27, .36);
      float r = min(length(vec2(d.x, m.y - .07)), length(vec2(d.y, m.y - .202)) * 1.32);
      c = mix(c * (m.y < .14 ? 1. : .52), vec3(.77, .72, .62), fine * (1. - smoothstep(.052, .068 + pp.x, r)));
    } else if (sub == 3.) {
      vec2 d = abs(fract(m / vec2(.105, .135)) - .5) * vec2(.105, .135);
      c = mix(c, vec3(.105, .049, .022), fine * (1. - smoothstep(.005, .012 + pp.x, min(d.x, d.y))));
    } else if (sub == 6.) {
      vec2 d = abs(fract(m / vec2(.85, 1.6)) - .5);
      c *= 1. - .72 * fine * (1. - smoothstep(.012, .036, min(d.x, d.y))); sRough = .14;
    } else {
      vec2 size_ = sub == 4. ? vec2(.32, .3) : vec2(.235, .088), g = m / size_;
      g.x += .5 * mod(floor(g.y), 2.);
      vec2 d = (.5 - abs(fract(g) - .5)) * size_;
      c *= .77 + .43 * h21(floor(g)) + .18 * (n_.x - .5);
      c = mix(c, vec3(.78, .75, .68), fine * (1. - smoothstep(.003, (sub == 4. ? .022 : .009) + pp.x, min(d.x, d.y))));
    }
  }
  #endif
  if (what == 6) { // pitched roofs: clay, slate-grey tiles or shingles
    c = mix(c * grey(s.rel), c * s.rel, red > .5 ? .55 : .1) * (.82 + .32 * big); slope = s.n; sRough = mix(.86, .4, gWet); c *= mix(1., .7, gWet);
  }
  if (what == STRIP_) { // Strip lights under cover.
    sGlow = c * (1. + 2. * uNight);
  }
  if (what == BOARDS_) { // Each board runs across the trail. Let the gaps fade into the distance.
    float board = vGrid.x / .21, width = pp.x / .21, cut = abs(fract(board) - .5);
    float joint = smoothstep(.44 - width * .5, .5, cut) * (1. - smoothstep(.07, .32, width));
    float streak = n_.x;
    c *= .89 + .23 * h21(vec2(floor(board), 1.)) + (streak - .5) * .24 * fine - .48 * joint;
    sRough = .76;
  }
  if (what == PLAIN_) { // kerbs, concrete, bridges
    if (sub > .5 && upright > .5) { // cast between rough boards, no two of which left the same mark. Rain ran down over it for fifty years
      float b = vGrid.x / .17, one = h21(vec2(floor(b), 3.)), seen = 1. - smoothstep(.2, .6, pp.x / .17);
      c *= 1. + seen * ((one - .5) * .22 - .42 * smoothstep(.43, .5, abs(fract(b) - .5)) + .1 * (n_.z - .5)); c *= 1. - .4 * smoothstep(.45, .8, n_.w);
    }
    c *= mix(vec3(1.), pow(one.rel, vec3(1.3)), .85) * (.78 + .24 * n_.x + .12 * n_.y); slope = one.n * .7; sRough = .86; hold = .3; dark = .6; sink = vec2(1., 1. - upright); stays = vec2(0.);
  }
  if (hold > -5.) { vec2 w = rain(wet, hold); water = w * stays; soak(w * sink, dark, c, slope, sRough); sRough = max(mix(.95, sRough, shine), least); }
  #ifndef DOUBLE_SIDED
  gX = atX; gY = atY; gTurn = vec2(1., 0.);
  if (!covered && uRunoff.x + uRunoff.y > 0.) runoff_(spotX, spotY, gridX, gridY, at, kind, sub, stoneRoad, rill, channel, big, water, c, slope, sRough);
  if ((channel || rill) && gStream <= sift_()) discard;
  if (!covered && kind == 0. && gLevel > 0. && water.y > .3 && uRain > .01) { vec2 d = fract(at * 3.) - .5; float q = h21(floor(at * 3.)), t = fract(uTime * 1.3 + q * 7.), ring = length(d) - t * .45; slope += normalize(d + 1e-3) * sin(ring * 70.) * exp(-ring * ring * 900.) * (1. - t) * .5 * fine * uRain; }
  #endif
  // Where the land is too steep for soil the rock shows: layer upon layer, with dark streaks where the rain runs down. In town people hold it with walls of stone, and plant what is left between them.
  float flat_ = abs(normalize(vNormal * mat3(viewMatrix)).y), soil = float(kind > 8.5 && kind < 9.5 || kind > 1.5 && kind < 3.5), wild = kind > 15.5 ? 1. : soil * (1. - smoothstep(.7, .83, flat_ + (wide_.w - .5) * .12)), town_ = kind > 8.5 && kind < 9.5 ? smoothstep(.35, .6, vGrid.x) * (1. - smoothstep(.92, .95, flat_)) : 0.;
  if (wild + town_ > .01) {
    vec3 n = normalize(vNormal * mat3(viewMatrix)), rock = vec3(0.), hewn = vec3(1.); vec2 out_ = normalize(n.xz + 1e-4), tilt = vec2(0.); bool sideways = abs(n.x) > abs(n.z); vec2 up_ = vec2(sideways ? at.y : at.x, vSpot.y); vec4 m_ = noises(vec4(at.x * vec3(.11, 1.4, 5.) + vec3(50., 0., 0.), up_.x * .7), vec4(at.y * vec3(.11, 1.4, 5.) + vec3(50., 0., 0.), up_.y * .1));
    // Fade between projections of the rock itself. Blending the coordinates would stretch it around bends. A wall takes its stones from one of them.
    float top = smoothstep(.65, .94, flat_), side = smoothstep(-.45, .45, abs(n.x) - abs(n.z)), moss = smoothstep(.55, .75, m_.x) * smoothstep(.6, .8, flat_);
    for (int j = ZERO; j < 3; j++) {
      float weight = wild > .01 ? j == 0 ? top : (1. - top) * (j == 1 ? side : 1. - side) : 0.; bool built = town_ > .01 && j == (sideways ? 1 : 2); if (weight < .001 && !built) continue;
      vec2 b = j == 0 ? at : vec2(j == 1 ? at.y : at.x, vSpot.y), bx = j == 0 ? atX : vec2(j == 1 ? atX.y : atX.x, spotX.y), by = j == 0 ? atY : vec2(j == 1 ? atY.y : atY.x, spotY.y); Skin q; q.rel = vec3(1.); q.n = vec2(0.); if (close_) q = skin_(3, b, 5., bx, by, false);
      if (built) hewn = q.rel; if (weight < .001) continue;
      vec4 o = noises(b.x * vec4(.02, .05, .4, 1.3), b.y * vec4(.02, .9, .02, .05) + vec4(0., 0., 0., 7.)); float layer = vnoise(vec2(b.x * .012, b.y * .16 + o.x * 2.)), thin = o.y, wetted = smoothstep(.5, .85, o.z * .65 + o.w * .35);
      vec3 r = mix(vec3(.2, .175, .15), vec3(.4, .355, .3), layer * .7 + .3 * clouds(b * .13)) * (.8 + .35 * thin) * mix(vec3(1.), q.rel, .7) * (1. - .5 * wetted * (1. - smoothstep(.7, .95, flat_)));
      rock += weight * mix(r, vec3(.1, .13, .045), moss * .8); tilt += weight * (q.n * .8 + (j == 0 ? vec2(0.) : out_ * (thin - .45) * 1.1));
    }
    if (wild > .01) { gLean *= 1. - wild; c = mix(c, rock, wild); slope = mix(slope, tilt, wild); sRough = mix(sRough, .9, wild); }
    if (town_ > .01) {
      vec2 b = up_, k = vec2(spotX.y, spotY.y), low;
      float up = (b.y + sloping_(at * .02, low) * 5.) / 3.4, i = floor(up), f = fract(up), high = mix(.5, .88, (1. - smoothstep(.6, .92, flat_))), e = dot(abs(k + vec2(dot(low, atX), dot(low, atY)) * .1), vec2(1. / 3.4)), wall_ = smoothstep(0., .02 + e, f) * (1. - smoothstep(high - e, high + .01, f)), seen = 1. - smoothstep(.25, .7, e);
      float row = floor(f * 9.), x = b.x / .8 + .5 * mod(row, 2.) + h21(vec2(row, i)) * .4; vec2 j = vec2(.5 - abs(fract(x) - .5), .5 - abs(fract(f * 9.) - .5)) * vec2(.8, .38);
      vec3 stone = mix(vec3(.23, .215, .19), vec3(.36, .335, .3), h21(vec2(floor(x), row + i * 9.))) * mix(vec3(1.), hewn, .7) * (1. - .5 * fine * (1. - smoothstep(.008, .03, min(j.x, j.y)))) * (.72 + .28 * smoothstep(0., .5, f)) * (1. - .3 * smoothstep(.55, .8, m_.w));
      vec3 bush = mix(vec3(.045, .07, .022), vec3(.13, .19, .06), m_.y * .6 + m_.z * .4); float lip = seen * smoothstep(high - .05, high - .03, f) * wall_;
      vec3 t = mix(bush, mix(stone, vec3(.4, .38, .34), lip), mix(high, wall_, seen)); c = mix(c, t, town_); slope = mix(slope, mix(-out_ * .5, out_ * .9, wall_) * seen, town_); sRough = mix(sRough, .92, town_);
    }
  }
  litter *= 1. - smoothstep(.1, .5, wild + town_);
  if (upright < .5 && dist < 90. && litter * uFall > .002) {
    // The leaf shows through the water but only its curled edges break the reflection.
    vec2 n; float dark; vec4 l = strewn(at + .055 * slope * gStream, litter * uFall, n, dark); l.a *= 1. - smoothstep(60., 90., dist);
    c = mix(c * mix(dark, 1., gStream), l.rgb * mix(1., .7, water.x), l.a * (1. - .85 * gStream));
    l.a *= 1. - gStream * (1. - .24 * smoothstep(.18, .5, length(n)));
    slope = mix(slope, n * .8, l.a); sRough = mix(sRough, mix(.72, .34, water.x), l.a); sShade = mix(sShade, 1., l.a);
  }
  slope = slope * (1. - smoothstep(60., 170., dist)) + normalize(uSun.xz + 1e-4) * gLean;
  if (upright < .5) gPool = 1. - smoothstep(.06, .3, sRough);
  #ifndef DOUBLE_SIDED
  // The city in the sky and the one traced on screen must agree about what stands.
  if (!covered && uRunoff.x > 0. && (kind < 1.5 || kind == 13. || kind == 14.)) {
    float mirror = max(gLevel * water.y, (channel ? .52 : .24) * gStream);
    gReflection = mix(1., mirror, uRunoff.x);
    gPool *= gReflection;
  }
  #endif
  diffuseColor.rgb = c;
  if (covered) sShade = 0.;
`;
/** Standing water mirrors the sky, and below it a row of houses with windows. The mean of both, that is enough for anything rough, would look like mud. The ground has no texture unit left for uLxSky, so the sky comes from the environment. */
const POOL = /* glsl */ `
#ifdef USE_ENVMAP
  if (gPool > .01) {
    float late_ = uLxAll[${LIT.lamps}].w;
    vec3 lamp_ = vec3(0.), r = (vec4(reflect(-geometryViewDir, geometryNormal), 0.) * viewMatrix).xyz; r.y = max(r.y, .01); vec4 far_ = lxAcross(litAt, vec3(0., 1., 0.), r);
    float high = r.y / (length(r.xz) + 1e-3), a = atan(r.x, r.z) * 5., roof = far_.a * .6 * (.8 + .4 * h21(vec2(floor(a), 3.))); vec2 w = abs(fract(vec2(a * 4., high * 11.)) - .5);
    vec3 house = far_.rgb * mix(vec3(1.05, .9, .78), vec3(.8, .92, 1.05), h21(vec2(floor(a), 8.))) * (1. - .45 * (1. - smoothstep(.2, .3, w.x)) * (1. - smoothstep(.26, .36, w.y)));
    // At night some windows are lit. Lamps, signs and headlights come from the map of the night's lights: how much falls on this spot, and from where. Water throws it back only towards whoever looks along that line, as a long streak.
    if (late_ > 0.) {
      vec2 row_ = vec2(a * 6. + (vnoise(vSpot.xz * 1.7) - .5) * .42, high * 8.), pane = floor(row_), in_ = row_ - pane - .5; // the water never lies quite still, so no window has a clear edge
      house += step(.52, h21(pane + 40.)) * exp(-in_.x * in_.x * 34. - in_.y * in_.y * 8.) * late_ * mix(vec3(1., .6, .27), vec3(.7, .85, 1.), step(.8, h21(pane))) * (.12 + .5 * h21(pane + 9.));
      vec4 q = uLxAll[${LIT.near}], m = uLxAll[${LIT.beams}]; float rows = ${(POINTS * 2 + BEAMS).toFixed(1)}; vec2 u = (litAt.xz - q.xy) * q.z, v = (litAt.xz - m.xy) * m.z, along_ = r.xz / (length(r.xz) + 1e-4);
      if (q.w > 0. && all(greaterThan(u, vec2(.005))) && all(lessThan(u, vec2(.995)))) {
        vec2 k = vec2(u.x * .5, u.y * ${POINTS.toFixed(1)} / rows); vec4 way = textureLod(uLxLamps, k + vec2(0., ${POINTS.toFixed(1)} / rows), 0.); way.xyz /= max(way.w, 1e-4); float far2 = length(way.xz), side = max(dot(along_, way.xz) / max(far2, 1e-4), 0.), up_ = high - way.y / max(far2, .05);
        lamp_ += textureLod(uLxLamps, k, 0.).rgb * smoothstep(.05, .5, far2) * (pow(side, 300.) * 6. + pow(side, 60.) * .5) * (.2 + .8 * exp(-up_ * up_ * 5.));
      }
      if (m.w > 0. && all(greaterThan(v, vec2(.01))) && all(lessThan(v, vec2(.99)))) {
        vec2 k = vec2(v.x * ${(BEAMS / (POINTS * 2)).toFixed(6)}, (${(POINTS * 2).toFixed(1)} + v.y * ${BEAMS.toFixed(1)}) / rows); vec4 way = textureLod(uLxLamps, k + vec2(${(BEAMS / (POINTS * 2)).toFixed(6)}, 0.), 0.); vec2 to = way.xz / max(length(way.xz), 1e-4);
        lamp_ += textureLod(uLxLamps, k, 0.).rgb * pow(max(dot(along_, to), 0.), 200.) * 6.;
      }
      lamp_ *= late_ / (1. + .3 * max(lamp_.r, max(lamp_.g, lamp_.b)));
    }
    radiance = mix(radiance, mix(house, getIBLRadiance(geometryViewDir, geometryNormal, .1), smoothstep(roof - .06, roof + .06, high)) + lamp_, gPool);
  }
#endif`;
/** Wrought iron: upright bars between two rails, with a ring in every third gap. What lies between is cut away. */
const RAILING = /* glsl */ `
  if (kind > 10.5 && kind < 11.5) {
    vec2 g = vGrid, e = fwidth(g) * .7 + 1e-4; float bar_ = abs(fract(g.x / .12) - .5) * .12, rail = min(min(abs(g.y - .95), abs(g.y - .06)), abs(g.y - .78)), ring = abs(length(vec2((fract(g.x / .36) - .5) * .36, g.y - .42)) - .12);
    float far_ = smoothstep(.03, .09, e.x), cover = max(max(1. - smoothstep(.007 - e.x, .007 + e.x, bar_), 1. - smoothstep(.013 - e.y, .013 + e.y, rail)), 1. - smoothstep(.007 - e.x, .007 + e.x, ring));
    diffuseColor = vec4(vec3(.012, .013, .014), mix(cover, .3, far_)); sRough = .5; slope = vec2(0.);
  }
`;
const TILT = /* glsl */ `
  // Between the last individual trees, shade the crowns in the wood itself.
  // Looking across a slope one sees the tip farther up the hill than the trunk.
  if (uTreeRange > 0. && kind == 3. && sub == 3. && dist > 40.) {
    float wood = smoothstep(.32, .96, dist / uTreeRange), grain_ = dot(noises(at.x * vec4(1.45, 3.7, 0., 0.), at.y * vec4(1.45, 3.7, 0., 0.)).xy, vec2(.64, .36));
    vec2 p = at / 7.3 + .12 * vec2(big, grain_), lean = gEye.xz * min(1.95, 1.1 / max(.1, dot(gEye, gUp)));
    vec2 cell = floor(p + lean * .5), side = vec2(0.);
    float top = 0.;
    for (int j = ZERO - 1; j <= 1; j++) for (int i = ZERO - 1; i <= 1; i++) {
      vec2 q = cell + vec2(i, j), d = p - q - .5 - (vec2(h21(q), h21(q + 24.)) - .5) * .87;
      float r = h21(q + 51.), y = clamp(-dot(d, lean) / (.04 + dot(lean, lean)), 0., 1.);
      vec2 e = d + lean * y;
      float tip = y / (.43 + .61 * r);
      float edge = length(e) * (1.3 - .3 * r) + .41 * tip + .46 * (grain_ - .5);
      float bough = (1. - smoothstep(.36, .49, edge)) * (.46 + .22 * r + .32 * tip);
      if (bough > top) { top = bough; side = e; }
    }
    #ifdef SNOW
      vec3 tone = mix(vec3(.2,.25,.29), vec3(.77,.86,.93), top);
    #else
      vec3 tone = mix(vec3(.014,.024,.009), vec3(.068,.099,.026), top);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.034,.052,.012) * (.34 + .72 * big + .5 * grain_), smoothstep(40., 90., dist));
      wood = max(wood, .56 * smoothstep(45., 105., dist));
    #endif
    diffuseColor.rgb = mix(diffuseColor.rgb, tone * (.17 + 1.08 * grain_ + .62 * big), wood);
    slope += (side * 2. + vec2(grain_ - .5, .5 - grain_) * 1.3) * wood;
  }
  if (upright < .5) normal = normalize(normal + (viewMatrix * vec4(slope.x, 0., slope.y, 0.)).xyz);`;

/** Ground, streets, pavements, paint and roofs. The kind of surface is in the colour's fourth byte. */
export function surface(step: number, side: THREE.Side = THREE.FrontSide) {
  const iron = side === THREE.DoubleSide, m = new THREE.MeshStandardMaterial({ side, alphaToCoverage: iron });
  m.defines = { ...m.defines, MIRROR: `vec2(${MIRRORS.MIRROR}) * vec2(step(.001, gReflection), gReflection)` };
  // Layers that lie on top of each other are told apart by a small push toward the eye.
  if (step) Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -step * 0.4, polygonOffsetUnits: -step * 6 });
  // The shadows that pebbles and bricks throw take sun away, but no light from the sky.
  const sunny = (s: string) => s.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('directLight.color *= sun_;', 'directLight.color *= sun_ * sShade;')).replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n${POOL}`);
  return patch(m, iron ? 'surface+iron' : 'surface', [
    'uniform vec3 uGroundGrid; attribute vec4 tint; attribute vec2 grid; varying vec4 vTint; varying vec2 vGrid; varying vec3 vSpot;',
    'vTint = tint; vGrid = grid; vSpot = (modelMatrix * vec4(position, 1.)).xyz; vSpot.xz = vSpot.xz * uGroundGrid.z + uGroundGrid.xy;',
  ], ['varying vec4 vTint; varying vec2 vGrid; varying vec3 vSpot; uniform vec3 uStone; uniform float uTreeRange;\n' + GRASSY + SOIL + (iron ? '' : RUNOFF) + LEAVES + STONES + KINDS, SURFACE + (iron ? RAILING + FENCE : ''), TILT], sunny, { ...soils, uRunoff: world.runoff, uBaseWet: world.baseWet });
}
