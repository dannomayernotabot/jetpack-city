import * as THREE from 'three';
import { back, moving } from '../scene/film/marks';
import { LIT } from '../scene/light';
import { NOISE, patch } from '../scene/materials';
import { smooth } from '../shared/geo';
import { keepStirring, WATER, water } from '../scene/water';
import type { Frame } from './frame';
import type { Break } from './types';

// How the water of a breaking wave looks. Where it is flat this is the sea of scene/water.ts to the last digit, so that the two meet without a seam.
// What a wave adds: it stands up, so it mirrors the sky from the side and the water in front of it; its thin parts let the sun through; foam lies on
// it, is stretched up the face with the water and hangs down with the lip; and behind the lip it is dark but for the light from the mouth.
//
// Every point carries: q, where this water lay before the wave lifted it (metres along the crest and towards the shore), so that whatever lies on it
// moves as water does; kind: fresh foam, old foam, how thin the water is, how much of the sky it sees; state: whether the sun gets there, how the face
// is stretched, how high the foam boils, and how torn the edge of the lip is there; go: how far it has come since the last picture, to the shore and up.

export const colourOf = (c: number, k = 0.55) => new THREE.Color(...[16, 8, 0].map((s) => (((c >> s) & 255) / 255) ** 2.2 * k) as [number, number, number]);
/** Metres that the largest number in go and in the boiling of the foam stand for. */
export const GO = 2, BOIL = 4;

/**
 * For a place on the flats in front of a wave. What it mirrors is found in the last picture, but at the rim of that there is nothing to be found, and water that mirrors the sky
 * where a wave stands looks like a hole in it. So everybody knows roughly where the crest is and how high: uWall is how far from the line-up, how high, where its lip falls, and how far ahead of that it is half as high.
 */
const WALL = /* glsl */ `uniform vec4 uWall; uniform vec3 uAlong, uAhead; uniform vec2 uBase; uniform float uSea; vec3 green_, white_side;
vec3 wall_(vec3 at, vec3 r, vec3 c) {
  vec2 d = at.xz - uBase; float out_ = dot(r.xz, uAhead.xz), far = dot(d, uAhead.xz) - uWall.x; if (uWall.y < .1 || out_ > -.02 || far < 0.) return c;
  float t = far / -out_, u = dot(d, uAlong.xz) + dot(r.xz, uAlong.xz) * t - uWall.z, k = max(u, 0.) / uWall.w, high = uWall.y * (u > 0. ? 1. / (1. + k * k) : .66) * smoothstep(-90., -30., u + uWall.z), y = at.y - uSea + max(r.y, 0.) * t;
  return mix(c, mix(white_side, green_, smoothstep(-.35, .1, u / uWall.y + .6 * y / uWall.y)), (1. - smoothstep(.7, 1.05, y / max(high, .01))) * (1. - smoothstep(.04, .22, (at.y - uSea) / uWall.y)));
}`;
/** The water of the sea, only that the mirror knows about the wave, and that the last picture has soft rims on all sides. */
const SEA = `${WALL}\n${WATER.replace('* step(0., u.y); if (ok', '* smoothstep(0., .12, u.y); if (ok').replace('vec3 c = skyFrom(r, clamp(sg * 1.5, .06, .4)), sum', 'vec3 c = wall_(at, r, skyFrom(r, clamp(sg * 1.5, .06, .4))), sum')}`;
/** What lives in the water shines when it is thrown about: deep blue, and where there is much of it nearly white. */
export const SHINE = /* glsl */ `vec3 shine_(float x) { return mix(vec3(.008, .1, .95), vec3(.05, .52, 1.), clamp(x, 0., 1.)) * x; }`;
/** What is left of the light where the surfer is, by colour: all of it out in the open, little and green under the lip. A uniform for whatever is with him; Water sets it. */
export const shelter = { value: new THREE.Color(1, 1, 1) };
/**
 * The sun in the ripples of a place p: points, as small as one can just see them from here, each on a ripple of its own that turns to the sun for a moment. much: how much of the sun there is at all; dx, dy: how p
 * changes from one point of the picture to the next. Two sizes of them are mixed, so that none appears or goes while one comes closer.
 */
