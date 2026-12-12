import * as THREE from 'three'
import { rng } from '../../textures'
import type { V2 } from '../rkbeach/osm'
const SAND = '#E7D5A8'
const texCache = new Map<string, THREE.Texture>()
export function sandTex() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = SAND
  g.fillRect(0, 0, 256, 256)
  const r = rng(909)
  for (let i = 0; i < 5200; i++) {
    g.fillStyle = r() > 0.5 ? 'rgba(255,246,220,0.16)' : 'rgba(170,140,90,0.12)'
    g.fillRect(r() * 256, r() * 256, 1.6, 1.6)
  }
  // faint wind ripples
  g.strokeStyle = 'rgba(180,150,100,0.10)'
  g.lineWidth = 2
  for (let y = 10; y < 256; y += 18) {
    g.beginPath()
    for (let x = 0; x <= 256; x += 8) g.lineTo(x, y + Math.sin(x / 22 + y) * 3)
    g.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export function windowTex() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  g.fillStyle = '#FFFFFF'
  g.fillRect(0, 0, 128, 128)
  g.fillStyle = 'rgba(0,0,0,0.10)'
  g.fillRect(0, 118, 128, 10) // floor band
  g.fillStyle = '#3B5568'
  g.fillRect(34, 26, 60, 62) // window
  g.fillStyle = 'rgba(255,255,255,0.35)'
  g.fillRect(34, 26, 60, 14)
  g.fillStyle = 'rgba(0,0,0,0.25)'
  g.fillRect(30, 20, 68, 6) // chajja
  g.fillRect(63, 26, 2, 62)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(1 / 3.2, 1 / 3.2)
  t.anisotropy = 4
  return t
}

export function sandMap() {
  const t = sandTex()
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(1 / 14, 1 / 14)
  return t
}

export const poly = (pts: V2[]) => new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)))
export function ribbon(pts: V2[], w: number, y: number): THREE.BufferGeometry {
  const pos: number[] = []
  const idx: number[] = []
  const lat: number[] = []
  const len: number[] = []
  const h = w / 2
  let acc = 0
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]
    const [bx, bz] = pts[i]
    const dx = bx - ax
    const dz = bz - az
    const L = Math.hypot(dx, dz) || 1
    const nx = (-dz / L) * h
    const nz = (dx / L) * h
    const o = pos.length / 3
    pos.push(ax + nx, y, az + nz, ax - nx, y, az - nz, bx + nx, y, bz + nz, bx - nx, y, bz - nz)
    lat.push(0, 1, 0, 1)
    len.push(acc, acc, acc + L, acc + L)
    acc += L
    idx.push(o, o + 2, o + 1, o + 2, o + 3, o + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aLat', new THREE.Float32BufferAttribute(lat, 1))
  g.setAttribute('aLen', new THREE.Float32BufferAttribute(len, 1))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

export function merged(geoms: THREE.BufferGeometry[]) {
  const nonIdx = geoms.map((g) => g.toNonIndexed())
  let n = 0
  for (const g of nonIdx) n += g.getAttribute('position').count
  const pos = new Float32Array(n * 3)
  const nor = new Float32Array(n * 3)
  const hasLat = nonIdx.length > 0 && nonIdx.every((g) => g.getAttribute('aLat'))
  const lat = hasLat ? new Float32Array(n) : null
  const len = hasLat ? new Float32Array(n) : null
  let o = 0
  for (const g of nonIdx) {
    pos.set(g.getAttribute('position').array as Float32Array, o * 3)
    nor.set(g.getAttribute('normal').array as Float32Array, o * 3)
    if (lat && len) {
      lat.set(g.getAttribute('aLat').array as Float32Array, o)
      len.set(g.getAttribute('aLen').array as Float32Array, o)
    }
    o += g.getAttribute('position').count
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  if (lat && len) {
    out.setAttribute('aLat', new THREE.BufferAttribute(lat, 1))
    out.setAttribute('aLen', new THREE.BufferAttribute(len, 1))
  }
  return out
}

export function flat(color: string, layer: number, rough = 0.92) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -layer, polygonOffsetUnits: -layer })
}

export function worldTex(name: string) {
  let t = texCache.get(name)
  if (!t) {
    t = new THREE.TextureLoader().load(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/tex/${name}.jpg`)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.colorSpace = THREE.SRGBColorSpace
    // 16, not 4. These are sampled in world space across a 9 km ground plane and every road in the
    // district, which is a grazing angle almost everywhere: at 4 the mip chain collapses the whole
    // floor to one flat brown tone and the junction reads as bare earth. Same fix as the RK Beach
    // paving and road materials. Two numbers, nothing else in this file.
    t.anisotropy = 16
    texCache.set(name, t)
  }
  return t
}

export function texFlat(name: string, tint: string, layer: number, metres: number) {
  const m = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -layer, polygonOffsetUnits: -layer })
  const tex = worldTex(name)
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTex = { value: tex }
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;\nuniform sampler2D uTex;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb *= texture2D(uTex, vW.xz / ${metres.toFixed(1)}).rgb * 1.5;`)
  }
  return m
}

export function wallPlaster(m: THREE.MeshStandardMaterial) {
  const tex = worldTex('worn_plaster_wall')
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTex = { value: tex }
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;\nuniform sampler2D uTex;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n vec3 g = texture2D(uTex, vec2(vW.x + vW.z, vW.y) / 4.0).rgb;\n diffuseColor.rgb *= mix(vec3(1.0), g * 1.35, 0.4);
 float gf = 1.0 - smoothstep(2.9, 3.5, vW.y);
 // Upper floors: without these a facade is a blank slab above the shop band, which is what
 // makes a block read as unbuilt geometry from the air and at walking distance. Bays are
 // 3 m wide, floors 3.2 m, and the opening pattern comes from the building's own position so
 // two neighbours never share a rhythm.
 float upper = smoothstep(3.6, 4.0, vW.y);
 float fy = vW.y / 3.2;
 float bx = fract((vW.x + vW.z) / 3.0);
 float fl = fract(fy);
 float bay = fract(sin(dot(floor(vec2((vW.x + vW.z) / 3.0, fy)), vec2(12.9898, 78.233))) * 43758.5453);
 float win = step(0.20, bx) * step(bx, 0.74) * step(0.20, fl) * step(fl, 0.74) * step(0.18, bay);
 vec3 glass = vec3(0.17, 0.20, 0.23) * (0.75 + 0.5 * fract(bay * 7.31));
 diffuseColor.rgb = mix(diffuseColor.rgb, glass, win * upper * 0.92);
 // floor band: a thin shadow line at every slab level
 float band = smoothstep(0.0, 0.05, fl) * smoothstep(0.14, 0.05, fl);
 diffuseColor.rgb *= mix(1.0, 0.78, (1.0 - band) * upper);
 float shop = step(0.4, fract(sin(dot(floor(vec2(vW.x + vW.z, vW.x - vW.z) / 7.0), vec2(12.9898, 78.233))) * 43758.5453));
 float sh = step(0.5, fract((vW.x + vW.z) * 1.4));
 vec3 shut = mix(vec3(0.30, 0.36, 0.42), vec3(0.55, 0.22, 0.16), step(0.5, fract(sin(floor((vW.x + vW.z) / 7.0) * 91.7) * 4375.5)));
 diffuseColor.rgb = mix(diffuseColor.rgb, shut * (0.78 + 0.22 * sh), gf * shop);
 diffuseColor.rgb *= 1.0 - 0.22 * (1.0 - smoothstep(0.0, 1.0, vW.y));`)
  }
  return m
}

