import * as THREE from 'three';
import { phone as little } from '../machine';

// How light falls on everything. Three's own light code is replaced in one place, so houses, streets, trees, cars, people, landmarks and the rider all get:
// the sun with shadows from three maps (scene/shade.ts) and, beyond those, from a map of heights; the light of the part of the sky that can be seen from there;
// and the light that sunny ground and walls around throw back (both from scene/around.ts).
// Everything in it that shaders of others can see begins with lx or uLx.
// Three marks for materials, set in material.defines. LEAF: the sun shines through it; its shader needs a varying vShade. INSIDE: a room with light of its own, from a light map, lamps
// or a glow. No sky reaches it, only sun through its doors. FLAT, together with LEAF: a picture of leaves. SHEET: flat, but it stands for something solid, like far mountains; light goes by its drawn normal alone.

/** So many numbers in fours that all materials share. */
const N = 27;
const all = new Float32Array(N * 4);
/** Names for them. at[k] is where each four begins. */
export const LIT = {
  /** Towards the sun. w: how much softer a shadow gets for each metre between a thing and its shadow. */ sun: 0,
  /** The two directions across the light, in which the shadow maps lie. */ right: 1, up: 2,
  /** Light of the sun on something that faces it. w: 1 when there are shadow maps to read. */ power: 3,
  /** Each shadow map: its middle along right and up, how far towards the sun it begins, half its width. */ maps: 4,
  /** The same for the two maps of what stands above. */ over: 7,
  /** How bright the sky is overhead and near the horizon. */ top: 9, low: 10,
  /** The square around the rider in which the light was worked out: its corner, one over its side, how much it counts. */ near: 11,
  /** The height that heights in it are measured from, how many points it has along a side and how far they are apart. w: the height for the larger square. */ base: 12,
  /** The larger square in which only long shadows are known. */ wide: 13,
  /** What the ground throws back where nothing is known. */ ground: 14,
  /** w: how much the lamps in the map of night lights count. */ lamps: 15,
  /** The square with moving headlights: its corner, one over its side, how much it counts. */ beams: 16,
  /** The five nearest lamps, whose gleam lies on wet ground and varnish: where they are, how strong. Below zero if it has the colour in hue. */ gleam: 17,
  /** Colour of street lamps where they are not orange. w: whether lamps stand on bridges around here. */ hue: 22,
  /** Light of the sky on water and far mountains, as a multiple of that in town. */ apart: 23,
  /** The same for whatever faces up. w: how high the bridge is that the rider is on, 1e5 if there is none. */ flat: 24,
  /** Where long shadows are looked up, in the square around the rider and then in the larger one. A place times z less xy is where it lies in the square, from its middle; w: what has to be added to the height found there. Worked out by lit from the numbers above. */ long: 25,
};
export const lit = {
  all,
  set(k: number, x: number, y: number, z: number, w = all[k * 4 + 3]) { all[k * 4] = x; all[k * 4 + 1] = y; all[k * 4 + 2] = z; this.count(k, w); },
  /** Only the fourth number. */
  count(k: number, w: number) {
    all[k * 4 + 3] = w; if (k !== LIT.sun && k !== LIT.near && k !== LIT.wide && k !== LIT.base) return;
    const at = (k: number, i: number) => all[k * 4 + i], flat = Math.max(Math.hypot(at(LIT.sun, 0), at(LIT.sun, 2)), 0.001), rise = at(LIT.sun, 1) / flat;
    for (const [i, from] of [LIT.near, LIT.wide].entries()) {
      // Looked up a step and a half towards the sun, or every wall and roof would lie in its own shadow.
      const one = at(from, 2), step = 1.5 * (i ? 1 / (one * at(LIT.base, 1) + 1e-9) : at(LIT.base, 2)), known = at(from, 3) > 0.5;
      const middle = (a: number) => (known ? (at(from, a) - (at(LIT.sun, a * 2) / flat) * step) * one + 0.5 : 1);
      all.set([middle(0), middle(1), known ? one : 0, at(LIT.base, i * 3) - step * rise], (LIT.long + i) * 4);
    }
  },
};
/** How deep the shadow maps reach along the light, in metres, and how much of that lies towards the sun: a tower of 250 m throws a long shadow when the sun is low. */
export const DEEP = 1700, TOWARDS = 1200;
/** The heights above the ground for which light is known, in metres. */
export const LEVELS = [1.2, 6, 18, 50];