const STARS = /* glsl */ `
float stars_(float much, vec2 p, vec2 dx, vec2 dy) {
  float all = much / (1. + much * .9), px = pow(max(dot(dx, dx) * dot(dy, dy), 1e-16), .25), near_ = 1. - smoothstep(.25, 1.6, px); if (near_ <= 0. || much < .003) return all;
  float o = -log2(5.5 * px), turn = dx.x * dy.y - dx.y * dy.x, sum = 0.; mat2 back_ = mat2(dy.y, -dx.y, -dy.x, dx.x) / (abs(turn) < 1e-10 ? 1e-10 : turn);
  for (int i = 0; i < 2; i++) {
    float f = exp2(floor(o) - float(i)); vec2 g = p * f, c = floor(g); float a = h21(c + 17.3 * float(i)), b = h21(c.yx + 5.7), t = fract(a * 7. + b * 3. + uTime * (.9 + 1.5 * b)); vec2 e = back_ * ((g - c - .25 - .5 * vec2(a, b)) / f);
    sum += step(fract(a * 13. + b * 5.), all * 1.15) * exp(-1.5 * dot(e, e)) * smoothstep(0., .15, t) * (1. - smoothstep(.2, .6, t)) * (i == 0 ? fract(o) : 1. - fract(o)) * (.4 + b);
  }
  return mix(all, all * .035 + sum * 1.6, near_);
}`;
/**
 * Ripples bend the light that goes through them. much says how far it is thrown sideways until it lands, in the measure of the picture of ripples.
 * From how they lean here and a little farther on follows how far apart two neighbouring rays land: 1 as far as they were, and 0 where they meet and it is bright.
 */
const GATHER = /* glsl */ `
float gather_(sampler2D ripples, vec2 p, vec2 dx, vec2 dy, vec2 much) {
  const float E = .0078; vec4 o = textureGrad(ripples, p, dx, dy), a = textureGrad(ripples, p + vec2(E, 0.), dx, dy) - o, b = textureGrad(ripples, p + vec2(0., E), dx, dy) - o;
  vec2 x = (a.xy + a.zw) * much.x / E, y = (b.xy + b.zw) * much.y / E; return abs((1. - x.x) * (1. - y.y) - x.y * y.x);
}`;
/** Places where something has just hit the water: where that is on it, how wide, how white. */
export const SPLASHES = 3;

