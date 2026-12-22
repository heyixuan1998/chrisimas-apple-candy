// 材质：玻璃 / 金属 / 陶瓷 / 接触阴影
import * as THREE from 'three';
import { softDotCanvas } from './textures.js';

// 透明玻璃、PET 杯。
// 不用 three 自带的 transmission（它看不到同为透明的物体，也看不到杯里的糖浆），
// 改成"加色反射 + 菲涅尔边缘"：反射直接叠加，背景只按菲涅尔略微压暗。
export function glassMaterial({ opacity = 0.05, fresnel = 0.3, haze = 0.3, spec = 0.3, cap = 0.8, tint = 0xffffff, rough = 0.03, side = THREE.FrontSide } = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0x000000,
    roughness: rough,
    metalness: 0,
    ior: 1.5,
    specularIntensity: 1,
    transparent: true,
    opacity,
    depthWrite: false,
    side,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const uniforms = {
    uFresnel: { value: fresnel },
    uHaze: { value: haze },
    uSpec: { value: spec },
    uCap: { value: cap },
    uTint: { value: new THREE.Color(tint) },
  };
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uFresnel = uniforms.uFresnel;
    shader.uniforms.uHaze = uniforms.uHaze;
    shader.uniforms.uSpec = uniforms.uSpec;
    shader.uniforms.uCap = uniforms.uCap;
    shader.uniforms.uTint = uniforms.uTint;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uFresnel;\nuniform float uHaze;\nuniform float uSpec;\nuniform float uCap;\nuniform vec3 uTint;')
      .replace(
        '#include <opaque_fragment>',
        `float gFres = pow( 1.0 - saturate( dot( normalize( vViewPosition ), normal ) ), 3.0 );
        float gA = clamp( diffuseColor.a + gFres * uFresnel, 0.0, 1.0 );
        // 正对镜头处压低并封顶反射，避免整只杯子发白；边缘保留菲涅尔高光
        vec3 gSpec = min( totalSpecular, vec3( uCap ) ) * mix( uSpec, 1.0, gFres );
        gl_FragColor = vec4( gSpec + uTint * gA * uHaze, gA );`,
      );
  };
  m.userData.glass = uniforms;
  return m;
}

export const steelMaterial = () => new THREE.MeshStandardMaterial({ color: 0xe6e9ee, metalness: 1, roughness: 0.2 });
export const goldMaterial = () => new THREE.MeshStandardMaterial({ color: 0xd8b26a, metalness: 1, roughness: 0.26 });
export const ceramicMaterial = (color = 0xf6f1e7) =>
  new THREE.MeshPhysicalMaterial({ color, roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.15 });

let shadowTex = null;
export function contactShadow(radius, opacity = 0.3) {
  if (!shadowTex) shadowTex = new THREE.CanvasTexture(softDotCanvas('30,20,10'));
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.003;
  m.renderOrder = 0;
  return m;
}
