import * as THREE from 'three';
import { twice } from '../../machine';
import { world } from '../materials';
import { Pass } from './kit';

// While the city is drawn, every surface also leaves a mark in a second picture: how far it has moved on the screen since the
// last frame (x, y), and what it is (z: 0 stands still, 1 moves by itself, 1.25 with w = 2 leaves of a tree, 2 belongs to the rider, 3 a wire, which leaves no depth; of what is transparent w is how much its way counts, and the kind is as much smaller). For what stands still the
// camera works out the way from the depth. All materials of three.js have the fog parts, so that is where the marks go in. The
// air itself is added to the finished picture, see air.ts. Wet ground stands still, so there is room for how it shines, see mirror.ts: x, y how far
// it leans, z (below a half) how bright the sky is in it, w how rough it is in eighths and, behind the point, how much of the light it throws back.

const chunk = THREE.ShaderChunk as Record<string, string>;
chunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth;
#endif
#ifdef MOVES
  uniform mat4 uPast; varying vec3 vNow, vThen;
  #ifdef RIGID
    uniform mat4 uShift;
    #ifdef USE_SKINNING
      uniform mat4 uModelWas, uBindWas; uniform highp sampler2D uBones;
      mat4 boneWas(float i) { int n = textureSize(uBones, 0).x, j = int(i) * 4, x = j % n, y = j / n; return mat4(texelFetch(uBones, ivec2(x, y), 0), texelFetch(uBones, ivec2(x + 1, y), 0), texelFetch(uBones, ivec2(x + 2, y), 0), texelFetch(uBones, ivec2(x + 3, y), 0)); }
    #endif
  #endif
#endif`;
// A material that moves says in moved_ how far each point has come since the last frame, in metres in the world.
chunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogDepth = -mvPosition.z;
#endif
#ifdef MOVES
  {
    #ifdef RIGID
      vec4 at_ = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        at_ = instanceMatrix * at_;
      #endif
      vec3 moved_ = (uShift * at_).xyz;
      #ifdef USE_SKINNING // limbs also move within the body
        vec4 p_ = bindMatrix * vec4(rest_, 1.), q_ = vec4(0.); for (int i = 0; i < 4; i++) q_ += boneWas(skinIndex[i]) * p_ * skinWeight[i];
        moved_ += mat3(uModelWas) * (transformed - (uBindWas * q_).xyz);
      #endif
    #endif
    vec4 then_ = uPast * vec4(mvPosition.xyz - mat3(viewMatrix) * moved_, 1.);
    vNow = vec3(projectionMatrix[0][0] * mvPosition.x, projectionMatrix[1][1] * mvPosition.y, gl_Position.w); vThen = then_.xyw;
  }
#endif`;
chunk.skinning_vertex = `#if defined(USE_SKINNING) && defined(RIGID)\n  vec3 rest_ = transformed;\n#endif\n${chunk.skinning_vertex}`;
chunk.fog_pars_fragment += /* glsl */ `
${twice ? `#if (defined(MOVES) || defined(MIRROR)) && (defined(OPAQUE) || defined(ALPHA_TO_COVERAGE)) // the same question as solid() below
  #define IN_ONE
  layout(location = 0) out highp uvec4 gOne; vec4 gColour, gMark;
  #define gl_FragColor gColour
#else
  layout(location = 1) out highp vec4 gMark;
#endif` : 'layout(location = 1) out highp vec4 gMark;'}
#if !defined(STANDARD) && !defined(LAMBERT) && !defined(PHONG) && !defined(TOON) // those have it from light.ts
  uniform highp mat4 projectionMatrix;
#endif
#ifdef MOVES
  varying vec3 vNow, vThen;
