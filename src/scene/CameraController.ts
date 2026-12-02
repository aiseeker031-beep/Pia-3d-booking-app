import * as THREE from 'three';
import type {
  AircraftConfiguration,
  CabinClass,
  ExteriorPreset,
  SeatMetadata,
  ViewMode,
} from '../types';

export interface CameraFrameState {
  cutawayAmount: number;
  inFirstPerson: boolean;
  demoProgress: number;
  demoCaption: string;
  demoHighlightSeatId: string | null;
  demoBoardingPassStage: boolean;
}

const DEMO_DURATION_SEC = 19.5;

const _desiredPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();
const _tempVec = new THREE.Vector3();

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Seamless cinematic camera system supporting:
 * - Mode A: Exterior aircraft orbit & preset angles
 * - Mode B: Full aircraft cutaway overview
 * - Mode C: Smooth glide between Business / Executive Economy / Economy cabins
 * - Mode D & E: Smooth descent into individual seat & clamped first-person passenger head look
 * - 19-Second Real-Time Cinematic Demonstration Choreography
 */
export class CameraController {
  private camera: THREE.PerspectiveCamera;
  private domElement: HTMLElement;
  private config: AircraftConfiguration;

  private mode: ViewMode = 'exterior';
  private exteriorPreset: ExteriorPreset = 'hero';
  private activeCabin: CabinClass = 'economy';
  private activeSeat: SeatMetadata | null = null;
  private seatRecline = 0;

  // Spherical orbit parameters for exterior / cutaway / cabin modes
  private orbitTarget = new THREE.Vector3(0, 0.5, -2.0);
  private targetOrbitCenter = new THREE.Vector3(0, 0.5, -2.0);
  private spherical = new THREE.Spherical(56, 1.32, -0.78);
  private targetSpherical = new THREE.Spherical(56, 1.32, -0.78);

  // First-person look angles (relative to forward -Z)
  private fpYaw = 0;
  private fpPitch = -0.04;
  private targetFpYaw = 0;
  private targetFpPitch = -0.04;

  // Current interpolated camera vectors
  private currentPos = new THREE.Vector3(-34, 13, -38);
  private currentTarget = new THREE.Vector3(0, 0.5, -2);
  private currentCutaway = 0;
  private targetCutaway = 0;

  // Pointer & touch gesture state
  private isDragging = false;
  private pointerDownPos = { x: 0, y: 0 };
  private lastPointer = { x: 0, y: 0 };
  private dragMoved = false;
  private pinchDist = 0;
  private autoOrbit = false;
  private reducedMotion = false;

  // 19-second real-time demo timeline
  private demoActive = false;
  private demoTime = 0;
  private onDemoInterrupt?: () => void;
  private onDemoFinish?: () => void;

  // Bound DOM listeners for cleanup
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerUp: () => void;
  private boundWheel: (e: WheelEvent) => void;
  private boundTouchStart: (e: TouchEvent) => void;
  private boundTouchMove: (e: TouchEvent) => void;
  private boundTouchEnd: () => void;

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    config: AircraftConfiguration,
    callbacks?: {
      onDemoInterrupt?: () => void;
      onDemoFinish?: () => void;
    },
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.config = config;
    this.onDemoInterrupt = callbacks?.onDemoInterrupt;
    this.onDemoFinish = callbacks?.onDemoFinish;

    this.applyExteriorPreset('hero', true);

    this.boundPointerDown = (e) => this.handlePointerDown(e);
    this.boundPointerMove = (e) => this.handlePointerMove(e);
    this.boundPointerUp = () => this.handlePointerUp();
    this.boundWheel = (e) => this.handleWheel(e);
    this.boundTouchStart = (e) => this.handleTouchStart(e);
    this.boundTouchMove = (e) => this.handleTouchMove(e);
    this.boundTouchEnd = () => {
      this.pinchDist = 0;
    };