const SHADE = /* glsl */ `
  { vec3 v = normalize(cameraPosition - vAt), N = normalize(vN), Tu = normalize(uAlong - N * dot(N, uAlong)), Tn = cross(N, Tu) * uHand, l = vec3(0., 1., 0.), sun = vec3(0.);
    float away_ = length(vViewPosition); vec2 wx = dFdx(vAt.xz), wy = dFdy(vAt.xz), qx = dFdx(vQ), qy = dFdy(vQ); float px = max(length(dFdx(vAt)), length(dFdy(vAt))), tilt = 1. - smoothstep(.96, .999, N.y), steep = 1. - smoothstep(.5, .95, N.y), fresh = vKind.x, thin = vKind.z, open_ = vKind.w, lit_ = vState.x;
    vec2 q = vQ, here_ = vAt.xz - uBase; here_ = vec2(dot(here_, uAlong.xz), dot(here_, uAhead.xz));
    // Around the rim everything that the sea elsewhere does not have fades away.
    float edge_ = smoothstep(3., 42., min(min(here_.x - uRim.x, uRim.y - here_.x), min(here_.y - uRim.z, uRim.w + uSlant * here_.x - here_.y)));
    float wide_ = max(uPile, 1.); // on a giant everything that is drawn up is wider
    // Everything that lies on the water or shapes it, at three sizes: round where it is flat, and drawn up the face where that is steep.
    vec4 big = texture(uLace, q * .027 + .2), a = texture(uLace, q * .19, -.4), b = texture(uLace, mat2(.8, .6, -.6, .8) * q * .83 + .31, -.4), c_ = texture(uLace, mat2(.6, -.8, .8, .6) * q * 3.1 + .13, -.4), line = texture(uLace, vec2(q.x * .37, q.y * .07) / wide_ + .55, -.4), hung = texture(uLace, vec2(q.x * .83, q.y * .16) / wide_ + .15, -.4), hair = texture(uLace, vec2(q.x * 2.7, q.y * .47) + .65, -.4);
    vec3 s = wavesAt(uBase + q.x * uAlong.xz + q.y * uAhead.xz, 1.); float calm_ = mix(1., min(.8 * uTall, 1.45), steep); s *= vec3(calm_, calm_, calm_ * calm_);
    // Close by there are ripples on the ripples, two sizes of them, and lanes without any. They run before the wind, which blows up the face.
    { float near_ = uFine * edge_ * (1. - .7 * thin) * (1. - smoothstep(.006, .04, px)); if (near_ > 0.) { vec2 f = vec2(-q.y, q.x), fx = vec2(-qx.y, qx.x), fy = vec2(-qy.y, qy.x); mat2 R = mat2(.94, .34, -.34, .94);
      vec2 t_ = textureGrad(uWaveB, f * 1.9, fx * 1.9, fy * 1.9).zw * .8 + textureGrad(uWaveB, R * f * 5.3, R * fx * 5.3, R * fy * 5.3).zw * .55; s.xy += (uAlong.xz * t_.y - uAhead.xz * t_.x) * min(uWind + .25, 1.3) * smoothstep(.25, .75, big.g) * calm_ * near_; } }
    vec3 S = Tu * dot(s.xy, uAlong.xz) + Tn * dot(s.xy, uAhead.xz);
    // Ribs in the direction in which the water is drawn up.
    S += (Tu * ((line.b - .5) * .3 + (hung.b - .5) * .24 + (hair.b - .5) * .16) + Tn * ((line.a - .5) * .05 + (hair.a - .5) * .05)) * max(vState.y, steep * .6) * (1. + .7 * thin) * (1. - smoothstep(.1, .8, px));
    vec3 sky = reflectedLight.indirectDiffuse / diffuseColor.rgb * uLxAll[${LIT.apart}].rgb, day = reflectedLight.directDiffuse / diffuseColor.rgb;
    #if NUM_DIR_LIGHTS > 0
      l = transformDirectionByInverseViewMatrix(directionalLights[0].direction, viewMatrix); sun = directionalLights[0].color;
    #endif
    float rise_ = vAt.y - uSea, shut = 1. - open_; vec3 beam = sun * RECIPROCAL_PI, flat_ = sky + beam * max(l.y, 0.);

    // Light out of the water: a deep colour where there is much of it, and where there is little the sun and the sky from the other side.
    float against = max(dot(-v, l), 0.); vec3 body = diffuseColor.rgb * (sky * mix(1., .3, shut) + day * lit_);
    // Water takes the red out of a low sun, so what comes through is never orange.
    vec3 clear_ = mix(beam, vec3(dot(beam, vec3(.2, .5, .3))), .75) * smoothstep(-.05, .15, l.y); thin *= .78 + .44 * line.g;
    // What is drawn up is not smooth. Light that comes through it or falls into a tube is gathered by the ripples into bright threads, as on the ground below.
    float threads_ = 1.; if (max(thin, shut) > .02) {
      vec2 k = vec2(.5, .12) / wide_; float far_ = .15 + .7 * smoothstep(.55, .9, line.g); threads_ = min(.8 / (.2 + gather_(uWaveB, q * k + vec2(.3, .1), qx * k, qy * k, k * far_ * wide_)), 3.);
      // Right in front of one there are finer threads between these.
      float near_ = uFine * (1. - smoothstep(.006, .016, px)); if (near_ > 0.) { k *= 2.7; threads_ *= mix(1., .25 + .7 * min(.8 / (.2 + gather_(uWaveB, q * k, qx * k, qy * k, k * far_ * .75 * wide_)), 3.), near_); }
      threads_ = threads_ * 1.35 / (1. + threads_ * .35) * exp((hung.g - .73) * 1.5 + (hair.g - .73) * 1.6 + (hung.b - .5) * .6 + (hair.b - .5) * .5);
    }
    body = body * mix(1., .6 + .8 * line.g, steep * .8) + uLip * (sky * .09 + clear_ * .02) * (.3 + .7 * open_) * tilt * (.5 + hung.g); body = mix(body, uLip * (clear_ * (.13 + .6 * pow(against, 4.)) + sky * .34) * (.42 + .58 * threads_), thin);

    // The higher up the thinner the whole of it, and the more it shines by itself.
    { float up_ = clamp(rise_ / max(uWall.y, .5), 0., 1.); body += uLip * (sky * .17 + clear_ * .075) * uTall * up_ * up_ * tilt * (.25 + .75 * open_) * (.7 + .6 * line.g); }

    // It plays on the walls of a tube.
    if (shut > .02) body += uLip * (sky * .1 + clear_ * (.03 + .32 * thin)) * mix(1., threads_ * threads_ * .6, .75) * shut * (.35 + open_);

    // Under the edge of a lip it is dim, but the foam all around throws some light there.
    body += uLip * sky * (.05 * shut + .2 * smoothstep(.1, -.5, N.y));
    float much_ = max(fresh, vKind.y);
    // Where it is shallow and clear one sees the ground: reef and sand, with the sun dancing on them.
    float bed = uBed.x * edge_ * smoothstep(.62, .97, N.y) * (1. - smoothstep(30., 90., away_)) * (1. - much_ * .8);
    if (bed > .004) {
      vec3 go_ = refract(-v, normalize(N - S * .5), .75); float deep_ = max(uBed.y - uBed.z * here_.y, 1.1) + max(rise_, -.6) * 1.2, way_ = deep_ / max(-go_.y, .3), far_ = 1. + .75 * way_ / away_; vec2 at_ = vAt.xz + go_.xz * way_, gx = wx * far_, gy = wy * far_;
      #define BED(p, k) textureGrad(uLace, (p) * k, gx * k, gy * k)
      vec4 A = BED(at_, .029), B = BED(at_ + 7., .17), C = BED(at_, .71); float stone = A.g * .25 + B.g * .45 + C.g * .3, reef = smoothstep(.47, .53, vnoise(at_ * .06) * .7 + (A.g - .67) * .9 + (stone - .67) * .5 + uBed.w * 1.1 - .32);
      vec2 lean_ = (B.ba - .5) * 1.3 + (C.ba - .5) * 1.1; float side_ = clamp(1. - dot(lean_, l.xz) * 1.7, .25, 2.);
      // Sand lies in small ridges, and coral stands in heads with dark gaps between them, some of it alive.
      float ridge = sin(dot(at_, vec2(13., 9.)) + A.g * 30. + B.g * 9.) * (1. - smoothstep(.02, .08, px)); vec3 sand = vec3(.64, .57, .42) * (.84 + .2 * C.g + .1 * ridge), coral = mix(vec3(.03, .045, .03), mix(vec3(.36, .28, .15), vec3(.33, .2, .15), smoothstep(.55, .8, A.r)), smoothstep(.3, .75, stone)) * side_;
      // The ripples above bend the light of the sun: where neighbouring rays meet on the ground it is bright. So it follows from how they lean, here and a little farther on.
      float sun_ = mix(min(.85 / (.13 + gather_(uWaveB, at_ * .3, gx * .3, gy * .3, vec2(.75 * .3))), 4.5), 1.2, smoothstep(.008, .045, px)); // from afar they are too small to be told apart
      vec3 ground = mix(sand, coral, reef), gone = exp(-uDim * (deep_ * 1.1 + way_));
      body = mix(body, ground * (sky * .75 + beam * max(l.y, 0.) * lit_ * (.25 + .65 * sun_)) * gone + (uDeep * 1.15 + uLip * vec3(.5, .8, 1.1) * .075) * flat_ * (1. - gone.g), bed); seen_ = bed * smoothstep(.05, .3, gone.g); sunk_ = far_;
    }

    // Much wind stirs it up, and it gets dull.
    { float dull = .55 * clamp(uWind - 1.1, 0., 1.) * edge_; body = mix(body, dot(body, vec3(.2, .6, .2)) * vec3(.62, 1., .92) * .9, dull); }

    // What it mirrors. sg, lean and shine as in waterLight, only that the water may stand upright.
    float sg = sqrt(s.z + 2e-4), low = max(dot(v, N), 0.), lean = sg * 1.05 * exp(-low / (sg * 2.2 + .01)); vec3 way = v - N * dot(v, N); way /= max(length(way), 1e-3);
    vec3 n = normalize(N - S + way * lean); float nv = dot(n, v), bent = .5 * (nv + sqrt(nv * nv + .0016)); n = normalize(n + v * (bent - nv)); nv = bent;
    float shine = .02 + .98 * pow(1. - nv, 5. * exp(-2.69 * sg)) / (1. + 22.7 * pow(sg, 1.5));
    vec3 r = reflect(-v, n); float down = smoothstep(.03, -.2, r.y) * tilt;
    green_ = mix(uDeep * 1.2, uLip * .16, .5) * (flat_ + sky); white_side = uFoam * (sky * .7 + beam * .35);
    vec3 other = mirrorAt(vAt, normalize(vec3(r.x, sqrt(r.y * r.y + 4e-4), r.z)), sg, away_), below = uDeep * flat_ * 1.2 + other * .1;
    // So much calm water would mirror the glare around the sun as one white pool. What is left of it is enough; the rest is in the sparks.
    { float glare = dot(other, vec3(.33)) / max(dot(sky, vec3(.33)) * 2.2, 1e-4); other /= 1. + edge_ * .4 * max(glare - 1., 0.); }
    other = mix(other, below, down);
    // In the tube the other wall is there, and the light of the mouth in the direction of the ride.
    other = mix(other, mix(body * .8 + uLip * sky * .05, other, smoothstep(.35, .95, dot(r, uAlong))), shut);
    vec3 c = mix(body, other, shine); seen_ *= 1. - shine;
    vec3 h = normalize(l + v); float hn = dot(h, N), var = s.z + .0005; vec3 off = (h - N * hn) / max(hn, .05) + S; float p = exp(-dot(off, off) / (2. * var)) / (6.2832 * var), f = .02 + .98 * pow(1. - max(dot(v, h), 0.), 5.);
    // What the sun or the moon draws on the water is bright, but never a white hole in the picture.
    float glint = stars_(p * f / (4. * pow(max(hn, .2), 4.) * max(low + sg * .6, .04)), q, qx, qy);
    c += sun * glint * smoothstep(-.02, .03, l.y) * mix(1., lit_ * smoothstep(-.05, .1, dot(N, l)), tilt);

    // Foam. The lace is cut so that just the share much stays white; far away the cut gets soft, until only the share is left.
    float much = max(max(fresh, vKind.y * mix(1., .8, edge_ * uBed.x)), .12 * vState.y * smoothstep(.3, .9, big.r) * smoothstep(.2, .8, line.r) * (1. - .7 * thin));
    // Inside of where the waves break there is always some left of those that have gone before, in lanes and patches.
    much = max(much, .17 * edge_ * smoothstep(-26., -4., here_.y) * smoothstep(-45., 5., here_.x) * smoothstep(.6, .84, texture(uLace, q.yx * vec2(.011, .019) + .6).g + .5 * (big.g - .73)) * (1. - .7 * tilt));
    // On the walls of a tube it hangs in threads.
    float hangs_ = shut * steep; much *= 1. - hangs_ * mix(.85, .4, smoothstep(.85, 1., fresh)); float falls_ = open_ * smoothstep(.45, .8, fresh); much *= 1. - .45 * thin * (1. - smoothstep(.1, .5, fresh)); for (int i = 0; i < ${SPLASHES}; i++) { vec4 w = uSplash[i]; if (w.w > 0.) { float d_ = length(q - w.xy) / w.z; much = max(much, w.w * (1. - smoothstep(.1, 1., d_ + (big.r - .5) * .6 + (b.r - .5) * .4))); } }
    // A gale tears the tops off the small waves, and lays what it has torn off in long lines.
    float gale = clamp(uWind - 1.1, 0., 1.) * edge_ * (1. - mix(.85, .3, clamp(uTall - 1., 0., 1.)) * tilt); if (gale > 0.) { vec2 w = q + vec2(-.8, 1.1) * uTime; much = max(much, gale * (.55 * smoothstep(.72, .95, texture(uLace, w * vec2(.019, .043)).g) * smoothstep(.35, .9, texture(uLace, w * vec2(.13, .21) + .4).g) + .26 * smoothstep(.6, 1., texture(uLace, q * vec2(.13, .011) + .2).r))); }
    // There is foam where there is a thread of every size that one can see from here. Each size by itself is spread evenly from 0 to 1, and so is what comes of all three.
    float up_ = max(vState.y, hangs_) * .9, even_ = 1. / sqrt(up_ * up_ + (1. - up_) * (1. - up_)); vec3 h3 = clamp((mix(vec3(a.r, b.r, c_.r), vec3(hung.r, hair.r, c_.r), up_) - .5) * vec3(even_, even_, 1.) + .5, 0., 1.), by = vec3(1., 1. - smoothstep(.02, .09, px), 1. - smoothstep(.004, .018, px));
    vec3 m3 = 1. - (1. - min(h3 * vec3(1., 1.25, 1.4) + vec3(0., .12, .25), 1.)) * by; float least = min(m3.x, min(m3.y, m3.z)); vec2 past_ = 1. - clamp((1. - (1. - least) / max(by.yz, .01) - vec2(.12, .25)) / vec2(1.25, 1.4), 0., 1.);
    float H = 1. - (1. - least) * past_.x * past_.y, soft = max(mix(.05, 1., smoothstep(.015, .4, px)), min(fwidth(H) * 1.2, 1.));
    much = clamp(much * 1.05 + (big.r - .5) * 2.6 * much * (1. - much), 0., 1.); much = mix(much, 1., falls_ * tilt * .9); // a lip that crumbles has no windows
    float over_ = H - 1. + much * (1. + soft), white_ = clamp(over_ / soft, 0., 1.);
    // A thread is a film of bubbles, and only where there is more of it is it white.
    float thick = smoothstep(.5, 1., fresh), veil_ = max(hangs_, thin * (1. - thick)); white_ *= mix(1., mix(.4, .15, veil_) + .6 * smoothstep(0., mix(.24, .45, veil_), over_), by.y);
    // Under it the water is full of bubbles and paler.
    c = mix(c, uLip * flat_ * .5, much * (1. - white_) * .35);
    // Where there is much of it it stands in heaps on heaps, like the top of a cloud, with dark gaps between them.
    float st_ = smoothstep(0., .5, max(up_, falls_ * steep)) * .85, afar_ = mix(1., .6, smoothstep(.01, .05, px)); vec2 lump = (big.ba - .5) * 2.8 * min(uPile, 1.5) + mix((a.ba - .5) * 2.9 + mat2(.8, -.6, .6, .8) * (b.ba - .5) * 1.4, vec2((line.b - .5) * 2.9 + (hung.b - .5) * 2.4 + (hair.b - .5) * 1.2, 0.) + (b.ba - .5) * 2.2, st_) + mat2(.6, .8, -.8, .6) * (c_.ba - .5) * 1.5;
    vec3 Nf = normalize(N - (Tu * lump.x + Tn * lump.y) * mix(.55, 1., thick) * afar_); float high = big.g * .25 + mix(a.g * .47 + b.g * .2, line.g * .33 + hung.g * .2 + hair.g * .14, st_) + c_.g * .08 + (c_.g - .73) * .15, hole = mix(1., smoothstep(.6, .87, high), mix(.5 + .45 * thick, 1., .7 - .7 * lit_ * open_) * afar_);
    vec3 pale_ = mix(sky * vec3(.9, 1., 1.07), vec3(dot(sky, vec3(.2, .6, .2))), .4 * lit_) * 2.1, bright = pale_ * max(.54 + .3 * Nf.y + mix(.55, .22, lit_ * open_) * dot(Nf - N, uAlong), .1) * mix(vec3(.38, .45, .5), vec3(1.08), hole) * mix(1., .5, shut) + uLip * sky * .07 * shut + beam * lit_ * max(dot(Nf, l), 0.) * smoothstep(-.2, .35, dot(N, l)) * mix(.6, 1., hole) * 2.5 + clear_ * (.05 + .3 * open_ * hole + .5 * pow(against, 4.) * thin);
    bright *= mix(vec3(1.), .25 + uTint, shut * .8);
    // Threads on glass that the light comes through take its colour.
    bright = mix(bright, body * 1.5 + bright * .4, veil_ * .7);
    c = mix(c, bright * mix(uFoam, vec3(.95), mix(.35, 1., hole * lit_)), white_ * mix(.82, 1., thick));
    // At night small living things shine where the water is stirred: most of all where it has just been thrown about, and around whoever rushes through them.
    if (uGlow > 0.) {
      vec3 off_ = vAt - uHim.xyz; float him = uHim.w * exp(-dot(off_, off_) * .55) * (.35 + .9 * line.r), spark = smoothstep(.93, 1., c_.r) * (1. - smoothstep(.01, .08, px)) * (.5 + .5 * sin(uTime * 3.1 + q.x * 5. + q.y * 7.));
      float deep_ = high * high * high * 2.4, stir = white_ * (.03 + fresh * (.015 + .3 * deep_)) + .2 * vState.z * fresh * deep_ + him * (.35 + .6 * white_) + spark * (much * .6 + him + .05 * vState.y); c += uGlow * (shine_(stir) * mix(1., .6, shut) + uLip * vec3(.02, .3, 1.) * .03 * shut);
    }
    // A crumbling lip is threads and drops with light between them. To the picture's shade in the corners, see post.ts, it is a solid thing with black gaps. So it gets the even shade
    // of leaves there, as does the face below it, except around the surfer as far as his own shade reaches, and is made brighter by as much as that takes away.
    bare_ = max(step(.002, vState.w), smoothstep(.5, .9, open_) * smoothstep(.04, .16, rise_ / max(uWall.y, .5)) * smoothstep(.2, .4, steep) * step(2.4, distance(vAt, uHim.xyz)));
    bare_ = step(sift_(), bare_ * .999); c /= mix(vec3(1.), mix(vec3(.83), vec3(1.), .55 * smoothstep(.35, 1.6, dot(c, vec3(.3, .59, .11)) * 1.2)), bare_);
    outgoingLight = c; }`;