#endif
/** Even noise, another pattern each frame: the camera trembles by parts of a pixel, which tells the frames apart. */
#define sift_() fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * floor(fract(dot(projectionMatrix[2].xy, vec2(9173.13, 6131.7))) * 64.), vec2(.06711056, .00583715))))`;
chunk.fog_fragment = /* glsl */ `
#ifdef MOVES
  gMark = vec4((vNow.xy / vNow.z - vThen.xy / vThen.z) * .5, MOVES, 1.);
  #ifdef CROWN
    gMark.zw = vec2(1.25, 2.); // both, to tell them from the rider and from wet ground
  #endif
#elif defined(MIRROR)
  { // Of a rough surface not the slope of each grain counts, but that of the whole.
    vec2 got_ = vec2(MIRROR); float r_ = roughnessFactor / .6; vec3 n_ = (vec4(normalize(mix(normal, normalize(vNormal), min(r_ * 1.5, 1.))), 0.) * viewMatrix).xyz;
    gMark = r_ < 1. && n_.y > .7 && got_.x > 0. ? vec4(n_.xz, .49 * got_.y / (1. + got_.y), floor(r_ * 7.99) + clamp(got_.y / got_.x, 0., .98)) : vec4(0.);
  }
#else
  gMark = vec4(0.);
#endif`;
// The last thing that every shader does. Seen as a broken number the fourth is a little more than one, so a card that takes it for how much a leaf covers draws all of it.
if (twice) chunk.dithering_fragment += /* glsl */ `
#ifdef IN_ONE
  gOne = uvec4(packHalf2x16(gColour.rg), packHalf2x16(vec2(gColour.b, gMark.x)), packHalf2x16(gMark.yz), packHalf2x16(vec2(gMark.w, 1.875)));
#endif`;
// Edges of leaves and hair: as many pixels stay as the leaf covers, others in each frame. Over time that is a soft edge.
chunk.alphatest_fragment = /* glsl */ `
#ifdef USE_ALPHATEST
  #ifdef ALPHA_TO_COVERAGE
    if (smoothstep(alphaTest, alphaTest + max(fwidth(diffuseColor.a), 1e-5), diffuseColor.a) <= sift_()) discard;
    diffuseColor.a = 1.;
  #else
    if (diffuseColor.a < alphaTest) discard;
  #endif
#endif`;
chunk.opaque_fragment = /* glsl */ `
#if defined(ALPHA_TO_COVERAGE) && !defined(USE_ALPHATEST)
  if (diffuseColor.a <= sift_()) discard;
  diffuseColor.a = 1.;
#endif
${chunk.opaque_fragment}`;
// Give custom shaders without fog parts a second output too. The card needs both pictures.
THREE.ShaderMaterial.prototype.onBeforeCompile = function (s) {
  if (!s.fragmentShader.includes('layout(location') && !s.fragmentShader.includes('#include <fog_pars_fragment>')) s.fragmentShader = `layout(location = 1) out highp vec4 gMark;\n${s.fragmentShader.replace(/void\s+main\s*\(\s*(void)?\s*\)\s*\{/, '$& gMark = vec4(0.);')}`;
};

/** For anything that comes in many copies. drift: how far a copy has come since the last frame, and how far it has turned. */
export const DRIFT = 'attribute vec4 drift;';
export const DRIFTED = 'vec3 moved_; { vec3 r = mat3(instanceMatrix) * transformed; moved_ = drift.xyz + drift.w * vec3(-r.z, 0., r.x); }';
/** Lets a material mark its own way. It needs a moved_ in its vertex shader and the uniform uPast. */
export function moving<M extends THREE.Material>(m: M): M { m.defines = { ...m.defines, MOVES: '1.' }; return m; }
export const back = { uPast: world.back };

/** Solid things that leave a mark. */
const solid = (m: THREE.Material) => !m.transparent && !(m instanceof THREE.ShaderMaterial) && !!m.defines && ('MOVES' in m.defines || 'MIRROR' in m.defines);
/** Everything else that leaves one. What is transparent and stands still writes a mark of zeros, which changes nothing. */
const leaves = (m: THREE.Material) => !!m.defines && ('MOVES' in m.defines || 'MIRROR' in m.defines) || (m instanceof THREE.ShaderMaterial && m.fragmentShader.includes('gMark'));
// Such a shader names its picture itself.
if (twice) for (const M of [THREE.MeshStandardMaterial, THREE.MeshLambertMaterial, THREE.MeshBasicMaterial]) Object.defineProperty(M.prototype, 'glslVersion', { get(this: THREE.Material) { return solid(this) ? THREE.GLSL3 : undefined; } });

