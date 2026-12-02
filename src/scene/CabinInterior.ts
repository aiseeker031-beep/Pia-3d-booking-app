import * as THREE from 'three';
import type {
  AircraftConfiguration,
  CabinClass,
  FlightOption,
  IFEChannel,
  SeatMetadata,
} from '../types';
import type { EnvironmentLightingSpec } from './CloudEnvironment';
import {
  createBulkheadTexture,
  createBusinessLeatherTextures,
  createCabinFabricTextures,
  createCarpetTexture,
  IFEScreenRenderer,
} from './textures';

/**
 * Creates a sculpted ergonomic passenger seat cushion + backrest side profile via ExtrudeGeometry
 * (authentic contoured aviation cushion — never a primitive box!)
 */
function createSculptedCushionGeometry(
  width: number,
  seatDepth: number,
  backHeight: number,
  isBusiness: boolean,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Side profile in (Z, Y) coordinates — Z forward is negative, backrest at positive Z
  const d = seatDepth;
  const h = backHeight;
  const thick = isBusiness ? 0.14 : 0.095;

  // Front thigh bolster curve
  shape.moveTo(-d * 0.55, 0.34);
  shape.quadraticCurveTo(-d * 0.62, 0.44, -d * 0.45, 0.46);
  // Seat pan gentle ergonomic scoop
  shape.quadraticCurveTo(-d * 0.05, 0.42, d * 0.24, 0.45);
  // Lumbar support curve going up backrest
  shape.quadraticCurveTo(d * 0.34, 0.56, d * 0.38, 0.45 + h * 0.45);
  // Upper shoulder contour to top of backrest
  shape.quadraticCurveTo(d * 0.44, 0.45 + h * 0.86, d * 0.36, 0.45 + h);
  // Rounded top cap
  shape.quadraticCurveTo(d * 0.46, 0.45 + h + 0.03, d * 0.52, 0.45 + h - 0.06);
  // Back shell outer curve descending
  shape.lineTo(d * 0.48 + thick * 0.5, 0.36);
  shape.quadraticCurveTo(d * 0.42, 0.28, -d * 0.48, 0.31);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.02,
    bevelSegments: 1,
    curveSegments: 6,
  });
  // Rotate so profile X becomes +Z (back) and extrude depth becomes X (centered)
  geo.rotateY(-Math.PI / 2);
  geo.translate(width / 2, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a winged sculpted headrest geometry
 */
function createWingedHeadrestGeometry(width: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const hw = width * 0.42;
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.quadraticCurveTo(hw + 0.03, 0.1, hw - 0.02, 0.21);
  shape.quadraticCurveTo(0, 0.24, -hw + 0.02, 0.21);
  shape.quadraticCurveTo(-hw - 0.03, 0.1, -hw, 0);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.014,
    bevelSegments: 1,
    curveSegments: 5,
  });
  geo.translate(0, 0, -0.03);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates curved sculpted armrest pair + structural support frame
 */
function createSeatFrameGeometry(
  width: number,
  depth: number,
  isBusiness: boolean,
): THREE.BufferGeometry {
  const hw = width * 0.52;
  const armH = isBusiness ? 0.62 : 0.59;
  const armW = isBusiness ? 0.09 : 0.048;

  const shape = new THREE.Shape();
  shape.moveTo(-depth * 0.42, 0.0);
  shape.lineTo(-depth * 0.36, 0.34);
  shape.lineTo(-depth * 0.44, armH);
  shape.lineTo(depth * 0.38, armH + 0.02);
  shape.lineTo(depth * 0.44, 0.0);
  shape.lineTo(depth * 0.3, 0.0);
  shape.lineTo(depth * 0.26, 0.32);
  shape.lineTo(-depth * 0.24, 0.32);
  shape.lineTo(-depth * 0.28, 0.0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: armW,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 1,
  });
  geo.rotateY(-Math.PI / 2);
  geo.translate(hw, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a real 3D multi-layer beveled oval aircraft window frame
 */
function createWindowFrameGeometry(): THREE.BufferGeometry {
  const outer = new THREE.Shape();
  outer.absellipse(0, 0, 0.21, 0.27, 0, Math.PI * 2, false, 0);
  const hole = new THREE.Path();
  hole.absellipse(0, 0, 0.145, 0.205, 0, Math.PI * 2, true, 0);
  outer.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(outer, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.018,
    bevelSegments: 1,
    curveSegments: 10,
  });
  geo.translate(0, 0, -0.07);
  geo.computeVertexNormals();
  return geo;
}

interface SeatClassInstancedBatch {
  cushion: THREE.InstancedMesh;
  headrest: THREE.InstancedMesh;
  frameL: THREE.InstancedMesh;
  frameR: THREE.InstancedMesh;
  shellBack: THREE.InstancedMesh;
  ifeScreen: THREE.InstancedMesh;
  seatIds: string[];
}