/** The ground that one sees through the water goes by more slowly than the water above it, so where there is more to be seen of that its way counts. */
const WAY = /* glsl */ `#include <fog_fragment>
  if (bare_ > .5) gMark.zw = vec2(1.15, 2.);
  if (seen_ > .5) { vec4 then_ = uPast * vec4(-vViewPosition * sunk_, 1.); gMark.xy = (vNow.xy / vNow.z - then_.xy / then_.w) * .5; }`;

/** How much of the ground one sees through the water of a break, how deep that is at the line-up, how much deeper with each metre out to sea, and how much of it is reef. */
export function groundOf(b: Break): [much: number, deep: number, slope: number, reef: number] {
  const { height, hollow, drift } = b.wave, clear = drift ? (b.warm ? 1 : 0.4) * (1 - smooth(5, 9, height)) : 0; return [clear, 1.1 + 0.42 * height, 0.022, 0.18 + 0.62 * smooth(0.45, 0.85, hollow)];
}
/** How fast red, green and blue get lost in each metre of this water: what its thin lip keeps comes far. */
export function dimOf(b: Break): [number, number, number] { const c = colourOf(b.colours.lip, 1), most = Math.max(c.g, c.b); return [0.36, 0.062 + 0.2 * (1 - c.g / most), 0.026 + 0.2 * (1 - c.b / most)]; }