const COLOUR = 0, BOTH = 1, ONE = 2;
/**
 * Direct3D builds a shader for its first picture, aside. Once it has to fill two, all of it is built again at the first draw, and everything stands still for as long as that takes, for the ground up to a minute.
 * So there nothing large ever fills two. First comes what stands still, and only its colour is drawn, because the marks are zeros already. Then whatever is solid and leaves a mark writes both into one
 * picture of whole numbers, the same sixteen bits each, over the same depth, and a tiny shader spreads that over the two. Only the few small ones that are transparent and leave a mark still fill both.
 */
export function drawInOne(r: THREE.WebGLRenderer) {
  const gl = r.getContext() as WebGL2RenderingContext, render = r.render, draw = r.renderBufferDirect, ones = new WeakMap<THREE.WebGLRenderTarget, THREE.WebGLRenderTarget>();
  const spread = new Pass({ tOne: { value: null } }, /* glsl */ `uniform highp usampler2D tOne; layout(location = 1) out highp vec4 gMark;
    void main() { uvec4 s = texelFetch(tOne, ivec2(gl_FragCoord.xy), 0); if (s.w == 0u) discard; vec2 b = unpackHalf2x16(s.y); gl_FragColor = vec4(unpackHalf2x16(s.x), b.x, 1.); gMark = vec4(b.y, unpackHalf2x16(s.z), unpackHalf2x16(s.w).x); }`);
  /** The picture of the city that is being drawn, and what of it is filled right now. */
  let home: THREE.WebGLRenderTarget | null = null, now = BOTH;
  const one = (of: THREE.WebGLRenderTarget) => {
    let t = ones.get(of); if (t) return t;
    t = new THREE.WebGLRenderTarget(of.width, of.height, { format: THREE.RGBAIntegerFormat, type: THREE.UnsignedIntType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: of.depthTexture });
    of.depthTexture!.renderTarget = of; ones.set(of, t); // it still belongs to the other one, and goes with it
    const gone = () => { of.removeEventListener('dispose', gone); ones.delete(of); t!.dispose(); }; of.addEventListener('dispose', gone);
    return t;
  };
  const fill = (what: number) => {
    if (what === now || !home) return;
    const was = now; now = what;
    if (what === ONE) { const t = one(home); r.setRenderTarget(t); gl.clearBufferuiv(gl.COLOR, 0, [0, 0, 0, 0]); return; }
    if (was === ONE) {
      const { autoClear } = r, { autoReset } = r.info; r.setRenderTarget(home); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); spread.on.tOne.value = one(home).texture;
      r.autoClear = r.info.autoReset = false; try { spread.run(r, home); } finally { r.autoClear = autoClear; r.info.autoReset = autoReset; }
      if (what === BOTH) return;
    }
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, what === BOTH ? gl.COLOR_ATTACHMENT1 : gl.NONE]);
  };
  r.render = (scene, camera) => {
    const was = { home, now }, to = r.getRenderTarget(); home = to && to.depthTexture && to.textures.length === 2 ? to : null; now = BOTH;
    try { render.call(r, scene, camera); fill(BOTH); } finally { ({ home, now } = was); }
  };
  r.renderBufferDirect = (camera, scene, g, m, o, group) => { if (home && scene) fill(solid(m) ? ONE : leaves(m) ? BOTH : COLOUR); draw.call(r, camera, scene, g, m, o, group); }; // shadows come without a scene
  // What leaves a mark comes last, else as three.js has it.
  r.setOpaqueSort((a, b) => +solid(a.material) - +solid(b.material) || a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || a.material.id - b.material.id || (a as unknown as Item).materialVariant - (b as unknown as Item).materialVariant || a.z - b.z || a.id - b.id);
}
interface Item { materialVariant: number }

