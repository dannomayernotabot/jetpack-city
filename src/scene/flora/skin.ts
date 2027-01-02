import * as THREE from 'three';
import barkC from '../../assets/flora/bark-c.webp?url';
import barkN from '../../assets/flora/bark-n.webp?url';
import cardsC from '../../assets/flora/cards-c.webp?url';
import cardsN from '../../assets/flora/cards-n.webp?url';
import ficusC from '../../assets/flora/ficus-c.webp?url';
import ficusN from '../../assets/flora/ficus-n.webp?url';
import mangoC from '../../assets/flora/mango-c.webp?url';
import mangoN from '../../assets/flora/mango-n.webp?url';
import podC from '../../assets/flora/monkeypod-c.webp?url';
import podN from '../../assets/flora/monkeypod-n.webp?url';
import palmsC from '../../assets/flora/palms-c.webp?url';
import palmsN from '../../assets/flora/palms-n.webp?url';
import { back, moving } from '../film/marks';
import { LIT } from '../light';
import { makeRoom, world as shared } from '../materials';
import { sheet, small } from '../pack';
import { BARK } from './body';
import type { Look, PageName } from './grow';

/** Brightness that the leaves on the cards have on average: see plain() in tools/plants/cards.mjs. */
const MEAN = 0.3;
/** Green boughs between the flowers, in linear light. */
export const FOLIAGE = [.045, .09, .032];
/** Barks on their picture, and moss as the last one. */
const BARKS = 5;

interface Page { cards: THREE.Texture; slopes: THREE.Texture; cut: number }
/** The leaves every city needs, and the pages that have come since. */
export type Pictures = { bark: THREE.DataArrayTexture; leaves: Page } & Partial<Record<PageName, Page>>;
/** Colour, slopes, the size on phones, and the cutoff. */
const SHEETS: Record<PageName, [colour: string, normal: string, size: [number, number], cut: number]> = {
  leaves: [cardsC, cardsN, [1024, 1024], 0], palms: [palmsC, palmsN, [512, 672], 0],
  monkeypod: [podC, podN, [768, 256], 0.365], ficus: [ficusC, ficusN, [768, 256], 0.5], mango: [mangoC, mangoN, [768, 256], 0.5],
};
export async function pageFor(name: PageName): Promise<Page> {
  const [colour, normal, size, cut] = SHEETS[name], flat = (url: string) => sheet(url, small() ? size : undefined);
  const [cards, slopes] = await Promise.all([flat(colour), flat(normal)]);
  slopes.colorSpace = THREE.NoColorSpace;
  return { cards, slopes, cut };
}
export async function pictures(): Promise<Pictures> {
  const part = small() ? 256 : 512;
  const [leaves, c, n] = await Promise.all([pageFor('leaves'), sheet(barkC, [part, part * BARKS]), sheet(barkN, [part, part * BARKS])]);
  const g = new OffscreenCanvas(part, part * BARKS).getContext('2d', { willReadFrequently: true })!, all = new Uint8Array(part * part * 4 * BARKS * 2);
  for (const [k, t] of [c, n].entries()) { g.drawImage(t.image as ImageBitmap, 0, 0); all.set(g.getImageData(0, 0, part, part * BARKS).data, k * part * part * 4 * BARKS); t.dispose(); }
  const bark = new THREE.DataArrayTexture(all, part, part, BARKS * 2);
  Object.assign(bark, { format: THREE.RGBAFormat, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true });
  return { leaves, bark };
}

/** Moves a plant in the wind: the trunk as a whole, each bough, and the leaves on it. The shadow moves the same way. Needs `transformed` and an instance.
 * moved_ tells the camera how far a point has come since the last picture: see film/marks.ts.
 * own.w: how much thicker this trunk is at its foot than that of its model. On trunks leaf.z says how thick they still are at this height. */