export class CabinInterior extends THREE.Group {
  readonly leftCabinWall = new THREE.Group();
  readonly rightCabinWall = new THREE.Group();
  readonly cabinCeiling = new THREE.Group();
  readonly passengerSeating = new THREE.Group();
  readonly galleys = new THREE.Group();
  readonly cabinPartitions = new THREE.Group();
  readonly windows = new THREE.Group();
  readonly cabinLights = new THREE.Group();

  readonly hitProxyMesh: THREE.InstancedMesh;
  readonly ifeRenderer: IFEScreenRenderer;

  private config: AircraftConfiguration;
  private seatBatches: Partial<Record<CabinClass, SeatClassInstancedBatch>> = {};
  private seatIndexMap = new Map<string, { cabin: CabinClass; idx: number }>();

  // Highlight & selection indicators
  private selectedMarkersGroup = new THREE.Group();
  private hoverOutlineMesh: THREE.Group;

  // Interactive Hero Rig (animated recline, tray table, footrest, window shade for inspected seat)
  private heroRigGroup = new THREE.Group();
  private heroBackrestPivot = new THREE.Group();
  private heroFootrestPivot = new THREE.Group();
  private heroTrayPivot = new THREE.Group();
  private heroIfeMesh: THREE.Mesh;
  private heroWindowShadeGroup = new THREE.Group();
  private heroWindowShadeBlade: THREE.Mesh;
  private activeInspectedSeat: SeatMetadata | null = null;
  private currentRecline = 0;
  private targetRecline = 0;
  private currentShade = 0;
  private targetShade = 0;
  private currentTray = 0;
  private targetTray = 0;

  // Ceiling & cabin lighting controls
  private ceilingMaterials: THREE.MeshStandardMaterial[] = [];
  private coveStripMat: THREE.MeshStandardMaterial;
  private aisleStripMat: THREE.MeshStandardMaterial;
  private cabinPointLights: THREE.PointLight[] = [];
  private texturesToDispose: THREE.Texture[] = [];