interface Part { was: THREE.Matrix4; shift: THREE.Matrix4; model: THREE.Matrix4; bind: THREE.Matrix4; bindWas: THREE.Matrix4; bones: { value: THREE.Texture | null } }
/** Whatever hangs below one group: the rider with bike and limbs (what = 2), or a landmark with parts that turn (1). Knows where each part was one frame ago. */
export class Body {
  private parts = new Map<THREE.Mesh, Part>(); private owner = new Map<THREE.Material, THREE.Mesh>(); private plain = new Map<THREE.Material, [THREE.Material['onBeforeCompile'], () => string]>();
  private bones = new Map<THREE.Skeleton, THREE.DataTexture>();
  constructor(private what = 2) {}
  /** True when a part has started moving and needs a new shader. */
  update(root: THREE.Object3D) {
    const done = new Set<THREE.Skeleton>();
    let changed = false;
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || Array.isArray(o.material) || o.material.transparent) return; // behind glass and soft shadows the street goes on
      const skin = o instanceof THREE.SkinnedMesh ? o : null;
      let p = this.parts.get(o);
      if (!p) this.parts.set(o, (p = { was: o.matrixWorld.clone(), shift: new THREE.Matrix4(), model: new THREE.Matrix4(), bind: (skin?.bindMatrixInverse ?? o.matrixWorld).clone(), bindWas: new THREE.Matrix4(), bones: { value: null } }));
      if (this.what < 2 && !this.owner.has(o.material) && p.was.equals(o.matrixWorld)) return; // most of a landmark never moves
      if (this.owner.get(o.material) !== o) { this.take(o, p); changed = true; }
      p.model.copy(p.was);
      const a = o.matrixWorld.elements, b = p.was.elements, s = p.shift.elements;
      for (let i = 0; i < 16; i++) { s[i] = a[i] - b[i]; b[i] = a[i]; }
      if (!skin) return;
      p.bindWas.copy(p.bind); p.bind.copy(skin.bindMatrixInverse);
      // three.js moves the bones when it draws, so here they still are where they were in the last picture.
      if (!done.has(skin.skeleton)) { done.add(skin.skeleton); this.keep(skin.skeleton); }
      p.bones.value = this.bones.get(skin.skeleton) ?? null;
    });
    return changed;
  }
  private keep(s: THREE.Skeleton) {
    if (!s.boneTexture || !s.boneMatrices) return;
    const data = s.boneMatrices as Float32Array;
    let t = this.bones.get(s);
    if (!t || (t.image.data as Float32Array).length !== data.length) { t?.dispose(); const n = s.boneTexture.image.width; t = new THREE.DataTexture(new Float32Array(data.length), n, n, THREE.RGBAFormat, THREE.FloatType); this.bones.set(s, t); }
    (t.image.data as Float32Array).set(data); t.needsUpdate = true;
  }
  private take(o: THREE.Mesh, p: Part) {
    let m = o.material as THREE.Material;
    const [make, key] = this.plain.get(m) ?? [m.onBeforeCompile, m.customProgramCacheKey];
    // three.js hands numbers to the card once for each material, so two parts can't share one.
    if (this.owner.has(m) || this.what < 2) o.material = m = m.clone();
    this.owner.set(m, o); this.plain.set(m, [make, key]);
    const look = m;
    m.onBeforeCompile = (s, r) => { make.call(look, s, r); Object.assign(s.uniforms, back, { uShift: { value: p.shift }, uModelWas: { value: p.model }, uBindWas: { value: p.bindWas }, uBones: p.bones }); };
    m.customProgramCacheKey = () => `${key.call({ onBeforeCompile: make })} body`;
    m.defines = { ...m.defines, MOVES: `${this.what}.`, RIGID: '' };
    m.needsUpdate = true;
  }
}