export class Look {
  readonly material: THREE.MeshStandardMaterial; /** The colour of light that has come through the lip, its strongest part 1. */ readonly tint: THREE.Color;
  /** What changes from one picture to the next. All in the break frame, metres from the line-up, unless it says so. */
  readonly on = {
    /** How far the water has run past, and how much of that since the last picture. */ uRun: { value: new THREE.Vector4() },
    /** Where the crest is, how high, where its lip falls, and how far ahead of that it is half as high. */ uWall: { value: new THREE.Vector4(0, 0, 0, 1) },
    /** The sheet from here to there along the crest, as far out to sea, and as far to the shore, which changes along the crest. */ uRim: { value: new THREE.Vector4(-1, 1, -1, 1) }, uSlant: { value: 0 },
    /** Height of the still water in the world. */ uSea: { value: 0 },
    /** The surfer in the world, and how much he stirs the water. */ uHim: { value: new THREE.Vector4() }, uGlow: { value: 0 },
    uSplash: { value: Array.from({ length: SPLASHES }, () => new THREE.Vector4(0, 0, 1, 0)) },
  };
  /** fine: with what is only seen from close by, single sparks and the smallest ripples. */
  constructor(b: Break, f: Frame, lace: THREE.Texture, fine = true) {
    const m = moving(new THREE.MeshStandardMaterial({ envMapIntensity: 0, side: THREE.DoubleSide })); m.onBeforeRender = keepStirring; const deep = colourOf(b.colours.deep), lip = this.tint = colourOf(b.colours.lip, 1), to = new THREE.Vector3(f.nx, 0, f.nz);
    lip.multiplyScalar(1 / Math.max(lip.r, lip.g, lip.b));
    this.material = patch(m, 'surf', [/* glsl */ `attribute vec2 q, go; attribute vec4 kind, state; varying vec2 vQ; varying vec4 vKind, vState; varying vec3 vAt, vN; uniform float uTime, uHand, uPile; uniform vec3 uAlong, uAhead; uniform vec4 uRun; ${NOISE}
      float pile_(vec2 p) { float t = uTime * 1.5; p *= .6 / uPile; return vnoise(p * .36 + vec2(t * .07, -t * .1)) * .56 + vnoise(p + vec2(t * .2, -t * .3)) * .3 + vnoise(p * 2.6 + vec2(-t, t * .7)) * .14; }`, /* glsl */ `
      vQ = q + uRun.xy; vKind = kind; vState = state; vN = normal;
      if (state.z > 0.) { // the pile of foam boils, and its lumps have a light and a dark side
        float k = state.z * ${BOIL.toFixed(1)}, e = .3 * uPile, o = pile_(vQ), a = pile_(vQ + vec2(e, 0.)) - o, b = pile_(vQ + vec2(0., e)) - o; vec3 tu = normalize(uAlong - normal * dot(normal, uAlong));
        transformed += normal * k * (o - .42); vN = normalize(normal - (tu * a + cross(normal, tu) * uHand * b * .6) * k / e); }
      vAt = (modelMatrix * vec4(transformed, 1.)).xyz;
      vec3 moved_ = (uAhead * go.x + vec3(0., go.y, 0.)) * ${GO.toFixed(1)} - uAlong * uRun.z;`],
    [`varying vec2 vQ; varying vec4 vKind, vState; varying vec3 vAt, vN; uniform mat4 uPast; float seen_ = 0., sunk_ = 1., bare_ = 0.; uniform sampler2D uLace; uniform vec3 uDeep, uLip, uFoam, uDim, uTint; uniform vec4 uRim, uBed, uHim, uSplash[${SPLASHES}]; uniform float uHand, uPile, uSlant, uGlow, uLaceN, uFine, uTall; ${STARS}\n${GATHER}\n${SHINE}`, /* glsl */ `
      if (vState.w > 0.) { vec3 t_ = min(vec3(texture(uLace, vec2(vQ.x * .33, vQ.y * .05)).r, texture(uLace, vec2(vQ.x * 1.9, vQ.y * .45) + .4).r, texture(uLace, vec2(vQ.x * 4.3, vQ.y * 2.6) + .1).r) * vec3(.75, .9, .8) + vec3(.3, .25, .4), 1.); float rag_ = t_.x * t_.y * t_.z * 1.1 - vState.w * 1.12; if (rag_ < min(fwidth(rag_), .15) * (sift_() - .5)) discard; }
      float sRough = 1., sMetal = 0.; vec3 sGlow = vec3(0.); diffuseColor.rgb = uDeep;`, /* glsl */ `
      // Light comes from all around rather than from where the water faces. What hangs over in the open gets it back from the foam and the water below, or it would be black.
      vec3 up_ = normalize(vN); normal = normalize((viewMatrix * vec4(mix(vec3(0., 1., 0.), up_, mix(.75, .3, vKind.w * smoothstep(.1, -.5, up_.y))), 0.)).xyz);`],
    (s) => s.replace('#include <lights_pars_begin>', `#include <lights_pars_begin>\n${SEA}`).replace('#include <opaque_fragment>', `${SHADE}\n#include <opaque_fragment>`).replace('#include <fog_fragment>', WAY),
    { ...water, ...back, ...this.on, uLace: { value: lace }, uLaceN: { value: (lace.image as { width: number }).width }, uFine: { value: fine ? 1 : 0 }, /** The face of a giant would be a black wall. */ uTall: { value: 1 + 1.2 * smooth(5, 11, b.wave.height) }, uBed: { value: new THREE.Vector4(...groundOf(b)) }, uDim: { value: new THREE.Vector3(...dimOf(b)) }, uTint: { value: this.tint }, uAlong: { value: new THREE.Vector3(f.ux, 0, f.uz) }, uAhead: { value: to }, uHand: { value: f.hand }, uBase: { value: new THREE.Vector2(f.x, f.z) }, uDeep: { value: deep }, uLip: { value: colourOf(b.colours.lip, 1) }, uFoam: { value: colourOf(b.colours.foam, 1) },
      /** Big waves pile up big lumps. */ uPile: { value: Math.max(Math.sqrt(b.wave.height / 3.6), 0.7) } });
  }
  dispose() { this.material.dispose(); }
}