/** So many points of the grid along the side of the square around the rider, and how far they are apart. Phones get a coarser grid. */
export const POINTS = little ? 256 : 512, APART = little ? 5 : 2.5;
/** Points along the side of the map that shows what stands above, and of a shadow map. */
export const OVER = 256, SHARP = little ? 1024 : 2048, /** The same for the map that wide soft edges are read from. */ SOFT = little ? 256 : 512;
/** The heights above the ground for which the light of lamps is known. */
export const LAMP_AT = [0.3, 5.3];
/** Points along the side of the square with headlights, and how far they are apart. */
export const BEAMS = 256, BEAM = 0.5;
/** Beside them there is room for the lamps of bridges, in points twice as far apart as the others. Phones have none. */
export const ALOFT = POINTS * 2 >= BEAMS * 4;
const half = { type: THREE.HalfFloatType, depthBuffer: false };
/** The pictures that light is kept in. All materials read them, so each stays the same object and only what is in it changes. */
export const kept = {
  /** For each of the four levels, side by side: how much sky is open and where, what is thrown back, and from where. */ around: new THREE.WebGLRenderTarget(POINTS * 2, POINTS * 2, { ...half, count: 3 }),
  /** Heights up to which there is shadow: left around the rider, right for the whole town. */ long: new THREE.WebGLRenderTarget(POINTS * 2, POINTS, { ...half, format: THREE.RedFormat }),
  /** Lights of the night, see scene/lamps.ts. Below the colours, above them where the light comes from; left near the ground, right higher up. In the last rows the same for headlights, and for lamps on bridges, there with the height of the bridge in the fourth number of the colour. */ lamps: new THREE.WebGLRenderTarget(POINTS * 2, POINTS * 2 + BEAMS, half),
  /** For the first two shadow maps, side by side: how much of a spot is covered, how high that stands and its square (both times the first), and in a the highest thing above the spot. */
  over: new THREE.WebGLRenderTarget(SOFT * 2, SOFT, { ...half, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }),
};
// Three makes copies of the textures of its own materials, unless they don't look like textures to it.
const read = (t: THREE.Texture) => { (t as { isTexture: boolean }).isTexture = false; return { value: t }; };

