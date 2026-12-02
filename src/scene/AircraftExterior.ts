import * as THREE from 'three';
import { createPIAFuselageTextures, createPIATailTexture } from './textures';

/**
 * Evaluates Boeing 777-300ER fuselage radius & vertical centerline offset along Z (-37m nose .. +36.86m tail)
 */
function fuselageProfileAtZ(z: number): { radius: number; yOffset: number } {
  const R = 3.1;
  // Nose ogive: z from -37.0 to -25.8
  if (z < -25.8) {
    const t = Math.max(0, Math.min(1, (z + 37.0) / 11.2));
    // Smooth aerodynamic nose droop & radome curve
    const radius = R * Math.pow(Math.sin(t * (Math.PI / 2)), 0.62);
    const yOffset = -0.62 * Math.pow(1 - t, 1.85);
    return { radius: Math.max(0.04, radius), yOffset };
  }
  // Aft tailcone taper: z from +26.5 to +36.86
  if (z > 26.5) {
    const t = Math.max(0, Math.min(1, (z - 26.5) / 10.36));
    const radius = R * (1 - Math.pow(t, 1.55) * 0.94);
    const yOffset = 1.05 * Math.pow(t, 1.45);
    return { radius: Math.max(0.14, radius), yOffset };
  }
  return { radius: R, yOffset: 0 };
}

/**
 * Builds a lofted tubular shell over a specified Z range and circumferential angle span.
 * Angle 0 = bottom belly (-Y), PI/2 = right (+X), PI = top crown (+Y), 3PI/2 = left (-X).
 */