const WIND = /* glsl */ `
  if (leaf.w > 0. && leaf.y < .001) transformed += normal * leaf.z * own.w;
  // Leaves keep their shape on a plant that is slimmer or wider than its model, and on a small one they are not so much smaller.
  if (leaf.w < .001) { float w_ = length(instanceMatrix[0].xyz), h_ = instanceMatrix[1].y, u_ = pow(w_ * w_ * h_, .3333); u_ = min(u_ < 1. ? sqrt(u_) : u_, 1.6 * min(w_, h_)); vec3 at_ = root.xyz * 64.; transformed = at_ + (transformed - at_) * vec3(u_ / w_, u_ / h_, u_ / w_); }
  vec3 moved_ = sway_(uTime); transformed += moved_; moved_ = mat3(instanceMatrix) * (moved_ - sway_(uWas));`;
const HEAD = /* glsl */ `attribute vec4 leaf; attribute vec4 own; attribute vec4 root; varying vec4 vLeaf; varying vec3 vOwn; varying vec2 vCard; uniform float uTime, uWas;
vec3 sway_(float t) {
  vec3 o = instanceMatrix[3].xyz; float high = max(position.y, 0.), gust = .55 + .45 * sin(t * .37 + dot(o.xz, vec2(.021, .013))), k = fract(own.z) * 6.283, b = leaf.z * 6.283;
  vec2 trunk = vec2(sin(t * .83 + k + o.x * .02), cos(t * .67 + k * 1.7)) * high * high * .00034 * gust;
  float bough = (sin(t * 1.7 + b + k) + .5 * sin(t * 2.9 + b * 2.3)) * leaf.y * gust, flutter = sin(t * 7.3 + b * 5. + dot(position, vec3(3.1, 2.3, 3.7))) * leaf.y * leaf.x * gust * gust;
  return vec3(trunk.x + bough * .035, bough * .055 + flutter * .012, trunk.y + bough * .03 + flutter * .012);
}`;
const vertex = (s: { vertexShader: string }) => { s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HEAD}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvLeaf = leaf; vOwn = own.xyz; vCard = uv; ${WIND}`); };
/** A factor for the colour of leaves, by leaf: boughs differ, and what gets the most sun is yellower than the leaves inside. So no crown is one flat green. */
export const TONE = /* glsl */ `
  vec3 tone_(vec4 l) { float a = fract(l.z * 7.7), b = clamp(l.x, 0., 1.); return mix(vec3(.84, .94, 1.08), vec3(1.2, 1.05, .84), a * .65 + b * .35) * (.9 + .2 * fract(l.z * 23.1)); }`;
/** From 0, with the sun behind you, to 1 when you look towards it. */
export const AGAINST = /* glsl */ `
  float against_(vec3 p, mat4 v) { return .5 - .5 * dot(normalize(p), (v * vec4(uLxAll[${LIT.sun}].xyz, 0.)).xyz); }`;
/** Bark as light, from what a screen shows. The scans were taken in different light. k: its place on the picture. */
export const WOOD = /* glsl */ `
  bool root_() { return floor(vLeaf.w * 8. + .5) == ${BARK.root}.; }
  float bark_() { return (root_() ? ${BARK.smooth}. : floor(vLeaf.w * 8. + .5)) - 1.; }
  vec3 wood_(vec3 c, float k) {
    if (root_()) c *= mix(vec3(1.), vec3(1.24, .91, .78), vCard.y);
    return pow(c, vec3(2.2)) * (k < .5 ? vec3(1.5, 1.6, 1.9) : k < 1.5 ? vec3(1.7, 2.5, 3.6) : k < 2.5 ? vec3(1.6, 1.75, 1.9) : vec3(1.25));
  }`;
/** Two versions of a plant take each other's place point by point. own.x: from 0 to 1 what is there of the one that comes, below 0 what the one that goes has to give up, 2 all. uCome: the same for all new plants together, when they take the place of the simple trees. */
export const SWAP = /* glsl */ `
  // Another pattern in each picture. The camera puts many of them together, so that no dots are seen.
  #define grain2_() sift_()
  uniform float uCome, uSnow;
  // Use the same crown exposure and upward normal on a bough and in its distant picture.
  vec3 frosted(vec3 c, float up, float open_, float grain) {
    if (uSnow <= 0.) return c;
    float coat = smoothstep(.35, .82, up * .51 + open_ * .52 + grain * .32);
    return mix(c * vec3(.67,.76,.98), vec3(.56,.68,.86) * (.48 + .52 * open_), coat);
  }
  void swap_(float f) { if (f >= 0.) f = min(f, uCome); if (f < 1.5) { float g = grain2_(); if (f >= 0. ? g >= f : g < -f) discard; } }
  /** For leaves: one bough after the other changes, so that dots are seen only on the one that is changing. beat: another number for each. */
  void swap_(float f, float beat) { if (f >= 0.) f = min(f, uCome); if (f < 1.5) { float b = fract(beat * 7.31) * .8, g = clamp((abs(f) - b) * 5., 0., 1.), d = grain2_(); if (f >= 0. ? d >= g : d < g) discard; } }`;
/** The two directions of the picture on this surface, to the right and up. */
const WAYS = /* glsl */ `
  vec3 px_ = dFdx(vViewPosition), py_ = dFdy(vViewPosition); vec2 ux_ = dFdx(vCard), uy_ = dFdy(vCard); float turned_ = sign(ux_.x * uy_.y - uy_.x * ux_.y);
  vec3 along_ = normalize(py_ * ux_.y - px_ * uy_.y) * turned_, up_ = normalize(py_ * ux_.x - px_ * uy_.x) * turned_;`;

/** Cutoffs measured on the packed sprays. Only the monkeypod's fine pinnae start to fade beyond the third mip. */
export const COVER = /* glsl */ `
  uniform float uCut;
  vec4 card_(vec2 uv) {
    vec2 size_ = uCut > 0. ? vec2(1536., 512.) : vec2(textureSize(uCards, 0));
    vec2 step_ = fwidth(uv) * size_; float lod = log2(max(max(step_.x, step_.y), 1.));
    // Seen edge on, a spray can become a single transparent texel. Keep at least eight across.
    vec4 c = texture(uCards, uv, uCut > 0. ? min(0., 6. - lod) : 0.);
    float cut = min(.42 + .026 * lod, max(uCut, .58 - .026 * lod));
    c.a *= uCut > 0. ? .42 / cut : 1. + .13 * lod;
    return c;
  }`;

/** Leaves and needles of all plants. scene/light.ts lets the sun and the sky shine through whatever is marked with LEAF, by vShade: 0 inside the crown, 1 outside. */
export function leafSkin(p: Page): THREE.MeshLambertMaterial {
  // marks.ts softens only above the cutoff. On a minified spray that would thin the measured coverage a second time.
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, alphaTest: 0.42, alphaToCoverage: !p.cut });
  Object.assign(moving(m).defines!, { LEAF: '', CROWN: '' });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: shared.time, uWas: shared.was, ...back, uCards: { value: p.cards }, uSlopes: { value: p.slopes }, uCut: { value: p.cut }, uCome: shared.come, uSnow: shared.snow });
    vertex(s);
    // Each bunch shares a beat (leaf.z). A different share of each tree is in flower.
    s.vertexShader = s.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
      if (own.y < 0. && fract(leaf.z * 7.31 + own.z) >= -own.y) vColor.rgb = vec3(${FOLIAGE.join(',')});`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vLeaf; varying vec3 vOwn; varying vec2 vCard; uniform sampler2D uCards, uSlopes; float vShade; vec3 bent_;${TONE}${COVER}`)
      .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${SWAP}${AGAINST}`)
      .replace('#include <color_fragment>', /* glsl */ `
  swap_(vOwn.x, vLeaf.z); ${WAYS}
  { vec4 c = card_(vCard), s = texture2D(uSlopes, vCard); float green = smoothstep(.04, .16, s.b); vec3 flat_ = normalize(cross(px_, py_));
    // Farther away single leaves melt into each other and would vanish. A card seen from its edge would be a streak.
    diffuseColor.a = min(1., c.a) * smoothstep(.03, .16, abs(dot(flat_, normalize(vViewPosition))));
    // On the cards are twigs too. They keep their colour, and no light comes through them.
    diffuseColor.rgb = mix(c.rgb * .8, vColor.rgb * tone_(vLeaf) * c.rgb * ${(1 / MEAN).toFixed(4)}, green) * (.4 + .6 * vLeaf.x);
    diffuseColor.rgb = frosted(diffuseColor.rgb, (normalize(vNormal) * mat3(viewMatrix)).y, vLeaf.x, c.g);
    vShade = vLeaf.x * green * (1. - floor(vOwn.z + .002) / 32. * against_(vViewPosition, viewMatrix)); bent_ = (along_ * (s.r - .502) + up_ * (s.g - .502)) * 1.5; }`)
      // Leaves never turn a dark side to you: what counts is where they are on the crown.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(normalize(vNormal) + bent_ * faceDirection);');
  };
  m.customProgramCacheKey = () => 'flora leaves';
  return makeRoom(m);
}
/** Trunks and branches of one look. */
export function barkSkin(p: Pictures, look: Look): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), tone = new THREE.Color(look.wood ?? 0xffffff), peel = new THREE.Vector4(...(look.peel ?? [0, 0, 0, 0]));
  moving(m);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: shared.time, uWas: shared.was, ...back, uBark: { value: p.bark }, uWood: { value: tone }, uPeel: { value: peel }, uCome: shared.come, uSnow: shared.snow });
    vertex(s);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vLeaf; varying vec3 vOwn; varying vec2 vCard; uniform mediump sampler2DArray uBark; uniform vec3 uWood; uniform vec4 uPeel; vec3 bent_;${WOOD}`)
      .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${SWAP}`)
      .replace('#include <color_fragment>', /* glsl */ `
  swap_(vOwn.x); ${WAYS}
  { float k = bark_(); vec3 at = vec3(k == 1. ? vCard * vec2(1., .5) : vCard, k), c = texture(uBark, at).rgb, n = texture(uBark, at + vec3(0., 0., ${BARKS}.)).rgb;
    // Moss grows out of the grooves, on what faces up or north.
    vec3 turn = (vec4(normalize(vNormal), 0.) * viewMatrix).xyz;
    float moss = max(0., vOwn.y) * smoothstep(.35, .75, vOwn.y * .5 + turn.y * .55 - turn.z * .16 + (texture(uBark, vec3(vCard * .37, ${BARKS - 1}.)).g - .35) * 1.1 - n.b * .18 + .12);
    vec3 green = texture(uBark, vec3(vCard * 1.6, ${BARKS - 1}.)).rgb, own_ = wood_(c, k) * uWood;
    if (uPeel.a > 0.) own_ = mix(own_, uPeel.rgb * (.7 + .6 * c.g), uPeel.a * smoothstep(.405, .455, textureLod(uBark, vec3(vCard * vec2(1., .9), ${BARKS - 1}.), ${(Math.log2(small() ? 16 : 32) - 0.6).toFixed(1)}).g)); // patches as large as a hand
    c = mix(own_, pow(green, vec3(2.2)) * vec3(.62, .55, .5), moss); // from what a screen shows to light
    diffuseColor.rgb = c * (.45 + .55 * n.b) * (.45 + .55 * vLeaf.x);
    if (uSnow > 0.) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.56,.68,.86), smoothstep(.46,.9,turn.y + (n.b - .5) * .3));
    bent_ = (along_ * (n.r - .502) + up_ * (n.g - .502)) * 2.2; }`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(normalize(vNormal) + bent_);');
  };
  m.customProgramCacheKey = () => 'flora bark';
  return makeRoom(m, true);
}
/** Holes in a shadow that stay where they are on the plant: own.x tells what share is left. With them the shadow of a tree stays as deep when its version changes. */
export const HOLES = /* glsl */ `
  float holes_(vec2 p) { return fract(52.9829189 * fract(dot(floor(p), vec2(.06711056, .00583715)))); }`;
/** The same plants for shadow maps. */
export function shadeOf(p: Page): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: shared.time, uWas: shared.was, ...back, uCards: { value: p.cards }, uCut: { value: p.cut } });
    vertex(s);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vLeaf; varying vec3 vOwn; varying vec2 vCard; uniform sampler2D uCards;${HOLES}${COVER}`)
      // Light falls through between leaves, so that a crown throws spots of sun.
      .replace('#include <map_fragment>', 'if (vLeaf.w < .06 && ((uCut > 0. ? card_(vCard).a < .42 : texture2D(uCards, vCard).a < .45) || holes_(vCard * 512.) > vOwn.x)) discard;');
  };
  m.customProgramCacheKey = () => 'flora shade';
  return m;
}