const glsl = (v: number) => v.toFixed(9);
/** Rows of the map of night lights. */
const ROWS = POINTS * 2 + BEAMS;
const LIGHTS = /* glsl */ `
uniform vec4 uLxAll[${N}]; uniform sampler2D uLxOpen, uLxBack, uLxWay, uLxLong, uLxOver, uLxLamps; uniform mat4 projectionMatrix;
/** Another number for each point of the picture, and for each picture while it is smoothed over time. */
float lxGrain() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + dot(projectionMatrix[2].xy, vec2(7919., 6101.))); }
/** The highest point at a place that still lies in the shadow of something. */
float lxShaded(vec2 p) {
  vec4 at = uLxAll[${LIT.long}]; vec2 u = p * at.z - at.xy; bool near_ = max(abs(u.x), abs(u.y)) < .49; if (!near_) { at = uLxAll[${LIT.long + 1}]; u = p * at.z - at.xy; }
  return max(abs(u.x), abs(u.y)) < .49 ? at.w + textureLod(uLxLong, vec2(u.x * .5 + (near_ ? .25 : .75), u.y + .5), 0.).r : -1e4;
}
/** Light from all around that falls on a point p with the direction n, and what can be seen from there: open is the sky, back the light thrown back by what hides it, way where most of that comes from. */
struct LxAround { vec4 open; vec3 back; vec3 way; };
LxAround lxAround(vec3 p, vec3 flat_) {
  vec4 q = uLxAll[${LIT.near}]; vec3 ground = uLxAll[${LIT.ground}].rgb; float high = p.y - uLxAll[${LIT.base}].x; LxAround o;
  // Where nothing is known: more sky the higher up.
  float free = mix(.72, 1., smoothstep(0., 60., high)); o.open = vec4(0., .5 * free, 0., free); o.back = ground * (1. + .5 * (1. - free)); o.way = vec3(0., -.42, 0.);
  // Read a little in front of a wall, not in it.
  vec2 u = (p.xz + flat_.xz * ${glsl(APART * 0.9)} - q.xy) * q.z, rim = min(u, 1. - u); float in_ = q.w * smoothstep(.0, .05, min(rim.x, rim.y));
  if (in_ > .001) {
    vec2 c = clamp(u * .5, ${glsl(0.375 / POINTS)}, ${glsl(0.5 - 0.375 / POINTS)}); high -= textureLod(uLxWay, c, 0.).a; float l = dot(clamp((high - vec3(${LEVELS.slice(0, 3).map(glsl)})) * vec3(${LEVELS.slice(1).map((v, i) => glsl(1 / (v - LEVELS[i])))}), 0., 1.), vec3(1.));
    // A roof takes its light from the level above it: the one below is inside the house.
    if (flat_.y > .6 && high > 2.5) l = ceil(l);
    float i = min(floor(l), 2.), f = l - i, j = fract(i * .5); vec2 A = c + vec2(j, (i * .5 - j) * .5), B = c + vec2(.5 - j, floor(i * .5 + .5) * .5);
    // None of these pictures has smaller copies. Asked for the full one by name, they can be read in any branch without all of them being read each time.
    vec4 open = mix(textureLod(uLxOpen, A, 0.), textureLod(uLxOpen, B, 0.), f), back = mix(textureLod(uLxBack, A, 0.), textureLod(uLxBack, B, 0.), f); float above = smoothstep(50., 160., high); back = mix(back, vec4(ground, 1.), above * vec4(.6, .6, .6, 1.));
    // back.a: how much of that light trees let through. To the leaves of a crown more of it comes than to the ground under it.
    #ifdef LEAF
      open *= mix(1., back.a, .2);
    #else
      open *= back.a;
    #endif
    open = mix(open, vec4(0., .5, 0., 1.), above); o.open = mix(o.open, open, in_); o.back = mix(o.back, back.rgb, in_); o.way = mix(o.way, mix(textureLod(uLxWay, A, 0.).xyz, textureLod(uLxWay, B, 0.).xyz, f), in_);
  }
  return o;
}
/** Deep blue from straight above, paler from the side: a narrow street sees only the first. */
vec3 lxSkyOf(float open) { return mix(uLxAll[${LIT.top}].rgb, uLxAll[${LIT.low}].rgb, .15 + .45 * open); }
/** Between houses light goes back and forth: the less sky there is, the more often what comes in is thrown on before it is lost. */
vec3 lxLightOn(LxAround o, vec3 n) { float more = 1. / mix(.3, 1., clamp(o.open.w, 0., 1.)); return PI * (lxSkyOf(o.open.w) * mix(vec3(1.), uLxAll[${LIT.flat}].rgb, clamp(n.y, 0., 1.)) * max(o.open.w * .5 + dot(o.open.xyz, n), 0.) * more + o.back * max(.5 + dot(o.way, n), 0.) * mix(1., more, .7)); }
/** For windows: the light that comes from the houses in the direction r, and how high their roofs reach, height over distance. */
vec4 lxAcross(vec3 p, vec3 n, vec3 r) {
  LxAround o = lxAround(p, n); vec2 d = r.xz / max(length(r.xz), 1e-3); float hidden = clamp(1. - o.open.w - 2.2 * dot(o.open.xz, d), .02, .97);
  return vec4(o.back * clamp(1. + 1.5 * dot(o.way.xz, d), .4, 2.), hidden / sqrt(1. - hidden * hidden));
}
/** Light of lamps, windows and headlights. way: where it comes from on average, the longer the clearer. */
vec3 lxLampOn(vec3 colour, vec4 way, vec3 n) { vec3 to = way.xyz / max(way.w, 1e-4);
  #ifdef LEAF
    return colour * .5;
  #else
    return colour * max(dot(to, n) + .3 * (1. - length(to)), 0.);
  #endif
}
vec3 lxLamps(vec3 p, vec3 flat_, vec3 n) {
  vec3 sum = vec3(0.); vec4 q = uLxAll[${LIT.near}], m = uLxAll[${LIT.beams}]; float on = uLxAll[${LIT.lamps}].w * q.w; if (on <= 0.) return sum;
  vec2 u = (p.xz + flat_.xz * ${glsl(APART * 0.5)} - q.xy) * q.z, e = abs(u - .5); if (max(e.x, e.y) > .495) return sum;
  float up = p.y - uLxAll[${LIT.base}].x, high = up - textureLod(uLxWay, u * .5, 0.).a, f = clamp((high - ${glsl(LAMP_AT[0])}) * ${glsl(1 / (LAMP_AT[1] - LAMP_AT[0]))}, 0., 1.); vec2 c = u * vec2(.5, ${glsl(POINTS / ROWS)}), r = vec2(.5, 0.), a = vec2(0., ${glsl(POINTS / ROWS)});
  f *= f; // under a lamp it gets brighter faster and faster on the way up
  if (high < 18.) sum = lxLampOn(mix(textureLod(uLxLamps, c, 0.).rgb, textureLod(uLxLamps, c + r, 0.).rgb, f), mix(textureLod(uLxLamps, c + a, 0.), textureLod(uLxLamps, c + a + r, 0.), f), n) * (1. - smoothstep(7., 18., high));
  vec2 v = (p.xz - m.xy) * m.z, small = vec2(${glsl(BEAMS / (POINTS * 2))}, ${glsl(BEAMS / ROWS)}), to = vec2(${glsl(BEAMS / (POINTS * 2))}, 0.); e = abs(v - .5);
  // Headlights belong to the level the rider is on.
  float own = uLxAll[${LIT.flat}].w, low = own < 9e4 ? abs(p.y - own) : high;
  if (m.w > 0. && low < 4. && max(e.x, e.y) < .49) { vec2 d = vec2(0., ${glsl(POINTS * 2 / ROWS)}) + v * small; sum += lxLampOn(textureLod(uLxLamps, d, 0.).rgb, textureLod(uLxLamps, d + to, 0.), n) * (1. - smoothstep(.8, 2.6, low)); }
  ${ALOFT ? `if (uLxAll[${LIT.hue}].w > 0.) {
    vec2 d = vec2(.5, ${glsl(POINTS * 2 / ROWS)}) + u * small; vec4 hue = textureLod(uLxLamps, d, 0.), way = textureLod(uLxLamps, d + to, 0.); float over = up - hue.a / max(way.w, 1e-4);
    sum += lxLampOn(hue.rgb, way, n) * smoothstep(-2.5, -1., over) * (1. - smoothstep(6., 10., over));
  }` : ''}
  // Several lights on one spot add up. The more there is, the less another one adds, so that no road turns white and no coat glows.
  float most = max(sum.r, max(sum.g, sum.b)), over = max(most - 2., 0.); return sum * on * (most - over + over / (1. + over * .5)) / max(most, 1e-4);
}
`;