function buildLoftedHullSection(params: {
  zStations: number[];
  angleStart: number;
  angleEnd: number;
  radialSegments: number;
  zMinUV?: number;
  zMaxUV?: number;
}): THREE.BufferGeometry {
  const { zStations, angleStart, angleEnd, radialSegments } = params;
  const zMinUV = params.zMinUV ?? -37.0;
  const zMaxUV = params.zMaxUV ?? 36.86;
  const zSpan = zMaxUV - zMinUV;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const ringCount = zStations.length;
  const cols = radialSegments + 1;

  for (let r = 0; r < ringCount; r++) {
    const z = zStations[r];
    const { radius, yOffset } = fuselageProfileAtZ(z);
    const u = (z - zMinUV) / zSpan;

    for (let c = 0; c <= radialSegments; c++) {
      const frac = c / radialSegments;
      const theta = angleStart + (angleEnd - angleStart) * frac;
      // theta=0 -> bottom (0, -R), theta=PI/2 -> right (+R, 0), theta=PI -> top (0, +R)
      const x = Math.sin(theta) * radius;
      const y = -Math.cos(theta) * radius + yOffset;

      positions.push(x, y, z);
      const v = ((theta / (Math.PI * 2)) % 1 + 1) % 1;
      uvs.push(u, v);
    }
  }

  for (let r = 0; r < ringCount - 1; r++) {
    for (let c = 0; c < radialSegments; c++) {
      const a = r * cols + c;
      const b = (r + 1) * cols + c;
      const d = (r + 1) * cols + (c + 1);
      const e = r * cols + (c + 1);
      indices.push(a, e, b);
      indices.push(b, e, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a swept supercritical airfoil wing (for main wings & horizontal stabilizers)
 */
function buildSweptWingGeometry(params: {
  side: 1 | -1;
  stations: Array<{
    spanX: number;
    y: number;
    leadZ: number;
    chord: number;
    thickness: number;
    twistDeg?: number;
  }>;
}): THREE.BufferGeometry {
  const { side, stations } = params;
  // Smooth NACA-like supercritical airfoil profile (upper + lower loop, 24 samples)
  const profileCount = 24;
  const profilePts: Array<[number, number]> = [];
  for (let i = 0; i <= profileCount; i++) {
    const beta = (i / profileCount) * Math.PI * 2;
    // x from 0 (leading edge) to 1 (trailing edge) and back
    const xc = 0.5 * (1 - Math.cos(beta));
    const upper = beta <= Math.PI ? 1 : -1;
    // NACA 4-digit thickness distribution + gentle camber
    const yt =
      5 *
      (0.2969 * Math.sqrt(Math.max(0.0001, xc)) -
        0.126 * xc -
        0.3516 * xc * xc +
        0.2843 * xc * xc * xc -
        0.1015 * xc * xc * xc * xc);
    const camber = 0.018 * Math.sin(xc * Math.PI);
    profilePts.push([xc, camber + upper * yt]);
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ringPts = profilePts.length;

  for (let s = 0; s < stations.length; s++) {
    const st = stations[s];
    const u = s / (stations.length - 1);
    const twist = THREE.MathUtils.degToRad(st.twistDeg ?? 0);
    const cosT = Math.cos(twist);
    const sinT = Math.sin(twist);

    for (let p = 0; p < ringPts; p++) {
      const [xc, yc] = profilePts[p];
      const localZ = xc * st.chord;
      const localY = yc * st.chord * st.thickness;

      const rotZ = localZ * cosT - localY * sinT;
      const rotY = localZ * sinT + localY * cosT;

      positions.push(st.spanX * side, st.y + rotY, st.leadZ + rotZ);
      uvs.push(u, p / (ringPts - 1));
    }
  }

  for (let s = 0; s < stations.length - 1; s++) {
    for (let p = 0; p < ringPts - 1; p++) {
      const a = s * ringPts + p;
      const b = (s + 1) * ringPts + p;
      const c = (s + 1) * ringPts + (p + 1);
      const d = s * ringPts + (p + 1);
      if (side > 0) {
        indices.push(a, b, d);
        indices.push(b, c, d);
      } else {
        indices.push(a, d, b);
        indices.push(b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a swept vertical tailfin airfoil mesh mapped cleanly to [0..1] UV for the PIA Flag artwork
 */
function buildVerticalTailfinGeometry(): THREE.BufferGeometry {
  const height = 11.4;
  const rootLeadZ = 21.8;
  const rootChord = 12.2;
  const tipLeadZ = 30.8;
  const tipChord = 4.4;
  const rootY = 2.65;

  const yStations = 10;
  const xSamples = 14; // along chord both sides
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Build symmetric airfoil for left & right faces
  for (const side of [-1, 1]) {
    const baseIndex = positions.length / 3;
    for (let iy = 0; iy <= yStations; iy++) {
      const v = iy / yStations;
      const y = rootY + v * height;
      const leadZ = THREE.MathUtils.lerp(rootLeadZ, tipLeadZ, v);
      const chord = THREE.MathUtils.lerp(rootChord, tipChord, v);
      const maxHalfThick = THREE.MathUtils.lerp(0.42, 0.14, v);

      for (let ix = 0; ix <= xSamples; ix++) {
        const u = ix / xSamples;
        const z = leadZ + u * chord;
        const tProfile =
          Math.sin(Math.pow(u, 0.72) * Math.PI) * maxHalfThick;
        const x = side * tProfile;
        positions.push(x, y, z);
        uvs.push(u, 1 - v);
      }
    }

    const rowLen = xSamples + 1;
    for (let iy = 0; iy < yStations; iy++) {
      for (let ix = 0; ix < xSamples; ix++) {
        const a = baseIndex + iy * rowLen + ix;
        const b = baseIndex + (iy + 1) * rowLen + ix;
        const c = baseIndex + (iy + 1) * rowLen + (ix + 1);
        const d = baseIndex + iy * rowLen + (ix + 1);
        if (side > 0) {
          indices.push(a, d, b);
          indices.push(b, d, c);
        } else {
          indices.push(a, b, d);
          indices.push(b, c, d);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a single high-detail GE90-115B turbofan engine nacelle + spinning fan + pylon
 */
function buildGE90Engine(
  side: 1 | -1,
  mats: {
    cowling: THREE.Material;
    piaGreen: THREE.Material;
    gold: THREE.Material;
    titanium: THREE.Material;
    darkMetal: THREE.Material;
    fanBlade: THREE.Material;
    white: THREE.Material;
  },
): { group: THREE.Group; fanHub: THREE.Group } {
  const group = new THREE.Group();
  group.name = side > 0 ? 'GE90_Engine_Right' : 'GE90_Engine_Left';

  // Sculpted nacelle outer cowl via LatheGeometry (radius ~1.88m, length ~6.4m)
  const cowlPoints: THREE.Vector2[] = [
    new THREE.Vector2(1.48, -3.1),
    new THREE.Vector2(1.68, -2.92),
    new THREE.Vector2(1.86, -2.2),
    new THREE.Vector2(1.92, -0.6),
    new THREE.Vector2(1.84, 1.4),
    new THREE.Vector2(1.62, 2.75),
    new THREE.Vector2(1.42, 3.1),
    new THREE.Vector2(1.36, 2.9),
    new THREE.Vector2(1.52, 0.2),
    new THREE.Vector2(1.52, -2.35),
    new THREE.Vector2(1.48, -3.1),
  ];
  const cowlGeo = new THREE.LatheGeometry(cowlPoints, 36);
  cowlGeo.rotateX(Math.PI / 2);
  const cowlMesh = new THREE.Mesh(cowlGeo, mats.cowling);
  cowlMesh.castShadow = true;
  cowlMesh.receiveShadow = true;
  group.add(cowlMesh);

  // Polished titanium intake lip ring
  const lipGeo = new THREE.TorusGeometry(1.56, 0.14, 16, 36);
  const lipMesh = new THREE.Mesh(lipGeo, mats.titanium);
  lipMesh.position.z = -3.02;
  group.add(lipMesh);

  // PIA green & gold accent stripe around engine nacelle
  const stripeGeo = new THREE.CylinderGeometry(1.925, 1.915, 0.85, 36, 1, true);
  stripeGeo.rotateX(Math.PI / 2);
  const stripeMesh = new THREE.Mesh(stripeGeo, mats.piaGreen);
  stripeMesh.position.z = -0.7;
  group.add(stripeMesh);

  const goldRingGeo = new THREE.CylinderGeometry(1.93, 1.93, 0.1, 36, 1, true);
  goldRingGeo.rotateX(Math.PI / 2);
  const goldRing = new THREE.Mesh(goldRingGeo, mats.gold);
  goldRing.position.z = -1.16;
  group.add(goldRing);

  // Core exhaust nozzle & tailcone
  const coreGeo = new THREE.CylinderGeometry(0.95, 1.24, 2.2, 28);
  coreGeo.rotateX(Math.PI / 2);
  const coreMesh = new THREE.Mesh(coreGeo, mats.titanium);
  coreMesh.position.z = 3.2;
  group.add(coreMesh);

  const exhaustPlugGeo = new THREE.ConeGeometry(0.55, 1.75, 24);
  exhaustPlugGeo.rotateX(Math.PI / 2);
  const exhaustPlug = new THREE.Mesh(exhaustPlugGeo, mats.darkMetal);
  exhaustPlug.position.z = 4.65;
  group.add(exhaustPlug);

  // Dark acoustic backing bulkhead behind fan blades
  const backingGeo = new THREE.CircleGeometry(1.5, 28);
  const backing = new THREE.Mesh(backingGeo, mats.darkMetal);
  backing.position.z = -1.6;
  backing.rotation.y = Math.PI;
  group.add(backing);

  // Animated 22-blade swept composite GE90 fan assembly
  const fanHub = new THREE.Group();
  fanHub.position.z = -2.25;

  const spinnerGeo = new THREE.ConeGeometry(0.42, 1.05, 24);
  spinnerGeo.rotateX(-Math.PI / 2);
  const spinner = new THREE.Mesh(spinnerGeo, mats.darkMetal);
  spinner.position.z = -0.35;
  fanHub.add(spinner);

  // Iconic white spinner spiral dot
  const spiralGeo = new THREE.TorusGeometry(0.18, 0.025, 8, 16, Math.PI * 1.4);
  const spiral = new THREE.Mesh(spiralGeo, mats.white);
  spiral.position.z = -0.58;
  fanHub.add(spiral);

  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, 0);
  bladeShape.quadraticCurveTo(0.14, 0.55, 0.08, 1.18);
  bladeShape.lineTo(-0.08, 1.18);
  bladeShape.quadraticCurveTo(-0.16, 0.62, -0.06, 0);
  bladeShape.closePath();

  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.025,
    bevelEnabled: false,
  });
  bladeGeo.translate(0, 0.3, -0.012);

  const bladeCount = 22;
  for (let i = 0; i < bladeCount; i++) {
    const angle = (i / bladeCount) * Math.PI * 2;
    const holder = new THREE.Group();
    holder.rotation.z = angle;
    const blade = new THREE.Mesh(bladeGeo, mats.fanBlade);
    blade.rotation.y = 0.58; // aerodynamic pitch twist
    holder.add(blade);
    fanHub.add(holder);
  }
  group.add(fanHub);

  // Aerodynamic engine-to-wing pylon tucked cleanly beneath the swept wing underside
  const pylonShape = new THREE.Shape();
  pylonShape.moveTo(-1.1, 0.0);
  pylonShape.lineTo(4.2, 0.15);
  pylonShape.lineTo(4.6, 0.62);
  pylonShape.lineTo(0.8, 0.72);
  pylonShape.lineTo(-1.0, 0.42);
  pylonShape.closePath();

  const pylonGeo = new THREE.ExtrudeGeometry(pylonShape, {
    depth: 0.46,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 1,
  });
  pylonGeo.rotateY(Math.PI / 2);
  pylonGeo.translate(-0.23, 1.18, 0.65);
  const pylon = new THREE.Mesh(pylonGeo, mats.cowling);
  pylon.castShadow = true;
  group.add(pylon);

  // Hang GE90-115B authentically forward and beneath the wing leading edge
  group.position.set(side * 9.8, -1.85, -7.1);
  return { group, fanHub };
}

export class AircraftExterior extends THREE.Group {
  readonly upperFuselage = new THREE.Group();
  readonly lowerFuselage = new THREE.Group();
  readonly wings = new THREE.Group();
  readonly engines = new THREE.Group();
  readonly tailEmpennage = new THREE.Group();

  private upperMat: THREE.MeshPhysicalMaterial;
  private sideSkinMat: THREE.MeshPhysicalMaterial;
  private fanHubs: THREE.Group[] = [];
  private strobeLights: THREE.Mesh[] = [];
  private texturesToDispose: THREE.Texture[] = [];
  private cutawayFactor = 0;

  constructor(maxAniso: number) {
    super();
    this.name = 'AircraftExterior_B777_300ER';

    const { map: liveryMap, bumpMap: liveryBump } =
      createPIAFuselageTextures(maxAniso);
    const tailMap = createPIATailTexture(maxAniso);
    this.texturesToDispose.push(liveryMap, liveryBump, tailMap);

    // Clearcoat aviation paint material for exterior fuselage
    const hullMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: liveryMap,
      bumpMap: liveryBump,
      bumpScale: 0.015,
      roughness: 0.24,
      metalness: 0.14,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
      side: THREE.FrontSide,
    });

    this.upperMat = hullMat.clone();
    this.upperMat.transparent = true;
    this.upperMat.opacity = 1;

    // Exterior window-belt side skin (fades cleanly in first-person seat view so windows never double-occlude)
    this.sideSkinMat = hullMat.clone();
    this.sideSkinMat.transparent = true;
    this.sideSkinMat.opacity = 1;

    const wingMat = new THREE.MeshPhysicalMaterial({
      color: 0xe6e7e3,
      roughness: 0.3,
      metalness: 0.28,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22,
    });

    const piaGreenMat = new THREE.MeshPhysicalMaterial({
      color: 0x006b3f,
      roughness: 0.28,
      metalness: 0.15,
      clearcoat: 0.75,
    });

    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xc6a76a,
      roughness: 0.26,
      metalness: 0.85,
    });

    const titaniumMat = new THREE.MeshStandardMaterial({
      color: 0xc9ced2,
      roughness: 0.22,
      metalness: 0.9,
    });

    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x1c2326,
      roughness: 0.42,
      metalness: 0.72,
    });

    const fanBladeMat = new THREE.MeshStandardMaterial({
      color: 0x262e33,
      roughness: 0.32,
      metalness: 0.65,
    });

    const whiteMat = new THREE.MeshStandardMaterial({
      color: 0xf6f5ef,
      roughness: 0.35,
      metalness: 0.1,
    });

    const cockpitGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0a1622,
      roughness: 0.06,
      metalness: 0.25,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    });

    // 1. Nose & Cockpit Section (-37.0m .. -25.8m)
    const noseStations = [
      -37.0, -36.85, -36.5, -35.9, -35.0, -33.8, -32.4, -30.8, -29.0, -27.2,
      -25.8,
    ];
    const noseGeo = buildLoftedHullSection({
      zStations: noseStations,
      angleStart: 0,
      angleEnd: Math.PI * 2,
      radialSegments: 44,
    });
    const noseMesh = new THREE.Mesh(noseGeo, hullMat);
    noseMesh.castShadow = true;
    noseMesh.receiveShadow = true;
    this.lowerFuselage.add(noseMesh);

    // Sculpted 6-pane Boeing 777 cockpit windshield
    const cockpitGroup = new THREE.Group();
    const paneSpecs = [
      { angle: -0.22, w: 0.96, h: 0.64, x: -0.52, z: -32.65, rotY: 0.32 },
      { angle: 0.22, w: 0.96, h: 0.64, x: 0.52, z: -32.65, rotY: -0.32 },
      { angle: -0.64, w: 0.88, h: 0.58, x: -1.32, z: -32.1, rotY: 0.85 },
      { angle: 0.64, w: 0.88, h: 0.58, x: 1.32, z: -32.1, rotY: -0.85 },
      { angle: -1.04, w: 0.72, h: 0.52, x: -1.86, z: -31.35, rotY: 1.3 },
      { angle: 1.04, w: 0.72, h: 0.52, x: 1.86, z: -31.35, rotY: -1.3 },
    ];
    for (const p of paneSpecs) {
      const pane = new THREE.Mesh(
        new THREE.BoxGeometry(p.w, p.h, 0.08),
        cockpitGlassMat,
      );
      pane.position.set(p.x, 1.04, p.z);
      pane.rotation.set(-0.34, p.rotY, 0);
      cockpitGroup.add(pane);
    }
    this.lowerFuselage.add(cockpitGroup);

    // 2. Main Cabin Hull (-25.8m .. +28.2m) split into Lower Belly + Cutaway Upper Crown + Window-Belt Outer Skin
    const midStations: number[] = [];
    for (let z = -25.8; z <= 28.2; z += 1.8) {
      midStations.push(Number(z.toFixed(2)));
    }
    if (midStations[midStations.length - 1] < 28.2) midStations.push(28.2);

    // Lower Belly Cradle: from left sill (-82 deg -> 278 deg = 1.54*PI) around bottom (0) to right sill (+82 deg = 0.46*PI)
    const lowerRightGeo = buildLoftedHullSection({
      zStations: midStations,
      angleStart: 0,
      angleEnd: Math.PI * 0.48,
      radialSegments: 16,
    });
    const lowerLeftGeo = buildLoftedHullSection({
      zStations: midStations,
      angleStart: Math.PI * 1.52,
      angleEnd: Math.PI * 2.0,
      radialSegments: 16,
    });
    const lowerRight = new THREE.Mesh(lowerRightGeo, hullMat);
    const lowerLeft = new THREE.Mesh(lowerLeftGeo, hullMat);
    lowerRight.castShadow = true;
    lowerLeft.castShadow = true;
    lowerRight.receiveShadow = true;
    lowerLeft.receiveShadow = true;
    this.lowerFuselage.add(lowerRight, lowerLeft);

    // Exterior Window-Belt Skin Strip (0.48*PI .. 0.65*PI right, 1.35*PI .. 1.52*PI left)
    // Kept visible in exterior & cutaway, smoothly hidden in interior seat view so true 3D cabin windows show real wings/clouds!
    const beltRightGeo = buildLoftedHullSection({
      zStations: midStations,
      angleStart: Math.PI * 0.48,
      angleEnd: Math.PI * 0.66,
      radialSegments: 8,
    });
    const beltLeftGeo = buildLoftedHullSection({
      zStations: midStations,
      angleStart: Math.PI * 1.34,
      angleEnd: Math.PI * 1.52,
      radialSegments: 8,
    });
    const beltRight = new THREE.Mesh(beltRightGeo, this.sideSkinMat);
    const beltLeft = new THREE.Mesh(beltLeftGeo, this.sideSkinMat);
    this.lowerFuselage.add(beltRight, beltLeft);

    // Cutaway Upper Fuselage Crown (0.66*PI .. 1.34*PI) — lifts & dissolves smoothly in Cutaway mode!
    const upperCrownGeo = buildLoftedHullSection({
      zStations: midStations,
      angleStart: Math.PI * 0.66,
      angleEnd: Math.PI * 1.34,
      radialSegments: 24,
    });
    const upperCrownMesh = new THREE.Mesh(upperCrownGeo, this.upperMat);
    upperCrownMesh.castShadow = true;
    upperCrownMesh.receiveShadow = true;
    this.upperFuselage.add(upperCrownMesh);

    // Dorsal Satcom fairing & VHF blade antennas on upper crown
    const satcomGeo = new THREE.CapsuleGeometry(0.45, 2.2, 8, 16);
    satcomGeo.rotateX(Math.PI / 2);
    satcomGeo.scale(1.1, 0.55, 1.0);
    const satcom = new THREE.Mesh(satcomGeo, this.upperMat);
    satcom.position.set(0, 3.12, -2.5);
    this.upperFuselage.add(satcom);

    // 3. Aft Tapered Tailcone (+28.2m .. +36.86m)
    const tailStations = [28.2, 29.8, 31.4, 33.0, 34.5, 35.8, 36.86];
    const tailConeGeo = buildLoftedHullSection({
      zStations: tailStations,
      angleStart: 0,
      angleEnd: Math.PI * 2,
      radialSegments: 36,
    });
    const tailConeMesh = new THREE.Mesh(tailConeGeo, hullMat);
    tailConeMesh.castShadow = true;
    tailConeMesh.receiveShadow = true;
    this.lowerFuselage.add(tailConeMesh);

    // APU metallic exhaust cone at very tip of tail
    const apuGeo = new THREE.ConeGeometry(0.28, 0.9, 18);
    apuGeo.rotateX(Math.PI / 2);
    const apu = new THREE.Mesh(apuGeo, titaniumMat);
    apu.position.set(0, 1.04, 37.1);
    this.lowerFuselage.add(apu);

    // Wing-to-body aerodynamic belly fairing blister
    const fairingGeo = new THREE.CapsuleGeometry(3.22, 16.0, 12, 24);
    fairingGeo.rotateX(Math.PI / 2);
    fairingGeo.scale(1.06, 0.48, 1.0);
    const fairing = new THREE.Mesh(fairingGeo, wingMat);
    fairing.position.set(0, -1.85, -1.8);
    this.lowerFuselage.add(fairing);

    // 4. Swept Airfoil Wings + Raked Boeing 777-300ER Wingtips + Flap Fairings + Nav Lights
    const mainWingStations = [
      { spanX: 2.8, y: -1.15, leadZ: -10.4, chord: 13.8, thickness: 0.145, twistDeg: 2.0 },
      { spanX: 9.8, y: -0.45, leadZ: -6.2, chord: 9.6, thickness: 0.125, twistDeg: 0.8 },
      { spanX: 19.5, y: 0.65, leadZ: -0.2, chord: 6.2, thickness: 0.11, twistDeg: -0.4 },
      { spanX: 28.4, y: 1.72, leadZ: 5.3, chord: 3.3, thickness: 0.095, twistDeg: -1.5 },
      // Iconic raked Boeing 777-300ER swept wingtip
      { spanX: 32.4, y: 2.38, leadZ: 9.2, chord: 1.15, thickness: 0.08, twistDeg: -2.2 },
    ];

    for (const side of [-1, 1] as const) {
      const wingGeo = buildSweptWingGeometry({ side, stations: mainWingStations });
      const wingMesh = new THREE.Mesh(wingGeo, wingMat);
      wingMesh.castShadow = true;
      wingMesh.receiveShadow = true;
      this.wings.add(wingMesh);

      // Painted PIA Green raked wingtip accent
      const tipCapGeo = new THREE.BoxGeometry(0.45, 0.12, 1.12);
      const tipCap = new THREE.Mesh(tipCapGeo, piaGreenMat);
      tipCap.position.set(side * 32.25, 2.38, 9.7);
      tipCap.rotation.y = side * -0.45;
      this.wings.add(tipCap);

      // 4 Under-wing Flap Track Canoe Fairings per wing
      const fairingX = [6.8, 12.8, 17.6, 22.4];
      fairingX.forEach((fx, idx) => {
        const canoe = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.18 - idx * 0.02, 2.6 - idx * 0.35, 6, 12),
          wingMat,
        );
        canoe.rotation.x = Math.PI / 2;
        const t = (fx - 2.8) / (28.4 - 2.8);
        canoe.position.set(
          side * fx,
          THREE.MathUtils.lerp(-1.45, 0.82, t),
          THREE.MathUtils.lerp(1.4, 7.6, t),
        );
        this.wings.add(canoe);
      });

      // Navigation Lights (Red Port -X, Green Starboard +X) + Pulsing White Strobe
      const navLight = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 12, 12),
        new THREE.MeshBasicMaterial({
          color: side < 0 ? 0xff2e2e : 0x1aff6b,
        }),
      );
      navLight.position.set(side * 32.48, 2.39, 9.25);
      this.wings.add(navLight);

      const strobe = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 12, 12),
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.9,
        }),
      );
      strobe.position.set(side * 32.5, 2.41, 10.1);
      this.strobeLights.push(strobe);
      this.wings.add(strobe);
    }

    // 5. Twin GE90-115B High-Bypass Turbofan Engines
    for (const side of [-1, 1] as const) {
      const { group, fanHub } = buildGE90Engine(side, {
        cowling: wingMat,
        piaGreen: piaGreenMat,
        gold: goldMat,
        titanium: titaniumMat,
        darkMetal: darkMetalMat,
        fanBlade: fanBladeMat,
        white: whiteMat,
      });
      this.engines.add(group);
      this.fanHubs.push(fanHub);
    }

    // 6. Empennage: PIA Flag Vertical Tailfin + Horizontal Stabilizers
    const tailMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: tailMap,
      roughness: 0.25,
      metalness: 0.12,
      clearcoat: 0.8,
      clearcoatRoughness: 0.16,
    });
    const vTail = new THREE.Mesh(buildVerticalTailfinGeometry(), tailMat);
    vTail.castShadow = true;
    vTail.receiveShadow = true;
    this.tailEmpennage.add(vTail);

    const hStabStations = [
      { spanX: 0.9, y: 1.05, leadZ: 28.4, chord: 6.2, thickness: 0.11, twistDeg: 0 },
      { spanX: 6.4, y: 1.68, leadZ: 31.6, chord: 3.8, thickness: 0.095, twistDeg: 0 },
      { spanX: 10.8, y: 2.25, leadZ: 34.4, chord: 1.75, thickness: 0.08, twistDeg: 0 },
    ];
    for (const side of [-1, 1] as const) {
      const hStab = new THREE.Mesh(
        buildSweptWingGeometry({ side, stations: hStabStations }),
        wingMat,
      );
      hStab.castShadow = true;
      this.tailEmpennage.add(hStab);
    }

    // Red anti-collision beacon atop tailfin
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xff2222 }),
    );
    beacon.position.set(0, 14.12, 32.5);
    this.strobeLights.push(beacon);
    this.tailEmpennage.add(beacon);

    this.add(
      this.lowerFuselage,
      this.upperFuselage,
      this.wings,
      this.engines,
      this.tailEmpennage,
    );
  }

  /**
   * Smoothly controls cutaway opening (0 = closed exterior, 1 = fully open cutaway)
   * and interior mode (hides exterior window-belt skin so interior 3D windows have crystal-clear views of wings & clouds).
   */
  setCutawayState(cutawayAmount: number, inFirstPersonCabin: boolean): void {
    this.cutawayFactor = THREE.MathUtils.clamp(cutawayAmount, 0, 1);

    // Upper crown smoothly lifts and fades completely out before cutaway reaches 1.0 (no ghost shell)
    const upperAlpha = inFirstPersonCabin
      ? 1.0
      : THREE.MathUtils.clamp(1.0 - this.cutawayFactor * 1.45, 0, 1);
    this.upperMat.opacity = upperAlpha;
    this.upperFuselage.visible = upperAlpha > 0.02;
    this.upperFuselage.position.y = inFirstPersonCabin
      ? 0
      : this.cutawayFactor * 3.4;

    // In first-person cabin mode, hide outer window-belt skin so interior sculpted window frames open straight to 3D sky & wings!
    const sideAlpha = inFirstPersonCabin ? 0.0 : 1.0;
    this.sideSkinMat.opacity = sideAlpha;
    this.sideSkinMat.visible = sideAlpha > 0.05;
  }

  update(delta: number, elapsed: number): void {
    // Spin massive GE90 turbofan blades smoothly
    for (let i = 0; i < this.fanHubs.length; i++) {
      this.fanHubs[i].rotation.z += delta * (i === 0 ? 11.5 : -11.5);
    }

    // Aviation double-flash wingtip strobes
    const pulse = elapsed % 1.4;
    const flash =
      (pulse > 0.0 && pulse < 0.08) || (pulse > 0.16 && pulse < 0.24)
        ? 1.0
        : 0.12;
    for (const s of this.strobeLights) {
      const m = s.material as THREE.MeshBasicMaterial;
      m.opacity = flash;
      s.scale.setScalar(0.75 + flash * 0.55);
    }
  }

  dispose(): void {
    this.texturesToDispose.forEach((t) => t.dispose());
    this.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });
  }
}