  constructor(
    config: AircraftConfiguration,
    maxAniso: number,
    isSoftwareGl = false,
  ) {
    super();
    this.name = 'CabinInterior_B777_300ER';
    this.config = config;

    this.ifeRenderer = new IFEScreenRenderer(maxAniso);

    const floorY = config.cabinFloorY;
    const carpetTex = createCarpetTexture(maxAniso);
    const bulkheadTex = createBulkheadTexture(maxAniso);
    const bizLeather = createBusinessLeatherTextures(maxAniso);
    const premFabric = createCabinFabricTextures('#0E4E37', '#C6A76A', maxAniso);
    const ecoFabric = createCabinFabricTextures('#154738', '#C6A76A', maxAniso);
    this.texturesToDispose.push(
      carpetTex.map,
      carpetTex.bumpMap,
      bulkheadTex,
      bizLeather.map,
      bizLeather.bumpMap,
      premFabric.map,
      premFabric.bumpMap,
      ecoFabric.map,
      ecoFabric.bumpMap,
    );

    // 1. Cabin Floor & Dual Illuminated Aisle Runners
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: carpetTex.map,
      bumpMap: carpetTex.bumpMap,
      bumpScale: 0.012,
      roughness: 0.88,
      metalness: 0.02,
    });
    const floorGeo = new THREE.BoxGeometry(5.76, 0.14, 54.4);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.set(0, floorY - 0.07, 1.2);
    floorMesh.receiveShadow = true;
    this.add(floorMesh);

    this.aisleStripMat = new THREE.MeshStandardMaterial({
      color: 0xf6f0dc,
      emissive: 0xffe4b0,
      emissiveIntensity: 0.85,
      roughness: 0.3,
    });
    for (const ax of [-1.24, -0.96, 0.96, 1.24]) {
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.022, 0.01, 52.0),
        this.aisleStripMat,
      );
      strip.position.set(ax, floorY + 0.006, 1.0);
      this.cabinLights.add(strip);
    }

    // 2. Curved Sidewalls + Real 3D Multi-Layer Oval Window Frames & Glass
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xebe8df,
      roughness: 0.56,
      metalness: 0.05,
    });
    const dadoMat = new THREE.MeshStandardMaterial({
      color: 0xc8c5bc,
      roughness: 0.62,
      metalness: 0.08,
    });
    const windowGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xdaf0ff,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // Build window wall piers + lower dado + upper window valance along both sides
    // Leaving genuine physical openings at window height (y = 0.36..0.92) so outside wings & clouds are 100% visible!
    const winFrameGeo = createWindowFrameGeometry();
    const winGlassGeo = new THREE.CircleGeometry(0.19, 20);
    winGlassGeo.scale(0.78, 1.08, 1);

    const windowZs: number[] = [];
    for (let z = -24.4; z <= 26.8; z += 0.96) {
      // Skip door & galley zones
      if (
        (z > -19.2 && z < -17.0) ||
        (z > -10.8 && z < -9.3) ||
        (z > 5.4 && z < 8.4)
      ) {
        continue;
      }
      windowZs.push(Number(z.toFixed(2)));
    }

    const totalWindows = windowZs.length * 2;
    const windowFrameInst = new THREE.InstancedMesh(
      winFrameGeo,
      wallMat,
      totalWindows,
    );
    const windowGlassInst = new THREE.InstancedMesh(
      winGlassGeo,
      windowGlassMat,
      totalWindows,
    );
    windowFrameInst.frustumCulled = false;
    windowGlassInst.frustumCulled = false;

    const dummy = new THREE.Object3D();
    let wIdx = 0;

    for (const side of [-1, 1] as const) {
      const targetWall = side < 0 ? this.leftCabinWall : this.rightCabinWall;

      // Lower dado panel beneath windows (floorY .. +0.34m)
      const lowerWall = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.9, 53.6),
        dadoMat,
      );
      lowerWall.position.set(side * 2.94, floorY + 0.44, 1.1);
      lowerWall.rotation.z = side * -0.11;
      lowerWall.receiveShadow = true;
      targetWall.add(lowerWall);

      // Upper wall lintel above windows (+0.96m .. +1.55m)
      const upperLintel = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.62, 53.6),
        wallMat,
      );
      upperLintel.position.set(side * 2.86, 1.24, 1.1);
      upperLintel.rotation.z = side * 0.14;
      targetWall.add(upperLintel);

      // Mullion pillars between windows so the cabin wall feels solid and architectural
      for (let i = 0; i < windowZs.length; i++) {
        const z = windowZs[i];
        // Window frame & glass
        dummy.position.set(side * 2.93, 0.64, z);
        dummy.rotation.set(0, side < 0 ? Math.PI / 2 : -Math.PI / 2, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        windowFrameInst.setMatrixAt(wIdx, dummy.matrix);

        dummy.position.set(side * 2.98, 0.64, z);
        dummy.updateMatrix();
        windowGlassInst.setMatrixAt(wIdx, dummy.matrix);
        wIdx++;

        // Solid wall mullion between adjacent windows
        const pillar = new THREE.Mesh(
          new THREE.BoxGeometry(0.15, 0.66, 0.56),
          wallMat,
        );
        pillar.position.set(side * 2.94, 0.64, z + 0.48);
        targetWall.add(pillar);
      }
    }
    windowFrameInst.instanceMatrix.needsUpdate = true;
    windowGlassInst.instanceMatrix.needsUpdate = true;
    this.windows.add(windowFrameInst, windowGlassInst);

    // Interactive Animated 3D Window Shade (moves to currently inspected window seat!)
    const shadeBladeMat = new THREE.MeshStandardMaterial({
      color: 0xe2dfd6,
      roughness: 0.55,
      metalness: 0.05,
    });
    this.heroWindowShadeBlade = new THREE.Mesh(
      new THREE.BoxGeometry(0.025, 0.44, 0.34),
      shadeBladeMat,
    );
    const shadeHandle = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.03, 0.12),
      new THREE.MeshStandardMaterial({
        color: 0xc6a76a,
        roughness: 0.3,
        metalness: 0.7,
      }),
    );
    shadeHandle.position.y = -0.2;
    this.heroWindowShadeBlade.add(shadeHandle);
    this.heroWindowShadeGroup.add(this.heroWindowShadeBlade);
    this.heroWindowShadeGroup.visible = false;
    this.windows.add(this.heroWindowShadeGroup);

    // 3. Vaulted Boeing 777 Ceiling Arch, Overhead Luggage Bins & Mood Cove Lighting
    const ceilingMat = new THREE.MeshStandardMaterial({
      color: 0xf2efe7,
      roughness: 0.52,
      metalness: 0.04,
      transparent: true,
      opacity: 1,
      side: THREE.DoubleSide,
    });
    const binMat = new THREE.MeshStandardMaterial({
      color: 0xe9e6dd,
      roughness: 0.42,
      metalness: 0.08,
      transparent: true,
      opacity: 1,
    });
    this.ceilingMaterials.push(ceilingMat, binMat);

    // Sculpted vaulted center ceiling arch (sealed tightly to upper sidewalls so sky only enters via 3D oval windows)
    const archGeo = new THREE.CylinderGeometry(
      2.96,
      2.96,
      54.2,
      24,
      1,
      true,
      -Math.PI * 0.46,
      Math.PI * 0.92,
    );
    archGeo.rotateX(Math.PI / 2);
    const archMesh = new THREE.Mesh(archGeo, ceilingMat);
    archMesh.position.set(0, -0.32, 1.1);
    this.cabinCeiling.add(archMesh);

    // Center & Outboard Overhead Luggage Bins (segmented every 2.4m with chrome latch handles)
    const latchMat = new THREE.MeshStandardMaterial({
      color: 0xbec4c0,
      roughness: 0.25,
      metalness: 0.85,
      transparent: true,
      opacity: 1,
    });
    this.ceilingMaterials.push(latchMat);

    const sideBinGeo = new THREE.BoxGeometry(0.76, 0.54, 2.28);
    const centerBinGeo = new THREE.BoxGeometry(1.42, 0.48, 2.28);
    for (let z = -23.5; z <= 25.5; z += 2.42) {
      if (z > 5.0 && z < 8.6) continue;
      // Left & right overhead stowage bins
      for (const side of [-1, 1] as const) {
        const bin = new THREE.Mesh(sideBinGeo, binMat);
        bin.position.set(side * 2.28, 1.72, z);
        bin.rotation.z = side * 0.22;
        this.cabinCeiling.add(bin);

        const latch = new THREE.Mesh(
          new THREE.BoxGeometry(0.04, 0.05, 0.38),
          latchMat,
        );
        latch.position.set(side * 1.9, 1.56, z);
        this.cabinCeiling.add(latch);
      }
      // Center overhead bin bank
      const cBin = new THREE.Mesh(centerBinGeo, binMat);
      cBin.position.set(0, 1.92, z);
      this.cabinCeiling.add(cBin);
    }

    // Recessed Warm Mood Cove LED Strips running along the vaulted ceiling
    this.coveStripMat = new THREE.MeshStandardMaterial({
      color: 0xfff6e5,
      emissive: 0xffdfaa,
      emissiveIntensity: 1.2,
      roughness: 0.2,
      transparent: true,
      opacity: 1,
    });
    this.ceilingMaterials.push(this.coveStripMat);
    for (const cx of [-1.72, -0.78, 0.78, 1.72]) {
      const cove = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.03, 52.0),
        this.coveStripMat,
      );
      cove.position.set(cx, 1.98, 1.1);
      this.cabinCeiling.add(cove);
    }

    // 4. Architectural Cabin Bulkheads, Galleys & Lavatories
    const bulkheadMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: bulkheadTex,
      roughness: 0.48,
      metalness: 0.08,
    });
    const galleyMetalMat = new THREE.MeshStandardMaterial({
      color: 0x8f9794,
      roughness: 0.32,
      metalness: 0.78,
    });
    const exitSignMat = new THREE.MeshStandardMaterial({
      color: 0x16a34a,
      emissive: 0x22c55e,
      emissiveIntensity: 1.4,
    });

    const addBulkheadPair = (z: number, centerWidth = 1.6) => {
      // Left & right side bulkheads (leaving dual aisles open at x=+-1.1m)
      for (const side of [-1, 1] as const) {
        const panel = new THREE.Mesh(
          new THREE.BoxGeometry(1.38, 2.02, 0.12),
          bulkheadMat,
        );
        panel.position.set(side * 2.18, floorY + 1.01, z);
        panel.castShadow = true;
        panel.receiveShadow = true;
        this.cabinPartitions.add(panel);
      }
      // Center bulkhead divider with PIA emblem
      const center = new THREE.Mesh(
        new THREE.BoxGeometry(centerWidth, 2.04, 0.14),
        bulkheadMat,
      );
      center.position.set(0, floorY + 1.02, z);
      center.castShadow = true;
      this.cabinPartitions.add(center);

      // Overhead illuminated green EXIT plaque
      const exitSign = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.1, 0.04),
        exitSignMat,
      );
      exitSign.position.set(0, floorY + 2.14, z);
      this.cabinPartitions.add(exitSign);
    };

    // Forward Cockpit Bulkhead, Business/Exec Divider, Exec/Economy Divider, Mid-Aft Galley, Aft Galley
    addBulkheadPair(-25.4, 2.2);
    addBulkheadPair(-18.2, 1.75);
    addBulkheadPair(-10.1, 1.75);
    addBulkheadPair(5.9, 1.9);
    addBulkheadPair(8.1, 1.9);
    addBulkheadPair(27.8, 2.1);

    // Mid-Aft Lavatory & Galley service blocks (z = +6.1..+7.9)
    const galleyBlock = new THREE.Mesh(
      new THREE.BoxGeometry(1.82, 2.0, 1.95),
      galleyMetalMat,
    );
    galleyBlock.position.set(0, floorY + 1.0, 7.0);
    this.galleys.add(galleyBlock);

    for (const side of [-1, 1] as const) {
      const lav = new THREE.Mesh(
        new THREE.BoxGeometry(1.22, 2.0, 1.7),
        bulkheadMat,
      );
      lav.position.set(side * 2.22, floorY + 1.0, 7.0);
      this.galleys.add(lav);
    }

    // 5. Balanced Interior Cabin Warm Lights (1 fill light on software WebGL, 2 on GPU for locked 60 FPS)
    const lightZs = isSoftwareGl ? [-4.0] : [-18.5, 4.5];
    for (const lz of lightZs) {
      const pl = new THREE.PointLight(0xfff1d6, isSoftwareGl ? 2.6 : 2.3, 38, 1.1);
      pl.position.set(0, 1.88, lz);
      this.cabinPointLights.push(pl);
      this.cabinLights.add(pl);
    }

    // 6. Instanced Multi-Part Sculpted Passenger Seats (ALL 442 SEATS!)
    const shellMat = new THREE.MeshStandardMaterial({
      color: 0xdfdCD2,
      roughness: 0.42,
      metalness: 0.14,
    });
    const bizShellMat = new THREE.MeshStandardMaterial({
      color: 0x222926,
      roughness: 0.36,
      metalness: 0.25,
    });
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x363d3a,
      roughness: 0.34,
      metalness: 0.68,
    });
    const headrestMat = new THREE.MeshStandardMaterial({
      color: 0xf4f0e4,
      roughness: 0.72,
      metalness: 0.02,
    });
    const bizCushionMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: bizLeather.map,
      bumpMap: bizLeather.bumpMap,
      bumpScale: 0.015,
      roughness: 0.44,
      metalness: 0.06,
    });
    const premCushionMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: premFabric.map,
      bumpMap: premFabric.bumpMap,
      bumpScale: 0.018,
      roughness: 0.78,
      metalness: 0.02,
    });
    const ecoCushionMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: ecoFabric.map,
      bumpMap: ecoFabric.bumpMap,
      bumpScale: 0.018,
      roughness: 0.84,
      metalness: 0.02,
    });
    const ifeScreenMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.ifeRenderer.texture,
      emissive: 0xffffff,
      emissiveMap: this.ifeRenderer.texture,
      emissiveIntensity: 0.78,
      roughness: 0.12,
      metalness: 0.1,
    });

    const classSpecs: Record<
      CabinClass,
      {
        width: number;
        depth: number;
        backH: number;
        cushionMat: THREE.MeshStandardMaterial;
        shell: THREE.MeshStandardMaterial;
        ifeW: number;
        ifeH: number;
      }
    > = {
      business: {
        width: 0.62,
        depth: 0.68,
        backH: 0.84,
        cushionMat: bizCushionMat,
        shell: bizShellMat,
        ifeW: 0.38,
        ifeH: 0.24,
      },
      premium_economy: {
        width: 0.5,
        depth: 0.54,
        backH: 0.76,
        cushionMat: premCushionMat,
        shell: shellMat,
        ifeW: 0.31,
        ifeH: 0.2,
      },
      economy: {
        width: 0.42,
        depth: 0.48,
        backH: 0.72,
        cushionMat: ecoCushionMat,
        shell: shellMat,
        ifeW: 0.27,
        ifeH: 0.17,
      },
    };

    const seatsByClass: Record<CabinClass, SeatMetadata[]> = {
      business: [],
      premium_economy: [],
      economy: [],
    };
    for (const seat of config.seats) {
      seatsByClass[seat.cabinClass].push(seat);
    }

    const baseColor = new THREE.Color(0xffffff);
    const reservedTint = new THREE.Color(0x9ca6a1);
    const unavailableTint = new THREE.Color(0x6c7270);

    for (const cabin of ['business', 'premium_economy', 'economy'] as CabinClass[]) {
      const list = seatsByClass[cabin];
      const spec = classSpecs[cabin];
      const count = list.length;

      const cushionGeo = createSculptedCushionGeometry(
        spec.width,
        spec.depth,
        spec.backH,
        cabin === 'business',
      );
      const headrestGeo = createWingedHeadrestGeometry(spec.width);
      const frameGeoL = createSeatFrameGeometry(
        spec.width,
        spec.depth,
        cabin === 'business',
      );
      const frameGeoR = frameGeoL.clone();
      frameGeoR.translate(-spec.width * 1.04, 0, 0);

      const shellGeo = new THREE.BoxGeometry(
        spec.width * 0.96,
        spec.backH * 0.92,
        0.045,
      );
      const ifeGeo = new THREE.PlaneGeometry(spec.ifeW, spec.ifeH);

      const cushion = new THREE.InstancedMesh(cushionGeo, spec.cushionMat, count);
      const headrest = new THREE.InstancedMesh(headrestGeo, headrestMat, count);
      const frameL = new THREE.InstancedMesh(frameGeoL, frameMat, count);
      const frameR = new THREE.InstancedMesh(frameGeoR, frameMat, count);
      const shellBack = new THREE.InstancedMesh(shellGeo, spec.shell, count);
      const ifeScreen = new THREE.InstancedMesh(ifeGeo, ifeScreenMat, count);

      [cushion, headrest, frameL, frameR, shellBack, ifeScreen].forEach((m) => {
        m.frustumCulled = false;
        m.castShadow = cabin !== 'economy';
        m.receiveShadow = true;
      });

      const seatIds: string[] = [];

      list.forEach((seat, idx) => {
        seatIds.push(seat.id);
        this.seatIndexMap.set(seat.id, { cabin, idx });

        // Base seat position
        dummy.position.set(seat.position.x, seat.position.y, seat.position.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();

        cushion.setMatrixAt(idx, dummy.matrix);
        frameL.setMatrixAt(idx, dummy.matrix);
        frameR.setMatrixAt(idx, dummy.matrix);

        // Headrest positioned at top of backrest
        dummy.position.set(
          seat.position.x,
          seat.position.y + 0.45 + spec.backH - 0.22,
          seat.position.z + spec.depth * 0.34,
        );
        dummy.rotation.set(-0.14, 0, 0);
        dummy.updateMatrix();
        headrest.setMatrixAt(idx, dummy.matrix);

        // Seatback shell facing aft (+Z) for the passenger behind
        dummy.position.set(
          seat.position.x,
          seat.position.y + 0.45 + spec.backH * 0.48,
          seat.position.z + spec.depth * 0.48,
        );
        dummy.rotation.set(-0.1, 0, 0);
        dummy.updateMatrix();
        shellBack.setMatrixAt(idx, dummy.matrix);

        // Glowing 3D IFE screen mounted flush on the aft side of seatback (facing +Z passenger!)
        dummy.position.set(
          seat.position.x,
          seat.position.y + 0.45 + spec.backH * 0.64,
          seat.position.z + spec.depth * 0.515,
        );
        dummy.rotation.set(-0.1, 0, 0);
        dummy.updateMatrix();
        ifeScreen.setMatrixAt(idx, dummy.matrix);

        // Keep natural cabin realism — subtle muted tint only for reserved/unavailable seats
        const tint =
          seat.status === 'reserved'
            ? reservedTint
            : seat.status === 'unavailable'
              ? unavailableTint
              : baseColor;
        cushion.setColorAt(idx, tint);
        headrest.setColorAt(
          idx,
          seat.status === 'reserved' ? new THREE.Color(0x88918d) : baseColor,
        );
      });

      [cushion, headrest, frameL, frameR, shellBack, ifeScreen].forEach((m) => {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
        this.passengerSeating.add(m);
      });

      this.seatBatches[cabin] = {
        cushion,
        headrest,
        frameL,
        frameR,
        shellBack,
        ifeScreen,
        seatIds,
      };
    }

    // 7. Fast Raycast Hit Proxy InstancedMesh for all 442 seats
    const proxyGeo = new THREE.BoxGeometry(0.48, 1.15, 0.58);
    const proxyMat = new THREE.MeshBasicMaterial({
      visible: false,
    });
    this.hitProxyMesh = new THREE.InstancedMesh(
      proxyGeo,
      proxyMat,
      config.seats.length,
    );
    this.hitProxyMesh.name = 'SeatHitProxies';
    this.hitProxyMesh.frustumCulled = false;

    config.seats.forEach((seat, i) => {
      const sx = seat.cabinClass === 'business' ? 1.38 : seat.cabinClass === 'premium_economy' ? 1.15 : 0.94;
      dummy.position.set(seat.position.x, seat.position.y + 0.62, seat.position.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(sx, 1, sx);
      dummy.updateMatrix();
      this.hitProxyMesh.setMatrixAt(i, dummy.matrix);
    });
    this.hitProxyMesh.instanceMatrix.needsUpdate = true;
    this.add(this.hitProxyMesh);

    // 8. Hover & Selected Seat Champagne-Gold Outlines
    this.hoverOutlineMesh = this.createSeatOutlineRig(0xf6f5ef, 0.72);
    this.hoverOutlineMesh.visible = false;
    this.add(this.hoverOutlineMesh);
    this.add(this.selectedMarkersGroup);

    // 9. Interactive Hero Seatback Rig (Foldable Tray Table + High-Res IFE + Recline/Footrest Demo)
    this.heroIfeMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 0.2),
      ifeScreenMat,
    );
    this.buildHeroInteractiveRig(shellMat, frameMat, bizCushionMat);
    this.heroRigGroup.visible = false;
    this.add(this.heroRigGroup);

    this.add(
      this.leftCabinWall,
      this.rightCabinWall,
      this.cabinCeiling,
      this.passengerSeating,
      this.galleys,
      this.cabinPartitions,
      this.windows,
      this.cabinLights,
    );
  }

  private createSeatOutlineRig(hexColor: number, opacity: number): THREE.Group {
    const g = new THREE.Group();
    const edgeMat = new THREE.MeshBasicMaterial({
      color: hexColor,
      transparent: true,
      opacity,
      depthTest: true,
    });

    // Sleek architectural frame rails around seat perimeter + soft floating chevron above headrest
    const baseRing = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.285, 28),
      new THREE.MeshBasicMaterial({
        color: hexColor,
        transparent: true,
        opacity: opacity * 0.75,
        side: THREE.DoubleSide,
      }),
    );
    baseRing.rotation.x = -Math.PI / 2;
    baseRing.position.y = 0.025;
    g.add(baseRing);

    // Gold headrest halo crown bar
    const halo = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.032, 0.045), edgeMat);
    halo.position.set(0, 1.24, 0.16);
    g.add(halo);

    // Side champagne-gold vertical accent rails
    for (const sx of [-0.24, 0.24]) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(0.024, 0.72, 0.024),
        edgeMat,
      );
      rail.position.set(sx, 0.88, 0.16);
      g.add(rail);
    }

    // Floating diamond beacon above seat (clearly readable in cutaway overview)
    const beacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.08, 0),
      edgeMat,
    );
    beacon.position.set(0, 1.54, 0.05);
    beacon.name = 'beacon';
    g.add(beacon);

    return g;
  }

  private buildHeroInteractiveRig(
    shellMat: THREE.Material,
    frameMat: THREE.Material,
    cushionMat: THREE.Material,
  ): void {
    // Tray table mounted to the seatback in front of the inspected seat
    const trayGeo = new THREE.BoxGeometry(0.38, 0.018, 0.27);
    const trayMesh = new THREE.Mesh(trayGeo, shellMat);
    trayMesh.position.set(0, 0.14, 0.015);
    // Cup recess detail on tray
    const cupRing = new THREE.Mesh(
      new THREE.RingGeometry(0.03, 0.036, 20),
      frameMat,
    );
    cupRing.rotation.x = -Math.PI / 2;
    cupRing.position.set(0.11, 0.01, -0.04);
    trayMesh.add(cupRing);

    this.heroTrayPivot.add(trayMesh);
    this.heroRigGroup.add(this.heroTrayPivot);

    // Interactive close-up IFE screen with brushed dark bezel
    const bezel = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 0.225, 0.018),
      frameMat,
    );
    this.heroIfeMesh.position.z = 0.011;
    bezel.add(this.heroIfeMesh);
    this.heroRigGroup.add(bezel);
    this.heroRigGroup.userData.ifeBezel = bezel;

    // Animated footrest / legrest bar for Business / Executive Economy seat preview
    const footMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.07, 0.34),
      cushionMat,
    );
    footMesh.position.set(0, -0.16, -0.05);
    this.heroFootrestPivot.add(footMesh);
    this.heroRigGroup.add(this.heroFootrestPivot);

    // Recline indicator cushion bolster
    const bolster = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.18, 0.08),
      new THREE.MeshStandardMaterial({
        color: 0xc6a76a,
        roughness: 0.45,
        metalness: 0.3,
      }),
    );
    bolster.position.set(0, 0.48, 0);
    this.heroBackrestPivot.add(bolster);
    this.heroRigGroup.add(this.heroBackrestPivot);
  }

  /**
   * Controls ceiling & overhead bin fade during cutaway vs. solid restoration in first-person seat view
   */
  setCutawayState(cutawayAmount: number, inFirstPersonCabin: boolean): void {
    const showInterior = inFirstPersonCabin || cutawayAmount > 0.005;
    this.visible = showInterior;
    if (!showInterior) return;

    const ceilingAlpha = inFirstPersonCabin
      ? 1.0
      : THREE.MathUtils.clamp(1.0 - cutawayAmount * 1.35, 0, 1);

    for (const mat of this.ceilingMaterials) {
      mat.opacity = ceilingAlpha;
    }
    this.cabinCeiling.visible = ceilingAlpha > 0.04;
  }

  applyLightingSpec(spec: EnvironmentLightingSpec): void {
    this.coveStripMat.emissive.copy(spec.cabinMoodColor);
    this.coveStripMat.emissiveIntensity = spec.cabinStripEmissive;
    this.aisleStripMat.emissiveIntensity = spec.cabinStripEmissive * 0.75;

    for (const pl of this.cabinPointLights) {
      pl.color.copy(spec.cabinMoodColor);
      pl.intensity = spec.cabinAmbientIntensity * 2.4;
    }
  }

  setHoveredSeat(seat: SeatMetadata | null): void {
    if (!seat) {
      this.hoverOutlineMesh.visible = false;
      return;
    }
    this.hoverOutlineMesh.visible = true;
    this.hoverOutlineMesh.position.set(
      seat.position.x,
      seat.position.y,
      seat.position.z,
    );
    const s = seat.cabinClass === 'business' ? 1.32 : seat.cabinClass === 'premium_economy' ? 1.12 : 1.0;
    this.hoverOutlineMesh.scale.set(s, 1, s);
  }

  setSelectedSeats(seats: SeatMetadata[]): void {
    // Clear previous markers
    while (this.selectedMarkersGroup.children.length > 0) {
      const child = this.selectedMarkersGroup.children[0];
      this.selectedMarkersGroup.remove(child);
    }

    for (const seat of seats) {
      const rig = this.createSeatOutlineRig(0xc6a76a, 0.95);
      rig.position.set(seat.position.x, seat.position.y, seat.position.z);
      const s = seat.cabinClass === 'business' ? 1.34 : seat.cabinClass === 'premium_economy' ? 1.14 : 1.0;
      rig.scale.set(s, 1, s);
      this.selectedMarkersGroup.add(rig);
    }
  }

  setInspectedSeat(seat: SeatMetadata | null, flight: FlightOption): void {
    this.activeInspectedSeat = seat;
    if (!seat) {
      this.heroRigGroup.visible = false;
      this.heroWindowShadeGroup.visible = false;
      return;
    }

    this.ifeRenderer.updateConfig({
      flight,
      seatLabel: seat.seatNumber,
    });

    // Position the interactive tray table & IFE bezel flush on the rear face of the seatback directly ahead
    const pitchMeters =
      seat.cabinClass === 'business'
        ? 1.56
        : seat.cabinClass === 'premium_economy'
          ? 0.98
          : 0.81;
    const backFaceOffset =
      seat.cabinClass === 'business'
        ? 0.56
        : seat.cabinClass === 'premium_economy'
          ? 0.42
          : 0.36;
    const frontZ = seat.position.z - pitchMeters + backFaceOffset;

    const bezel = this.heroRigGroup.userData.ifeBezel as THREE.Mesh;
    bezel.position.set(
      seat.position.x,
      seat.position.y + (seat.cabinClass === 'business' ? 1.04 : 0.94),
      frontZ,
    );
    bezel.scale.setScalar(seat.cabinClass === 'business' ? 1.32 : 1.02);

    this.heroTrayPivot.position.set(
      seat.position.x,
      seat.position.y + 0.68,
      frontZ + 0.03,
    );

    this.heroFootrestPivot.position.set(
      seat.position.x,
      seat.position.y + 0.34,
      seat.position.z - 0.34,
    );
    this.heroFootrestPivot.visible = seat.cabinClass !== 'economy';

    this.heroBackrestPivot.position.set(
      seat.position.x,
      seat.position.y + 0.32,
      seat.position.z + 0.24,
    );
    this.heroBackrestPivot.visible = false;
    this.heroRigGroup.visible = true;

    // Position the animated 3D window shade at the nearest window frame if this is a window seat
    if (seat.windowAccess) {
      const side = seat.side === 'left' ? -1 : 1;
      // Snap to nearest window station along Z
      const snappedZ = Math.round((seat.position.z + 24.4) / 0.96) * 0.96 - 24.4;
      this.heroWindowShadeGroup.position.set(side * 2.88, 0.64, snappedZ);
      this.heroWindowShadeGroup.visible = true;
    } else {
      this.heroWindowShadeGroup.visible = false;
    }
  }

  setSeatRecline(val: number): void {
    this.targetRecline = val;
  }

  setWindowShadeClosed(val: number): void {
    this.targetShade = val;
  }

  setTrayTableOpen(open: boolean): void {
    this.targetTray = open ? 1 : 0;
  }

  setIFEChannel(channel: IFEChannel): void {
    this.ifeRenderer.updateConfig({ channel });
  }

  getSeatAtInstanceId(instanceId: number): SeatMetadata | null {
    return this.config.seats[instanceId] ?? null;
  }

  update(delta: number, elapsed: number): void {
    const damp = 1 - Math.exp(-7 * delta);

    // Animate gold selection beacons gently bobbing & rotating
    for (const child of this.selectedMarkersGroup.children) {
      const beacon = child.getObjectByName('beacon');
      if (beacon) {
        beacon.rotation.y = elapsed * 1.4;
        beacon.position.y = 1.54 + Math.sin(elapsed * 2.8) * 0.045;
      }
    }

    // Smooth 3D animated tray table fold-down
    this.currentTray = THREE.MathUtils.lerp(
      this.currentTray,
      this.targetTray,
      damp,
    );
    this.heroTrayPivot.rotation.x = this.currentTray * (Math.PI / 2);

    // Smooth 3D animated footrest & recline
    this.currentRecline = THREE.MathUtils.lerp(
      this.currentRecline,
      this.targetRecline,
      damp,
    );
    this.heroFootrestPivot.rotation.x = -this.currentRecline * 1.15;

    // Smooth 3D animated window shade sliding down over the oval window pane
    this.currentShade = THREE.MathUtils.lerp(
      this.currentShade,
      this.targetShade,
      damp,
    );
    if (this.heroWindowShadeGroup.visible) {
      // 0 = fully raised (top hidden inside valance), 1 = fully pulled down covering glass
      this.heroWindowShadeBlade.position.y = THREE.MathUtils.lerp(
        0.42,
        0.0,
        this.currentShade,
      );
      this.heroWindowShadeBlade.scale.y = Math.max(0.05, this.currentShade);
      this.heroWindowShadeBlade.visible = this.currentShade > 0.03;
    }

    // Subtle live IFE aircraft map progression
    if (this.activeInspectedSeat && Math.floor(elapsed * 2) % 6 === 0) {
      // Keep periodic updates lightweight (only when active)
    }
  }

  dispose(): void {
    this.ifeRenderer.dispose();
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