// Turn the whole spiral once per pixel. Its first n points fill a disc of radius sqrt(n).
const disc = Array.from({ length: 9 }, (_, i) => [Math.cos(i * 2.399963), Math.sin(i * 2.399963)].map((v) => glsl(v * Math.sqrt(i + 0.5))));
/** On Windows Direct3D compiles the shaders. It leaves a loop as it is and takes long for the same thing written out, while a Mac draws the loop more slowly. */
const windows = /Windows/.test(globalThis.navigator?.userAgent ?? '');
/** Looks at one shadow map, written out one by one. */
const looks = (map: number, from: number, to: number) => disc.slice(from, to).map(([x, y]) => `texture(directionalShadowMap[${map}], at + ox * ${x} + oy * ${y})`).join(' + ');
/** The sun behind three shadow maps. Heights along the light are measured towards the sun. thin: for blades of grass, with two looks and without the wide soft edges. */
export const shadows = (thin = false) => /* glsl */ `
/** How far below the top of whatever shades it the last point asked for lies, in metres along the light. */
float lxDeep = 0.;
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 2
uniform sampler2DShadow directionalShadowMap[NUM_DIR_LIGHT_SHADOWS];
/** A wide soft edge. u: the place in the map from 0 to 1, side: which of the two maps, t: height of the surface along the light, r: width of the edge as a part of the map. */
float lxVeil(vec2 u, float side, float t, float r) {
  float lod = clamp(log2(r * ${glsl(SOFT * 0.9)}), 0., 4.5); vec2 a = clamp(u - r * .6, .01, .99), b = clamp(u + r * .6, .01, .99); u = clamp(u, .01, .99); vec3 x = (vec3(a.x, u.x, b.x) + side) * .5;
  vec3 m = (textureLod(uLxOver, vec2(x.z, u.y), lod).rgb + textureLod(uLxOver, vec2(x.y, b.y), lod).rgb + textureLod(uLxOver, vec2(x.x, u.y), lod).rgb + textureLod(uLxOver, vec2(x.y, a.y), lod).rgb + textureLod(uLxOver, vec2(x.y, u.y), lod).rgb) * .2;
  if (m.x < .002) return 1.;
  // Whatever covers the spot shades it, if it stands above the surface: by Chebyshev, from its mean height and how much that varies.
  float mid = m.y / m.x, vary = max(m.z / m.x - mid * mid, 6e-5), d = max(mid - t / 256., 0.);
  return 1. - m.x * (1. - smoothstep(.3, 1., vary / (vary + d * d)));
}
/** Part of the sun that reaches the point p of a surface with the direction n. */
float lxShadow(vec3 p, vec3 n) {
  vec3 q = vec3(dot(p, uLxAll[${LIT.right}].xyz), dot(p, uLxAll[${LIT.up}].xyz), dot(p, uLxAll[${LIT.sun}].xyz)), m = vec3(dot(n, uLxAll[${LIT.right}].xyz), dot(n, uLxAll[${LIT.up}].xyz), dot(n, uLxAll[${LIT.sun}].xyz));
  if (m.z < 0.) m = -m; // the back of a leaf
  // slope: how the surface itself rises towards the sun, so that it does not shade itself.
  vec2 slope = clamp(-m.xy / max(m.z, .1), -7., 7.), a = abs(q.xy - uLxAll[${LIT.maps}].xy), b = abs(q.xy - uLxAll[${LIT.maps + 1}].xy); float turn = lxGrain(), rim = .92 + fract(turn * 7.31) * .06;
  bool first = max(a.x, a.y) < rim * uLxAll[${LIT.maps}].w, second = first || max(b.x, b.y) < rim * uLxAll[${LIT.maps + 1}].w;
  // c: the map that is read, r: width of the soft edge in metres, other: what is known from elsewhere, and how much of it counts.
  vec4 c = first ? uLxAll[${LIT.maps}] : second ? uLxAll[${LIT.maps + 1}] : uLxAll[${LIT.maps + 2}]; float texel = c.w * ${glsl(2 / SHARP)}, r = .5, other = 1., part${thin ? ', many = 2.' : ', many = 5.'};
  if (second) {
    // How far above does the thing that throws the shadow stand? The farther, the softer its edge.
    vec4 o = first ? uLxAll[${LIT.over}] : uLxAll[${LIT.over + 1}]; float side = first ? 0. : 1., known = step(1e-6, o.w), k = .5 / max(o.w, .001); vec2 w = clamp((q.xy - o.xy) * k + .5, .003, .997);
    float high = (textureLod(uLxOver, vec2((w.x + side) * .5, w.y), 0.).a + o.z - q.z) * known; lxDeep = max(high, 0.);
    r = clamp(high * uLxAll[${LIT.sun}].w, texel * 1.3, first ? 1.1 : 2.6);
    ${thin ? 'part = 0.;' : `if (r >= texel * 2.5) many = 9.; part = smoothstep(${glsl(2.5 / SOFT)}, ${glsl(5 / SOFT)}, r * k) * known; if (part > 0.) other = lxVeil(w, side, q.z - o.z, r * k);`}
  } else {
    vec2 d = abs(q.xy - c.xy); float below = lxShaded(p.xz) - p.y; lxDeep = max(below, 0.);
    other = 1. - smoothstep(-1.2, 1.2, below); part = smoothstep(.88, 1., max(d.x, d.y) / c.w);
  }
  if (part >= 1.) return other;
  float k = .5 / c.w, s, t = turn * 6.283185, lift = .012 + texel * (.35 + .8 * (abs(slope.x) + abs(slope.y))); vec2 v = vec2(cos(t), sin(t)) * (r * inversesqrt(many)), w = vec2(-v.y, v.x);
  // at: the place in the map and its height, ox and oy: one step along the disc and across.
  vec3 at = vec3((q.xy - c.xy) * k + .5, (c.z - q.z - lift) * ${glsl(1 / DEEP)}), ox = vec3(v * k, dot(v, slope) * -${glsl(1 / DEEP)}), oy = vec3(w * k, dot(w, slope) * -${glsl(1 / DEEP)});
  ${windows && !thin ? `s = 0.; vec2 e = vec2(1., 0.);
  for (int i = 0; i < 9; i++) {
    if (float(i) >= many) break; vec3 l = at + (ox * e.x + oy * e.y) * sqrt(float(i) + .5); e = mat2(${glsl(Math.cos(2.399963))}, ${glsl(Math.sin(2.399963))}, ${glsl(-Math.sin(2.399963))}, ${glsl(Math.cos(2.399963))}) * e;
    if (first) s += texture(directionalShadowMap[0], l); else if (second) s += texture(directionalShadowMap[1], l); else s += texture(directionalShadowMap[2], l);
  }` : [0, 1, 2].map((map) => `${['if (first)', 'else if (second)', 'else'][map]} { s = ${looks(map, 0, thin ? 2 : 5)};${thin || map > 1 ? '' : ` if (many > 5.) s += ${looks(map, 5, 9)};`} }`).join('\n  ')}
  return mix(s / many, other, part);
}
#else
float lxShadow(vec3 p, vec3 n) { float below = lxShaded(p.xz) - p.y; lxDeep = max(below, 0.); return (1. - smoothstep(-1.5, 1.5, below)); }
#endif
`;