    domElement.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);
    domElement.addEventListener('wheel', this.boundWheel, { passive: false });
    domElement.addEventListener('touchstart', this.boundTouchStart, {
      passive: true,
    });
    domElement.addEventListener('touchmove', this.boundTouchMove, {
      passive: false,
    });
    domElement.addEventListener('touchend', this.boundTouchEnd);
  }

  wasDragGesture(): boolean {
    return this.dragMoved;
  }

  setReducedMotion(val: boolean): void {
    this.reducedMotion = val;
  }

  setSeatRecline(val: number): void {
    this.seatRecline = val;
  }

  applyExteriorPreset(preset: ExteriorPreset, immediate = false): void {
    this.demoActive = false;
    this.mode = 'exterior';
    this.exteriorPreset = preset;
    this.targetCutaway = 0;
    this.autoOrbit = preset === 'orbit';

    this.targetOrbitCenter.set(0, 1.4, 2.0);
    switch (preset) {
      case 'hero':
        // Iconic front-left 3/4 aviation hero view: cockpit, PAKISTAN titles, GE90 fan, swept wing & full PIA tailfin
        this.targetSpherical.set(66, 1.24, -2.18);
        break;
      case 'wing':
        this.targetSpherical.set(36, 1.32, -1.88);
        this.targetOrbitCenter.set(-6, -0.4, -5.0);
        break;
      case 'nose':
        this.targetSpherical.set(36, 1.36, -2.62);
        this.targetOrbitCenter.set(0, 0.4, -18.0);
        break;
      case 'tail':
        this.targetSpherical.set(42, 1.26, -0.82);
        this.targetOrbitCenter.set(0, 4.4, 22.0);
        break;
      case 'orbit':
        this.targetSpherical.set(66, 1.22, this.spherical.theta);
        break;
    }

    if (immediate) {
      this.orbitTarget.copy(this.targetOrbitCenter);
      this.spherical.copy(this.targetSpherical);
      this.currentPos
        .setFromSpherical(this.spherical)
        .add(this.orbitTarget);
      this.currentTarget.copy(this.orbitTarget);
      this.currentCutaway = 0;
      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentTarget);
    }
  }

  enterCutaway(): void {
    this.demoActive = false;
    this.autoOrbit = false;
    this.mode = 'cutaway';
    this.targetCutaway = 1.0;
    this.targetOrbitCenter.set(0, 0.3, 1.0);
    this.targetSpherical.set(56, 0.84, -2.08);
  }

  focusCabin(cabin: CabinClass): void {
    this.demoActive = false;
    this.autoOrbit = false;
    this.mode = 'cabin';
    this.activeCabin = cabin;
    this.targetCutaway = 1.0;

    const spec = this.config.cabins[cabin];
    this.targetOrbitCenter.set(
      spec.cameraOverviewTarget.x,
      spec.cameraOverviewTarget.y,
      spec.cameraOverviewTarget.z,
    );
    const offset = new THREE.Vector3(
      spec.cameraOverviewPos.x - spec.cameraOverviewTarget.x,
      spec.cameraOverviewPos.y - spec.cameraOverviewTarget.y,
      spec.cameraOverviewPos.z - spec.cameraOverviewTarget.z,
    );
    this.targetSpherical.setFromVector3(offset);
  }

  focusSeat(seat: SeatMetadata, enterFirstPerson = true): void {
    this.demoActive = false;
    this.autoOrbit = false;
    this.activeSeat = seat;
    this.activeCabin = seat.cabinClass;

    if (enterFirstPerson) {
      this.mode = 'seat';
      this.targetCutaway = 0.0;
      // Gently angle slightly toward the window if it's a window seat so passenger sees both IFE and sky/wing!
      this.targetFpYaw = seat.windowAccess
        ? seat.side === 'left'
          ? 0.24
          : -0.24
        : 0.0;
      this.targetFpPitch = -0.05;
    } else {
      this.mode = 'cabin';
      this.targetCutaway = 1.0;
      this.targetOrbitCenter.set(
        seat.position.x,
        seat.position.y + 0.65,
        seat.position.z,
      );
      this.targetSpherical.set(5.4, 0.85, seat.side === 'left' ? -0.65 : 0.65);
    }
  }

  startCinematicDemo(): void {
    this.mode = 'demo';
    this.demoActive = true;
    this.demoTime = 0;
    this.autoOrbit = false;
  }

  stopCinematicDemo(): void {
    this.demoActive = false;
    if (this.mode === 'demo') {
      const seat32A = this.config.seats.find((s) => s.id === '32A') ?? this.config.seats[0];
      this.focusSeat(seat32A, true);
    }
  }

  resetCurrentView(): void {
    if (this.mode === 'exterior') {
      this.applyExteriorPreset(this.exteriorPreset);
    } else if (this.mode === 'cutaway') {
      this.enterCutaway();
    } else if (this.mode === 'cabin') {
      this.focusCabin(this.activeCabin);
    } else if (this.mode === 'seat' && this.activeSeat) {
      this.focusSeat(this.activeSeat, true);
    }
  }

  private interruptDemoIfActive(): void {
    if (!this.demoActive) return;
    this.demoActive = false;
    this.onDemoInterrupt?.();
  }

  private handlePointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    this.isDragging = true;
    this.dragMoved = false;
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
    this.lastPointer.x = e.clientX;
    this.lastPointer.y = e.clientY;
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastPointer.x;
    const dy = e.clientY - this.lastPointer.y;
    this.lastPointer.x = e.clientX;
    this.lastPointer.y = e.clientY;

    const totalMove = Math.hypot(
      e.clientX - this.pointerDownPos.x,
      e.clientY - this.pointerDownPos.y,
    );
    if (totalMove > 5) {
      this.dragMoved = true;
      this.interruptDemoIfActive();
      this.autoOrbit = false;
    }

    if (this.mode === 'seat') {
      // Natural clamped passenger head look (comfortable angles, zero wall clipping)
      this.targetFpYaw = THREE.MathUtils.clamp(
        this.targetFpYaw - dx * 0.0042,
        -1.65,
        1.65,
      );
      this.targetFpPitch = THREE.MathUtils.clamp(
        this.targetFpPitch - dy * 0.0036,
        -0.55,
        0.52,
      );
    } else {
      this.targetSpherical.theta -= dx * 0.0065;
      this.targetSpherical.phi = THREE.MathUtils.clamp(
        this.targetSpherical.phi - dy * 0.0055,
        0.22,
        1.52,
      );
    }
  }

  private handlePointerUp(): void {
    this.isDragging = false;
  }

  private handleWheel(e: WheelEvent): void {
    e.preventDefault();
    this.interruptDemoIfActive();
    if (this.mode === 'seat') {
      const nextFov = THREE.MathUtils.clamp(
        this.camera.fov + e.deltaY * 0.025,
        42,
        74,
      );
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
      return;
    }
    const factor = 1 + e.deltaY * 0.0011;
    const minR = this.mode === 'cabin' ? 3.2 : 16;
    const maxR = this.mode === 'cabin' ? 28 : 98;
    this.targetSpherical.radius = THREE.MathUtils.clamp(
      this.targetSpherical.radius * factor,
      minR,
      maxR,
    );
  }

  private handleTouchStart(e: TouchEvent): void {
    if (e.touches.length === 2) {
      this.pinchDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY,
      );
    }
  }

  private handleTouchMove(e: TouchEvent): void {
    if (e.touches.length === 2 && this.pinchDist > 0) {
      e.preventDefault();
      this.interruptDemoIfActive();
      const nextDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY,
      );
      const scale = this.pinchDist / Math.max(10, nextDist);
      this.pinchDist = nextDist;
      if (this.mode !== 'seat') {
        const minR = this.mode === 'cabin' ? 3.5 : 16;
        const maxR = this.mode === 'cabin' ? 28 : 98;
        this.targetSpherical.radius = THREE.MathUtils.clamp(
          this.targetSpherical.radius * scale,
          minR,
          maxR,
        );
      }
    }
  }

  private evaluateDemoFrame(delta: number): CameraFrameState {
    this.demoTime += delta;
    const t = this.demoTime;
    const progress = THREE.MathUtils.clamp(t / DEMO_DURATION_SEC, 0, 1);

    const bizSeat = this.config.seats.find((s) => s.id === '2A')!;
    const ecoSeat = this.config.seats.find((s) => s.id === '32A')!;

    let caption = '';
    let highlightSeatId: string | null = null;
    let cutaway = 0;
    let inFirstPerson = false;
    let boardingPassStage = false;

    if (t < 3.0) {
      // 00-03s: Inside PIA Business cabin, warm close-up
      const k = smoothstep(0, 3.0, t);
      caption = '01 · Inside PIA Business Class · Boeing 777-300ER';
      inFirstPerson = true;
      cutaway = 0;
      _desiredPos.set(
        bizSeat.cameraAnchor.x + 0.32 - k * 0.28,
        bizSeat.cameraAnchor.y + 0.05,
        bizSeat.cameraAnchor.z + 0.22 - k * 0.14,
      );
      _desiredTarget.set(
        bizSeat.position.x - 0.1,
        bizSeat.position.y + 0.92,
        bizSeat.position.z - 1.15,
      );
    } else if (t < 5.2) {
      // 03-05s: Smoothly rise from eye level into elevated Business cabin perspective
      const k = smoothstep(3.0, 5.2, t);
      caption = '02 · Rising to Business Cabin Overview';
      highlightSeatId = '2A';
      inFirstPerson = k < 0.28;
      cutaway = smoothstep(3.3, 4.9, t);
      _desiredPos.set(
        THREE.MathUtils.lerp(bizSeat.cameraAnchor.x + 0.04, 4.4, k),
        THREE.MathUtils.lerp(bizSeat.cameraAnchor.y + 0.05, 5.4, k),
        THREE.MathUtils.lerp(bizSeat.cameraAnchor.z + 0.08, -19.8, k),
      );
      _desiredTarget.set(
        THREE.MathUtils.lerp(bizSeat.position.x, 0, k),
        THREE.MathUtils.lerp(0.6, 0.2, k),
        THREE.MathUtils.lerp(bizSeat.position.z - 0.8, -22.2, k),
      );
    } else if (t < 7.6) {
      // 05-07.6s: Pull back to reveal complete PIA 777-300ER cutaway flying above clouds
      const k = smoothstep(5.2, 7.6, t);
      caption = '03 · PIA Boeing 777-300ER Cutaway Above the Clouds';
      cutaway = 1.0;
      _desiredPos.set(
        THREE.MathUtils.lerp(4.4, -28.0, k),
        THREE.MathUtils.lerp(5.4, 24.0, k),
        THREE.MathUtils.lerp(-19.8, -14.0, k),
      );
      _desiredTarget.set(0, 0.2, THREE.MathUtils.lerp(-22.2, -2.0, k));
    } else if (t < 9.8) {
      // 07.6-09.8s: Travel aft toward Economy cabin, highlight 32A in champagne-gold
      const k = smoothstep(7.6, 9.8, t);
      caption = '04 · Exploring Economy Class · Highlighting Window Seat 32A';
      highlightSeatId = '32A';
      cutaway = 1.0;
      _desiredPos.set(
        THREE.MathUtils.lerp(-28.0, -5.6, k),
        THREE.MathUtils.lerp(24.0, 5.2, k),
        THREE.MathUtils.lerp(-14.0, ecoSeat.position.z + 2.8, k),
      );
      _desiredTarget.set(
        THREE.MathUtils.lerp(0, ecoSeat.position.x, k),
        THREE.MathUtils.lerp(0.2, 0.45, k),
        THREE.MathUtils.lerp(-2.0, ecoSeat.position.z, k),
      );
    } else if (t < 12.6) {
      // 09.8-12.6s: Continuous descent into seat 32A, restore walls & ceiling, show wing & clouds out window
      const k = smoothstep(9.8, 12.6, t);
      caption = '05 · Settling Into Seat 32A · Over-Wing Window Perspective';
      highlightSeatId = '32A';
      cutaway = 1.0 - smoothstep(10.6, 12.0, t);
      inFirstPerson = k > 0.58;
      _desiredPos.set(
        THREE.MathUtils.lerp(-5.6, ecoSeat.cameraAnchor.x, k),
        THREE.MathUtils.lerp(5.2, ecoSeat.cameraAnchor.y, k),
        THREE.MathUtils.lerp(ecoSeat.position.z + 2.8, ecoSeat.cameraAnchor.z, k),
      );
      _desiredTarget.set(
        THREE.MathUtils.lerp(ecoSeat.position.x, ecoSeat.cameraAnchor.x - 1.5, k),
        THREE.MathUtils.lerp(0.45, ecoSeat.cameraAnchor.y - 0.08, k),
        THREE.MathUtils.lerp(ecoSeat.position.z, ecoSeat.cameraAnchor.z - 0.9, k),
      );
    } else if (t < 15.6) {
      // 12.6-15.6s: Gentle pan across adjacent Economy seats, armrests & glowing seatback IFE
      const k = smoothstep(12.6, 15.6, t);
      caption = '06 · Seatback Entertainment & Cabin Material Craft';
      highlightSeatId = '32A';
      cutaway = 0;
      inFirstPerson = true;
      _desiredPos.set(
        ecoSeat.cameraAnchor.x,
        ecoSeat.cameraAnchor.y,
        ecoSeat.cameraAnchor.z,
      );
      const yaw = THREE.MathUtils.lerp(0.85, -0.35, k);
      _desiredTarget.set(
        ecoSeat.cameraAnchor.x - Math.sin(yaw) * 1.4,
        ecoSeat.cameraAnchor.y - 0.1,
        ecoSeat.cameraAnchor.z - Math.cos(yaw) * 1.4,
      );
    } else if (t < 17.5) {
      // 15.6-17.5s: Return to forward passenger perspective
      const k = smoothstep(15.6, 17.5, t);
      caption = '07 · Ready to Reserve Seat 32A';
      highlightSeatId = '32A';
      cutaway = 0;
      inFirstPerson = true;
      _desiredPos.set(
        ecoSeat.cameraAnchor.x,
        ecoSeat.cameraAnchor.y,
        ecoSeat.cameraAnchor.z,
      );
      const yaw = THREE.MathUtils.lerp(-0.35, 0.04, k);
      _desiredTarget.set(
        ecoSeat.cameraAnchor.x - Math.sin(yaw) * 1.4,
        ecoSeat.cameraAnchor.y - 0.07,
        ecoSeat.cameraAnchor.z - Math.cos(yaw) * 1.4,
      );
    } else {
      // 17.5-19.5s: Boarding pass confirmation reveal
      caption = '08 · PIA Demonstration Boarding Pass Ready';
      highlightSeatId = '32A';
      cutaway = 0;
      inFirstPerson = true;
      boardingPassStage = true;
      _desiredPos.set(
        ecoSeat.cameraAnchor.x,
        ecoSeat.cameraAnchor.y,
        ecoSeat.cameraAnchor.z,
      );
      _desiredTarget.set(
        ecoSeat.cameraAnchor.x - 0.06,
        ecoSeat.cameraAnchor.y - 0.06,
        ecoSeat.cameraAnchor.z - 1.4,
      );
    }

    const damp = 1 - Math.exp(-5.5 * delta);
    this.currentPos.lerp(_desiredPos, damp);
    this.currentTarget.lerp(_desiredTarget, damp);
    this.currentCutaway = THREE.MathUtils.lerp(
      this.currentCutaway,
      cutaway,
      damp,
    );

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentTarget);

    if (t >= DEMO_DURATION_SEC) {
      this.demoActive = false;
      this.activeSeat = ecoSeat;
      this.mode = 'seat';
      this.onDemoFinish?.();
    }

    return {
      cutawayAmount: this.currentCutaway,
      inFirstPerson,
      demoProgress: progress,
      demoCaption: caption,
      demoHighlightSeatId: highlightSeatId,
      demoBoardingPassStage: boardingPassStage,
    };
  }

  update(delta: number, isInXR: boolean): CameraFrameState {
    if (isInXR) {
      // Do not fight WebXR headset pose
      return {
        cutawayAmount: this.targetCutaway,
        inFirstPerson: this.mode === 'seat',
        demoProgress: 0,
        demoCaption: '',
        demoHighlightSeatId: null,
        demoBoardingPassStage: false,
      };
    }

    if (this.demoActive) {
      return this.evaluateDemoFrame(delta);
    }

    const dampSpeed = this.reducedMotion
      ? 18
      : this.mode === 'seat'
        ? 6.8
        : 4.6;
    const alpha = 1 - Math.exp(-dampSpeed * delta);

    if (this.mode === 'exterior' && this.autoOrbit && !this.isDragging) {
      this.targetSpherical.theta += delta * 0.18;
    }

    if (this.mode === 'seat' && this.activeSeat) {
      // Smoothly ease passenger eye position + recline offset (with collision bounds inside cabin hull)
      const reclineBackZ = this.seatRecline * (this.activeSeat.cabinClass === 'business' ? 0.22 : 0.08);
      const reclineDropY = this.seatRecline * (this.activeSeat.cabinClass === 'business' ? 0.16 : 0.05);

      const safeX = THREE.MathUtils.clamp(this.activeSeat.cameraAnchor.x, -2.52, 2.52);
      const safeY = THREE.MathUtils.clamp(
        this.activeSeat.cameraAnchor.y - reclineDropY,
        this.config.cabinFloorY + 0.9,
        1.35,
      );
      const safeZ = this.activeSeat.cameraAnchor.z + reclineBackZ;

      _desiredPos.set(safeX, safeY, safeZ);

      this.fpYaw = THREE.MathUtils.lerp(this.fpYaw, this.targetFpYaw, alpha * 1.6);
      this.fpPitch = THREE.MathUtils.lerp(
        this.fpPitch,
        this.targetFpPitch + this.seatRecline * 0.14,
        alpha * 1.6,
      );

      // Compute forward-facing look target from yaw/pitch
      const cosP = Math.cos(this.fpPitch);
      _tempVec.set(
        -Math.sin(this.fpYaw) * cosP,
        Math.sin(this.fpPitch),
        -Math.cos(this.fpYaw) * cosP,
      );
      _desiredTarget.copy(_desiredPos).addScaledVector(_tempVec, 2.2);

      // Smoothly set cabin FOV to natural 60 deg
      if (Math.abs(this.camera.fov - 60) > 0.2) {
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 60, alpha);
        this.camera.updateProjectionMatrix();
      }
    } else {
      // Orbit / Cutaway / Cabin overview modes
      this.orbitTarget.lerp(this.targetOrbitCenter, alpha);
      this.spherical.radius = THREE.MathUtils.lerp(
        this.spherical.radius,
        this.targetSpherical.radius,
        alpha,
      );
      this.spherical.phi = THREE.MathUtils.lerp(
        this.spherical.phi,
        this.targetSpherical.phi,
        alpha,
      );
      this.spherical.theta = THREE.MathUtils.lerp(
        this.spherical.theta,
        this.targetSpherical.theta,
        alpha,
      );

      _desiredPos.setFromSpherical(this.spherical).add(this.orbitTarget);
      _desiredTarget.copy(this.orbitTarget);

      if (Math.abs(this.camera.fov - 46) > 0.2) {
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 46, alpha);
        this.camera.updateProjectionMatrix();
      }
    }

    this.currentPos.lerp(_desiredPos, alpha);
    this.currentTarget.lerp(_desiredTarget, alpha);
    this.currentCutaway = THREE.MathUtils.lerp(
      this.currentCutaway,
      this.targetCutaway,
      alpha,
    );

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentTarget);

    // Consider camera inside first-person cabin once it descends close to the fuselage ceiling
    const inFirstPerson =
      this.mode === 'seat' && this.currentPos.y < 2.2 && Math.abs(this.currentPos.x) < 3.0;

    return {
      cutawayAmount: this.currentCutaway,
      inFirstPerson,
      demoProgress: 0,
      demoCaption: '',
      demoHighlightSeatId: null,
      demoBoardingPassStage: false,
    };
  }

  dispose(): void {
    this.domElement.removeEventListener('pointerdown', this.boundPointerDown);
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
    this.domElement.removeEventListener('wheel', this.boundWheel);
    this.domElement.removeEventListener('touchstart', this.boundTouchStart);
    this.domElement.removeEventListener('touchmove', this.boundTouchMove);
    this.domElement.removeEventListener('touchend', this.boundTouchEnd);
  }
}
