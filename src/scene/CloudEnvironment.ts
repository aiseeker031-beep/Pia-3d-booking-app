import * as THREE from 'three';
import type { EnvironmentPreset, GraphicsQuality } from '../types';

export interface EnvironmentLightingSpec {
  skyZenith: THREE.Color;
  skyHorizon: THREE.Color;
  skyGround: THREE.Color;
  fogColor: THREE.Color;
  sunDirection: THREE.Vector3;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  cloudLight: THREE.Color;
  cloudShadow: THREE.Color;
  starOpacity: number;
  cabinAmbientIntensity: number;
  cabinMoodColor: THREE.Color;
  cabinStripEmissive: number;
  exposure: number;
}

const PRESETS: Record<EnvironmentPreset, EnvironmentLightingSpec> = {
  daylight: {
    skyZenith: new THREE.Color('#144C8F'),
    skyHorizon: new THREE.Color('#9BC9EB'),
    skyGround: new THREE.Color('#D5E5F2'),
    fogColor: new THREE.Color('#B4D4EC'),
    sunDirection: new THREE.Vector3(0.55, 0.62, -0.56).normalize(),
    sunColor: new THREE.Color('#FFF6E8'),
    sunIntensity: 2.9,
    hemiSky: new THREE.Color('#B9DDFB'),
    hemiGround: new THREE.Color('#8BA4B8'),
    hemiIntensity: 1.15,
    cloudLight: new THREE.Color('#FFFFFF'),
    cloudShadow: new THREE.Color('#8FA9C4'),
    starOpacity: 0.0,
    cabinAmbientIntensity: 0.95,
    cabinMoodColor: new THREE.Color('#FFF4E0'),
    cabinStripEmissive: 1.1,
    exposure: 1.08,
  },
  golden: {
    skyZenith: new THREE.Color('#1E345E'),
    skyHorizon: new THREE.Color('#F29E5E'),
    skyGround: new THREE.Color('#B56D52'),
    fogColor: new THREE.Color('#E3A578'),
    sunDirection: new THREE.Vector3(0.82, 0.16, -0.55).normalize(),
    sunColor: new THREE.Color('#FFB86C'),
    sunIntensity: 3.1,
    hemiSky: new THREE.Color('#FFC68A'),
    hemiGround: new THREE.Color('#6D5258'),
    hemiIntensity: 0.95,
    cloudLight: new THREE.Color('#FFD9A8'),
    cloudShadow: new THREE.Color('#5E4E68'),
    starOpacity: 0.08,
    cabinAmbientIntensity: 0.85,
    cabinMoodColor: new THREE.Color('#FFD6A0'),
    cabinStripEmissive: 1.35,
    exposure: 1.05,
  },
  cloudy: {
    skyZenith: new THREE.Color('#566F8A'),
    skyHorizon: new THREE.Color('#BBC9D6'),
    skyGround: new THREE.Color('#8C9AA8'),
    fogColor: new THREE.Color('#B6C4D1'),
    sunDirection: new THREE.Vector3(0.35, 0.78, -0.51).normalize(),
    sunColor: new THREE.Color('#E8EEF5'),
    sunIntensity: 2.0,
    hemiSky: new THREE.Color('#D5E0EB'),
    hemiGround: new THREE.Color('#7C8996'),
    hemiIntensity: 1.3,
    cloudLight: new THREE.Color('#E6EDF5'),
    cloudShadow: new THREE.Color('#788A9E'),
    starOpacity: 0.0,
    cabinAmbientIntensity: 1.0,
    cabinMoodColor: new THREE.Color('#F5EFE4'),
    cabinStripEmissive: 1.2,
    exposure: 1.02,
  },
  bluehour: {
    skyZenith: new THREE.Color('#0A1836'),
    skyHorizon: new THREE.Color('#395A87'),
    skyGround: new THREE.Color('#192842'),
    fogColor: new THREE.Color('#2A4369'),
    sunDirection: new THREE.Vector3(-0.75, 0.08, -0.65).normalize(),
    sunColor: new THREE.Color('#89B4F2'),
    sunIntensity: 1.45,
    hemiSky: new THREE.Color('#5E84BC'),
    hemiGround: new THREE.Color('#1E2A3D'),
    hemiIntensity: 0.72,
    cloudLight: new THREE.Color('#7E9EC9'),
    cloudShadow: new THREE.Color('#1B2A45'),
    starOpacity: 0.55,
    cabinAmbientIntensity: 0.7,
    cabinMoodColor: new THREE.Color('#FFE0B2'),
    cabinStripEmissive: 1.8,
    exposure: 1.0,
  },
  night: {
    skyZenith: new THREE.Color('#040A16'),
    skyHorizon: new THREE.Color('#0F1E36'),
    skyGround: new THREE.Color('#07101E'),
    fogColor: new THREE.Color('#0B1629'),
    sunDirection: new THREE.Vector3(-0.4, 0.55, -0.73).normalize(),
    sunColor: new THREE.Color('#8FB0E0'),
    sunIntensity: 0.85,
    hemiSky: new THREE.Color('#28426B'),
    hemiGround: new THREE.Color('#0C1624'),
    hemiIntensity: 0.45,
    cloudLight: new THREE.Color('#334D73'),
    cloudShadow: new THREE.Color('#0A1220'),
    starOpacity: 1.0,
    cabinAmbientIntensity: 0.62,
    cabinMoodColor: new THREE.Color('#FFD9A5'),
    cabinStripEmissive: 2.3,
    exposure: 1.04,
  },
};