const chunk = THREE.ShaderChunk as Record<string, string>;
// Fills in place of three's own: one sun, no light that is the same everywhere.
chunk.lights_pars_begin += LIGHTS;
chunk.shadowmap_pars_vertex = ''; chunk.shadowmap_vertex = '';
chunk.shadowmap_pars_fragment = shadows();
{
  const from = chunk.lights_fragment_begin, sun = from.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'), after = from.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )'), rest = from.indexOf('#if defined( RE_IndirectDiffuse )');
  if (sun < 0 || after < sun || rest < after) throw new Error('three has changed its light code');
  // Of the nearest lamps only the gleam: what they throw on things is in the map of night lights already. They are no lights of three's, because all shaders would have to be made anew at nightfall.
  chunk.lights_fragment_begin = `${from.slice(0, sun)}
vec3 litAt = cameraPosition + (vec4(-vViewPosition, 0.) * viewMatrix).xyz, litFlat = cross(dFdx(vViewPosition), dFdy(vViewPosition)); litFlat *= (dot(litFlat, vViewPosition) < 0. ? -1. : 1.) * inversesqrt(max(dot(litFlat, litFlat), 1e-24)); litFlat = (vec4(litFlat, 0.) * viewMatrix).xyz;
vec3 litTurn = (vec4(geometryNormal, 0.) * viewMatrix).xyz;
#ifdef SHEET
  litFlat = litTurn;
#endif
LxAround litAround = lxAround(litAt, litFlat);
#ifdef INSIDE
  litAround = LxAround(vec4(0.), vec3(0.), vec3(0.));
#endif
#ifdef RE_Direct
  {
    float sun_ = 0.;
    #if NUM_DIR_LIGHTS > 0
    #ifdef LEAF
      float facing = 1.;
    #else
      float facing = smoothstep(-.03, .05, dot(litFlat, uLxAll[${LIT.sun}].xyz)) * step(0., dot(geometryNormal, directionalLights[0].direction));
    #endif
    #ifdef FLAT
      // The picture of a crown on a card. own_: how far to step towards the sun out of its own shadow, then what part of the sun the crown itself lets through there, how deep inside it that is, and 0 for wood.
      sun_ = (receiveShadow ? lxShadow(litAt + uLxAll[${LIT.sun}].xyz * own_.x, litFlat) : 1.) * own_.y; lxDeep += own_.z;
    #else
      sun_ = facing > 0. && receiveShadow ? facing * lxShadow(litAt, litFlat) : facing;
    #endif
    #endif
    // Of the nearest lamps only the gleam: what they throw on things is in the map of night lights already. They are no lights of three's, because all shaders would have to be made anew at nightfall.
    // The sun comes last in the same loop, because Direct3D compiles the long RE_Direct anew for each place that calls it, and that is what people wait for at the start.
    #if defined( INSIDE ) || defined( LAMBERT )
      const int first_ = 5;
    #else
      int first_ = uLxAll[${LIT.lamps}].w > 0. ? 0 : 5;
    #endif
    for (int i = first_; i < 6; i++) {
      vec3 litSoFar = reflectedLight.directDiffuse; float much = sun_; directLight.visible = true;
      if (i < 5) {
        vec4 one = uLxAll[${LIT.gleam} + i]; vec3 to = (viewMatrix * vec4(one.xyz, 1.)).xyz + vViewPosition; float away = length(to), edge = clamp(1. - pow(away / 34., 4.), 0., 1.); much = abs(one.w) * edge;
        directLight.direction = to / away; directLight.color = (one.w < 0. ? uLxAll[${LIT.hue}].rgb : vec3(1., .584, .254)) * much * edge * pow(away, -1.4);
      }
      #if NUM_DIR_LIGHTS > 0
        else { directLight.direction = directionalLights[0].direction; directLight.color = directionalLights[0].color; directLight.color *= sun_; }
      #endif
      if (much > 0.) RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
      if (i < 5) reflectedLight.directDiffuse = litSoFar;
    }
    #if defined( LEAF ) && NUM_DIR_LIGHTS > 0
      // The sun shines through leaves, most of all when you look towards it. Inside the crown a little of it comes from leaf to leaf, less with every metre.
      float behind = max(-dot(litFlat, uLxAll[${LIT.sun}].xyz) * sign(dot(litFlat, normalize(cameraPosition - litAt))), 0.), to = max(dot(normalize(litAt - cameraPosition), uLxAll[${LIT.sun}].xyz), 0.);
      float thin = .3 + .7 * abs(vShade);
      #ifdef FLAT
        behind = .25 - .25 * dot(litFlat, uLxAll[${LIT.sun}].xyz); thin *= own_.w; // its leaves face all ways, not only yours
      #endif
      to *= to * to; reflectedLight.directDiffuse += directionalLights[0].color * diffuseColor.rgb * vec3(1.05, 1.1, .45) * RECIPROCAL_PI * thin * (sun_ * (.16 + .5 * behind + .9 * to) + exp(-.3 * lxDeep) * (.2 + .4 * to));
    #endif
  }
#endif
#if defined( RE_IndirectDiffuse )
  vec3 irradiance = lxLightOn(litAround, litTurn);
  #ifndef INSIDE
    irradiance += lxLamps(litAt, litFlat, litTurn);
  #endif
  #ifdef LEAF
    vec3 other = lxLightOn(litAround, -litTurn) * vec3(.85, .95, .5); // a leaf is thin: what falls on its other side comes through
    #ifdef FLAT
      other *= min(own_.w, 1.);
    #endif
    irradiance += other;
  #endif
#endif
#if defined( RE_IndirectSpecular )
  vec3 radiance = vec3(0.), clearcoatRadiance = vec3(0.);
#endif
`;
  // Mirrored light: the sky only where it can be seen, otherwise what stands in front of it.
  chunk.lights_fragment_maps = /* glsl */ `
#if defined( RE_IndirectDiffuse ) && defined( USE_LIGHTMAP )
  irradiance += texture2D(lightMap, vLightMapUv).rgb * lightMapIntensity;
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
  { vec3 r = (vec4(reflect(-geometryViewDir, geometryNormal), 0.) * viewMatrix).xyz; float seen = smoothstep(.22, .8, litAround.open.w * .5 + 1.5 * dot(litAround.open.xyz, r) + .12 * (1. - material.roughness));
    // getIBLRadiance() of three's, without turning the same direction into the world a second time.
    radiance += mix(litAround.back * max(.5 + 1.5 * dot(litAround.way, r), .1), textureLod(envMap, envMapRotation * normalize(mix(r, litTurn, pow4(material.roughness))), roughnessToMip(material.roughness)).rgb * envMapIntensity, seen); }
  #ifdef USE_CLEARCOAT
    clearcoatRadiance += getIBLRadiance(geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness);
  #endif
#endif`;
}
for (const k of ['standard', 'physical', 'lambert'] as const) Object.assign(THREE.ShaderLib[k].uniforms, { uLxAll: { value: all }, uLxOpen: read(kept.around.textures[0]), uLxBack: read(kept.around.textures[1]), uLxWay: read(kept.around.textures[2]), uLxLong: read(kept.long.texture), uLxOver: read(kept.over.texture), uLxLamps: read(kept.lamps.texture) });