export class CloudEnvironment extends THREE.Group {
  private skyMesh: THREE.Mesh;
  private skyUniforms: Record<string, THREE.IUniform>;
  private cloudLayers: THREE.Mesh[] = [];
  private cloudUniforms: Record<string, THREE.IUniform>;
  private cloudTexture: THREE.DataTexture;
  readonly sunLight: THREE.DirectionalLight;
  readonly rimLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  private currentPreset: EnvironmentPreset = 'daylight';
  private isSoftwareGl: boolean;

  constructor(isSoftwareGl: boolean) {
    super();
    this.name = 'CloudEnvironment';
    this.isSoftwareGl = isSoftwareGl;

    const spec = PRESETS.daylight;

    // 1. Atmospheric Rayleigh/Mie Sky Dome
    this.skyUniforms = {
      uZenith: { value: spec.skyZenith.clone() },
      uHorizon: { value: spec.skyHorizon.clone() },
      uGround: { value: spec.skyGround.clone() },
      uSunDir: { value: spec.sunDirection.clone() },
      uSunColor: { value: spec.sunColor.clone() },
      uStarOpacity: { value: spec.starOpacity },
    };

    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.skyUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uGround;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uStarOpacity;
        varying vec3 vWorldDir;

        float hash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = dir.y;
          vec3 col;
          if (h >= 0.0) {
            float t = pow(clamp(h, 0.0, 1.0), 0.52);
            col = mix(uHorizon, uZenith, t);
          } else {
            float t = pow(clamp(-h, 0.0, 1.0), 0.45);
            col = mix(uHorizon, uGround, t);
          }

          // Mie solar glow + crisp sun disc
          float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunAmt, 10.0) * 0.32;
          col += uSunColor * smoothstep(0.9985, 0.9996, sunAmt) * 1.4;

          // Subtle stratosphere stars for dusk / night
          if (uStarOpacity > 0.01 && h > 0.04) {
            vec3 cell = floor(dir * 260.0);
            float star = step(0.9965, hash(cell));
            col += vec3(0.85, 0.92, 1.0) * star * uStarOpacity * smoothstep(0.04, 0.35, h);
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(1400, 32, 20), skyMat);
    this.skyMesh.renderOrder = -20;
    this.add(this.skyMesh);

    // 2. Multi-Layered Procedural Volumetric-Style Cloud Deck beneath the cruising 777
    // Pre-bake a seamless tileable 256x256 FBM cloud heightmap texture once so
    // fragment shaders run at locked 60 FPS on mobile, laptops, and software WebGL.
    const cloudTex = this.createSeamlessCloudTexture(256);
    this.cloudTexture = cloudTex;

    this.cloudUniforms = {
      uTime: { value: 0 },
      uCloudTex: { value: cloudTex },
      uLightColor: { value: spec.cloudLight.clone() },
      uShadowColor: { value: spec.cloudShadow.clone() },
      uHorizonColor: { value: spec.skyHorizon.clone() },
      uSunDir: { value: spec.sunDirection.clone() },
      uDensity: { value: 1.0 },
    };

    const layerSpecs = [
      { y: -32, scale: 1850, opacity: 0.94, offset: 0.0, speed: 1.0 },
      { y: -22, scale: 1650, opacity: 0.72, offset: 1.7, speed: 1.25 },
      { y: -13, scale: 1400, opacity: 0.52, offset: 3.4, speed: 1.55 },
      { y: 72, scale: 1700, opacity: 0.24, offset: 5.1, speed: 0.7 }, // High cirrus veil
    ];

    const planeGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
    planeGeo.rotateX(-Math.PI / 2);

    layerSpecs.forEach((layer, idx) => {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          ...this.cloudUniforms,
          uLayerOffset: { value: layer.offset },
          uLayerOpacity: { value: layer.opacity },
          uLayerSpeed: { value: layer.speed },
          uIsCirrus: { value: idx === 3 ? 1.0 : 0.0 },
        },
        vertexShader: /* glsl */ `
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform sampler2D uCloudTex;
          uniform vec3 uLightColor;
          uniform vec3 uShadowColor;
          uniform vec3 uHorizonColor;
          uniform vec3 uSunDir;
          uniform float uDensity;
          uniform float uLayerOffset;
          uniform float uLayerOpacity;
          uniform float uLayerSpeed;
          uniform float uIsCirrus;
          varying vec3 vWorldPos;

          void main() {
            // Aircraft flies toward -Z so clouds drift smoothly toward +Z
            vec2 flow = vec2(0.0, -uTime * 0.0065 * uLayerSpeed);
            vec2 uvBase = vWorldPos.xz * (uIsCirrus > 0.5 ? 0.00058 : 0.00125) + flow + vec2(uLayerOffset * 0.29, uLayerOffset * 0.17);
            vec2 uvDetail = uvBase * 2.15 + vec2(0.37, -0.21) + flow * 0.45;

            vec4 s1 = texture2D(uCloudTex, uvBase);
            vec4 s2 = texture2D(uCloudTex, uvDetail);
            float shape = s1.r * 0.68 + s2.g * 0.32;

            float threshold = uIsCirrus > 0.5 ? 0.55 : (0.37 - uDensity * 0.04);
            float alpha = smoothstep(threshold, threshold + 0.34, shape) * uLayerOpacity;

            // Directional sunlight self-shadowing across cloud tops via 1 offset lookup
            vec2 sunStep = normalize(uSunDir.xz + vec2(0.0001)) * 0.022;
            float litSample = texture2D(uCloudTex, uvBase + sunStep).r;
            float lit = clamp((s1.r - litSample) * 3.1 + 0.64, 0.0, 1.0);
            vec3 cloudCol = mix(uShadowColor, uLightColor, lit);

            // Distance fade smoothly into horizon sky
            float dist = length(vWorldPos.xz);
            float radialFade = 1.0 - smoothstep(260.0, 820.0, dist);
            float horizonMix = smoothstep(220.0, 760.0, dist);
            cloudCol = mix(cloudCol, uHorizonColor, horizonMix * 0.82);

            float finalAlpha = alpha * radialFade;
            if (finalAlpha < 0.01) discard;
            gl_FragColor = vec4(cloudCol, finalAlpha);
          }
        `,
      });

      const mesh = new THREE.Mesh(planeGeo, mat);
      mesh.position.y = layer.y;
      mesh.scale.set(layer.scale, 1, layer.scale);
      mesh.renderOrder = -10 + idx;
      if (this.isSoftwareGl && (idx === 1 || idx === 2)) {
        mesh.visible = false;
      }
      this.cloudLayers.push(mesh);
      this.add(mesh);
    });

    // 3. Exterior Directional Sunlight + Rim + Hemisphere Fill
    this.sunLight = new THREE.DirectionalLight(spec.sunColor, spec.sunIntensity);
    this.sunLight.position.copy(spec.sunDirection).multiplyScalar(90);
    if (!this.isSoftwareGl) {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(1024, 1024);
      this.sunLight.shadow.camera.near = 10;
      this.sunLight.shadow.camera.far = 200;
      const d = 44;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.025;
    }
    this.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0xcde2ff, 0.85);
    this.rimLight.position.set(-55, 22, 50);
    this.add(this.rimLight);

    this.hemiLight = new THREE.HemisphereLight(
      spec.hemiSky,
      spec.hemiGround,
      spec.hemiIntensity,
    );
    this.add(this.hemiLight);
  }

  applyPreset(
    preset: EnvironmentPreset,
    scene: THREE.Scene,
    renderer?: THREE.WebGLRenderer,
  ): EnvironmentLightingSpec {
    this.currentPreset = preset;
    const spec = PRESETS[preset];

    this.skyUniforms.uZenith.value.copy(spec.skyZenith);
    this.skyUniforms.uHorizon.value.copy(spec.skyHorizon);
    this.skyUniforms.uGround.value.copy(spec.skyGround);
    this.skyUniforms.uSunDir.value.copy(spec.sunDirection);
    this.skyUniforms.uSunColor.value.copy(spec.sunColor);
    this.skyUniforms.uStarOpacity.value = spec.starOpacity;

    this.cloudUniforms.uLightColor.value.copy(spec.cloudLight);
    this.cloudUniforms.uShadowColor.value.copy(spec.cloudShadow);
    this.cloudUniforms.uHorizonColor.value.copy(spec.skyHorizon);
    this.cloudUniforms.uSunDir.value.copy(spec.sunDirection);
    this.cloudUniforms.uDensity.value = preset === 'cloudy' ? 1.4 : 1.0;

    this.sunLight.color.copy(spec.sunColor);
    this.sunLight.intensity = spec.sunIntensity;
    this.sunLight.position.copy(spec.sunDirection).multiplyScalar(90);

    this.hemiLight.color.copy(spec.hemiSky);
    this.hemiLight.groundColor.copy(spec.hemiGround);
    this.hemiLight.intensity = spec.hemiIntensity;

    scene.fog = new THREE.FogExp2(spec.fogColor.getHex(), 0.00125);
    scene.background = spec.skyHorizon.clone();
    if (renderer) {
      renderer.toneMappingExposure = spec.exposure;
    }
    return spec;
  }

  setQuality(quality: GraphicsQuality): void {
    // Performance mode or software WebGL shows primary + cirrus layers; High/Ultra hardware GPU shows all 4 cloud decks
    this.cloudLayers.forEach((layer, idx) => {
      if (this.isSoftwareGl || quality === 'performance') {
        layer.visible = idx === 0 || idx === 3;
      } else {
        layer.visible = true;
      }
    });
  }

  private createSeamlessCloudTexture(size: number): THREE.DataTexture {
    const data = new Uint8Array(size * size * 4);

    const hash = (x: number, y: number, period: number, seed: number): number => {
      const xi = ((x % period) + period) % period;
      const yi = ((y % period) + period) % period;
      const n = Math.sin(xi * 127.1 + yi * 311.7 + seed * 74.7) * 43758.5453;
      return n - Math.floor(n);
    };

    const periodicNoise = (
      u: number,
      v: number,
      freq: number,
      seed: number,
    ): number => {
      const x = u * freq;
      const y = v * freq;
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const fx = x - x0;
      const fy = y - y0;
      const sx = fx * fx * (3 - 2 * fx);
      const sy = fy * fy * (3 - 2 * fy);
      const a = hash(x0, y0, freq, seed);
      const b = hash(x0 + 1, y0, freq, seed);
      const c = hash(x0, y0 + 1, freq, seed);
      const d = hash(x0 + 1, y0 + 1, freq, seed);
      return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
    };

    const fbm = (u: number, v: number, baseFreq: number, seed: number): number => {
      let sum = 0;
      let amp = 0.52;
      let freq = baseFreq;
      let norm = 0;
      for (let o = 0; o < 4; o++) {
        sum += amp * periodicNoise(u, v, freq, seed + o * 13);
        norm += amp;
        freq *= 2;
        amp *= 0.48;
      }
      return sum / norm;
    };

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const macro = fbm(u, v, 4, 1);
        const detail = fbm(u, v, 8, 7);
        const idx = (y * size + x) * 4;
        data[idx] = Math.round(Math.min(1, Math.max(0, macro)) * 255);
        data[idx + 1] = Math.round(Math.min(1, Math.max(0, detail)) * 255);
        data[idx + 2] = 255;
        data[idx + 3] = 255;
      }
    }

    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
  }

  getSpec(): EnvironmentLightingSpec {
    return PRESETS[this.currentPreset];
  }

  update(elapsed: number): void {
    this.cloudUniforms.uTime.value = elapsed;
  }

  dispose(): void {
    this.cloudTexture.dispose();
    this.skyMesh.geometry.dispose();
    (this.skyMesh.material as THREE.Material).dispose();
    this.cloudLayers.forEach((m) => {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    });
  }
}
