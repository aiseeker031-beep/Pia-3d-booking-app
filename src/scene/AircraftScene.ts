import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as xb from 'xrblocks';
import type {
  CabinClass,
  EnvironmentPreset,
  ExteriorPreset,
  FlightOption,
  GraphicsQuality,
  IFEChannel,
  SeatMetadata,
  ViewMode,
} from '../types';
import { PIA_AIRCRAFT_CONFIG, SEAT_BY_ID } from '../data/aircraftConfig';
import { appStore } from '../booking/state';
import { CloudEnvironment } from './CloudEnvironment';
import { AircraftExterior } from './AircraftExterior';
import { CabinInterior } from './CabinInterior';
import { CameraController } from './CameraController';
import { AmbientAudio } from './AmbientAudio';

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Primary XR Blocks Script orchestrating the PIA Boeing 777-300ER exterior,
 * cutaway, 442-seat furnished cabin, clouds, lighting, camera, audio, and XR Spatial UI.
 */
export class AircraftScene extends xb.Script {
  private aircraftRoot = new THREE.Group();
  private cloudEnv!: CloudEnvironment;
  private exterior!: AircraftExterior;
  private interior!: CabinInterior;
  private cameraController!: CameraController;
  private ambientAudio = new AmbientAudio();
  private pmremEnvTex: THREE.Texture | null = null;

  // XR Spatial UI card shown when entering WebXR / XR Simulator
  private xrCard?: xb.UICard;
  private xrSeatLabel?: xb.UIText;
  private xrStatusText?: xb.UIText;
  private inXRSession = false;

  // Raycasting
  private raycaster = new THREE.Raycaster();
  private pointerNDC = new THREE.Vector2();
  private lastRaycastMs = 0;
  private isSoftwareGl = false;
  private elapsed = 0;
  private unsubScene?: () => void;
  private boundPointerMove?: (e: PointerEvent) => void;
  private boundPointerUp?: (e: PointerEvent) => void;
  private boundVisibility?: () => void;
  private demoTriggeredBoarding = false;

  init(): void {
    this.isSoftwareGl = detectSoftwareWebGL();
    appStore.setLoading(18, 'Initializing photorealistic rendering pipeline');

    const renderer = xb.core.renderer as THREE.WebGLRenderer;
    const scene = xb.core.scene;
    const camera = xb.core.camera as THREE.PerspectiveCamera;

    // Configure modern PBR color management & tone mapping
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(
      this.isSoftwareGl ? 0.75 : Math.min(window.devicePixelRatio || 1, 2),
    );
    renderer.shadowMap.enabled = !this.isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // WebGL context safety handlers
    renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      appStore.setLoading(0, 'Graphics context paused — restoring…', false);
    });
    renderer.domElement.addEventListener('webglcontextrestored', () => {
      appStore.setLoading(100, 'Ready', true);
    });

    // Camera clip planes tuned for both close cabin eye-level (0.06m) & vast cloud sky (2200m)
    camera.near = 0.08;
    camera.far = 2400;
    camera.fov = 46;
    camera.updateProjectionMatrix();

    // Generate zero-dependency studio PBR environment reflection map on every device
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.pmremEnvTex = pmremGenerator.fromScene(
      new RoomEnvironment(),
      0.04,
    ).texture;
    scene.environment = this.pmremEnvTex;
    pmremGenerator.dispose();

    const maxAniso = Math.min(
      8,
      renderer.capabilities.getMaxAnisotropy?.() || 1,
    );

    appStore.setLoading(42, 'Sculpting PIA Boeing 777-300ER exterior & livery');
    this.cloudEnv = new CloudEnvironment(this.isSoftwareGl);
    this.add(this.cloudEnv);

    this.aircraftRoot.name = 'PIA_B777_300ER_Root';
    this.exterior = new AircraftExterior(maxAniso);
    this.aircraftRoot.add(this.exterior);

    appStore.setLoading(68, 'Furnishing 442-seat cabin interior & materials');
    this.interior = new CabinInterior(
      PIA_AIRCRAFT_CONFIG,
      maxAniso,
      this.isSoftwareGl,
    );
    this.aircraftRoot.add(this.interior);
    this.add(this.aircraftRoot);

    appStore.setLoading(86, 'Calibrating atmospheric lighting & camera rig');
    const lightingSpec = this.cloudEnv.applyPreset(
      appStore.getState().environment,
      scene,
      renderer,
    );
    this.interior.applyLightingSpec(lightingSpec);

    this.cameraController = new CameraController(
      camera,
      renderer.domElement,
      PIA_AIRCRAFT_CONFIG,
      {
        onDemoInterrupt: () => {
          appStore.stopCinematicDemo();
        },
        onDemoFinish: () => {
          const st = appStore.getState();
          if (st.selectedSeatIds.length === 0) {
            appStore.toggleSelectSeat('32A');
          }
          appStore.inspectSeat('32A', true, false);
        },
      },
    );
    this.cameraController.setReducedMotion(appStore.getState().reducedMotion);

    this.buildXRSpatialPanel();
    this.bindStoreAndInput(renderer.domElement);

    if (!this.isSoftwareGl) {
      try {
        renderer.compile(scene, camera);
      } catch {
        // Ignore shader precompile quirks on older drivers
      }
    }

    // Apply initial graphics quality preset
    this.applyGraphicsQuality(appStore.getState().quality);

    // Smoothly complete loading
    appStore.setLoading(100, 'Preparing your seat experience', true);
  }

  /**
   * Native XR Blocks spatial UI card displayed during WebXR / XR Simulator sessions
   */
  private buildXRSpatialPanel(): void {
    this.xrSeatLabel = new xb.UIText({
      text: 'PIA 777-300ER · 442 Seats',
      style: { fontSize: 22, fontWeight: 'bold', textAlign: 'center' },
    });
    this.xrStatusText = new xb.UIText({
      text: 'Point & pinch any seat to inspect or reserve.',
      style: { fontSize: 15, opacity: 0.8, textAlign: 'center' },
    });

    this.xrCard = new xb.UICard({
      size: { width: 0.56, height: 'auto' },
      manipulation: true,
      edge: true,
      style: { flexDirection: 'column', gap: 10, padding: 16 },
      children: [
        this.xrSeatLabel,
        this.xrStatusText,
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 8 },
          children: [
            new xb.UIButton({
              label: 'Cutaway',
              icon: 'layers',
              style: { flexGrow: 1 },
              onClick: () => appStore.setViewMode('cutaway'),
            }),
            new xb.UIButton({
              label: 'Seat 32A',
              icon: 'airline_seat_recline_normal',
              style: { flexGrow: 1 },
              onClick: () => appStore.inspectSeat('32A', true),
            }),
          ],
        }),
        new xb.UIExitButton(),
      ],
    });
    this.xrCard.position.set(0, 1.35, -1.2);
    this.xrCard.visible = false;
    this.add(this.xrCard);
  }

  onXRSessionStarted(): void {
    this.inXRSession = true;
    appStore.setXRActive(true);
    if (this.xrCard) this.xrCard.visible = true;
    // Scale down aircraft to tabletop architectural miniature in AR/XR room for comfortable spatial inspection!
    this.aircraftRoot.scale.setScalar(0.055);
    this.aircraftRoot.position.set(0, 1.05, -1.65);
    this.exterior.setCutawayState(1.0, false);
    this.interior.setCutawayState(1.0, false);
  }

  onSimulatorStarted(): void {
    this.onXRSessionStarted();
  }

  onXRSessionEnded(): void {
    this.inXRSession = false;
    appStore.setXRActive(false);
    if (this.xrCard) this.xrCard.visible = false;
    this.aircraftRoot.scale.setScalar(1);
    this.aircraftRoot.position.set(0, 0, 0);
  }

  /** Native XR controller / hand pinch seat selection */
  onSelectEnd(event: xb.SelectEvent): void {
    if (!this.inXRSession) return;
    const controller = event.source?.controller;
    if (!controller) return;
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3(0, 0, -1);
    controller.getWorldPosition(origin);
    dir.applyQuaternion(controller.quaternion).normalize();
    this.raycaster.set(origin, dir);
    const hits = this.raycaster.intersectObject(this.interior.hitProxyMesh, false);
    if (hits.length > 0 && hits[0].instanceId !== undefined) {
      const seat = this.interior.getSeatAtInstanceId(hits[0].instanceId);
      if (seat) {
        appStore.toggleSelectSeat(seat.id);
        if (this.xrSeatLabel) {
          this.xrSeatLabel.text = `Selected Seat ${seat.seatNumber} (${seat.cabinDisplayName})`;
        }
      }
    }
  }

  private bindStoreAndInput(domElement: HTMLElement): void {
    this.unsubScene = appStore.onSceneAction((action, payload) => {
      const renderer = xb.core.renderer as THREE.WebGLRenderer;
      const scene = xb.core.scene;
      switch (action) {
        case 'viewMode': {
          const { mode, cabin } = payload as { mode: ViewMode; cabin: CabinClass };
          if (mode === 'exterior') {
            this.cameraController.applyExteriorPreset(
              appStore.getState().exteriorPreset,
            );
          } else if (mode === 'cutaway') {
            this.cameraController.enterCutaway();
          } else if (mode === 'cabin') {
            this.cameraController.focusCabin(cabin);
          } else if (mode === 'seat') {
            const seatId =
              appStore.getState().inspectedSeatId ??
              appStore.getState().selectedSeatIds[0] ??
              (cabin === 'business'
                ? '2A'
                : cabin === 'premium_economy'
                  ? '11A'
                  : '32A');
            const seat = SEAT_BY_ID.get(seatId);
            if (seat) {
              this.interior.setInspectedSeat(seat, appStore.getState().selectedFlight);
              this.cameraController.focusSeat(seat, true);
            }
          }
          break;
        }
        case 'exteriorPreset':
          this.cameraController.applyExteriorPreset(payload as ExteriorPreset);
          break;
        case 'environment': {
          const spec = this.cloudEnv.applyPreset(
            payload as EnvironmentPreset,
            scene,
            renderer,
          );
          this.interior.applyLightingSpec(spec);
          break;
        }
        case 'quality':
          this.applyGraphicsQuality(payload as GraphicsQuality);
          break;
        case 'audio':
          this.ambientAudio.setEnabled(Boolean(payload));
          break;
        case 'inspectSeat': {
          const { seat, enterFirstPerson } = payload as {
            seat: SeatMetadata;
            enterFirstPerson: boolean;
          };
          this.interior.setInspectedSeat(seat, appStore.getState().selectedFlight);
          this.cameraController.focusSeat(seat, enterFirstPerson);
          break;
        }
        case 'selectionChanged': {
          const ids = payload as string[];
          const seats = ids
            .map((id) => SEAT_BY_ID.get(id))
            .filter((s): s is SeatMetadata => Boolean(s));
          this.interior.setSelectedSeats(seats);
          break;
        }
        case 'seatRecline':
          this.interior.setSeatRecline(payload as number);
          this.cameraController.setSeatRecline(payload as number);
          break;
        case 'windowShade':
          this.interior.setWindowShadeClosed(payload as number);
          break;
        case 'trayTable':
          this.interior.setTrayTableOpen(Boolean(payload));
          break;
        case 'ifeChannel':
          this.interior.setIFEChannel(payload as IFEChannel);
          break;
        case 'flightSelected': {
          const fl = payload as FlightOption;
          const seat = SEAT_BY_ID.get(
            appStore.getState().inspectedSeatId ?? '32A',
          );
          if (seat) this.interior.setInspectedSeat(seat, fl);
          break;
        }
        case 'startDemo': {
          this.demoTriggeredBoarding = false;
          const seat32A = SEAT_BY_ID.get('32A')!;
          this.interior.setInspectedSeat(seat32A, appStore.getState().selectedFlight);
          this.cameraController.startCinematicDemo();
          break;
        }
        case 'stopDemo':
          this.cameraController.stopCinematicDemo();
          break;
        case 'resetCamera':
          this.cameraController.resetCurrentView();
          break;
        case 'boardingPassConfirmed': {
          const { seatId } = payload as { seatId: string };
          const seat = SEAT_BY_ID.get(seatId);
          if (seat) {
            this.interior.setInspectedSeat(seat, appStore.getState().selectedFlight);
            this.cameraController.focusSeat(seat, true);
          }
          break;
        }
      }
    });

    // Desktop & touch raycasting for hovering & clicking any of the 442 seats
    this.boundPointerMove = (e: PointerEvent) => {
      const state = appStore.getState();
      if (
        state.activeModal !== 'none' ||
        !state.heroDismissed ||
        state.viewMode === 'exterior' ||
        state.viewMode === 'demo'
      ) {
        return;
      }
      const now = performance.now();
      if (now - this.lastRaycastMs < 45) return; // Throttled hover raycast
      this.lastRaycastMs = now;

      const seat = this.pickSeatAtClientPos(e.clientX, e.clientY, domElement);
      this.interior.setHoveredSeat(seat);
      appStore.setHoveredSeat(seat?.id ?? null);
      domElement.style.cursor = seat ? 'pointer' : 'grab';
    };

    this.boundPointerUp = (e: PointerEvent) => {
      const state = appStore.getState();
      if (
        e.button !== 0 ||
        this.cameraController.wasDragGesture() ||
        state.activeModal !== 'none' ||
        !state.heroDismissed ||
        state.viewMode === 'exterior'
      ) {
        return;
      }
      const seat = this.pickSeatAtClientPos(e.clientX, e.clientY, domElement);
      if (seat) {
        appStore.inspectSeat(seat.id, true);
      }
    };

    this.boundVisibility = () => {
      if (document.hidden) {
        xb.core.pause();
      } else {
        xb.core.resume();
      }
    };

    domElement.addEventListener('pointermove', this.boundPointerMove);
    domElement.addEventListener('pointerup', this.boundPointerUp);
    document.addEventListener('visibilitychange', this.boundVisibility);
  }

  private pickSeatAtClientPos(
    clientX: number,
    clientY: number,
    domElement: HTMLElement,
  ): SeatMetadata | null {
    const rect = domElement.getBoundingClientRect();
    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, xb.core.camera);
    const hits = this.raycaster.intersectObject(this.interior.hitProxyMesh, false);
    if (hits.length > 0 && hits[0].instanceId !== undefined) {
      return this.interior.getSeatAtInstanceId(hits[0].instanceId);
    }
    return null;
  }

  private applyGraphicsQuality(quality: GraphicsQuality): void {
    const renderer = xb.core.renderer as THREE.WebGLRenderer;
    this.cloudEnv.setQuality(quality);

    if (this.isSoftwareGl) {
      renderer.setPixelRatio(0.75);
      renderer.shadowMap.enabled = false;
      return;
    }

    if (quality === 'ultra') {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = true;
    } else if (quality === 'high') {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.shadowMap.enabled = true;
    } else {
      renderer.setPixelRatio(1);
      renderer.shadowMap.enabled = false;
    }
  }

  update(): void {
    const rawDelta = xb.getDeltaTime();
    const delta = Math.min(rawDelta > 0 ? rawDelta : 0.016, 0.06);
    this.elapsed += delta;

    // Gentle, realistic high-altitude cruise motion (disabled in XR tabletop or reduced-motion)
    const state = appStore.getState();
    if (!this.inXRSession && !state.reducedMotion && state.viewMode === 'exterior') {
      this.aircraftRoot.position.y = Math.sin(this.elapsed * 0.75) * 0.22;
      this.aircraftRoot.rotation.z = Math.sin(this.elapsed * 0.45) * 0.014;
      this.aircraftRoot.rotation.x = Math.cos(this.elapsed * 0.6) * 0.006;
    } else if (!this.inXRSession) {
      // Stabilize aircraft level during cabin cutaway & first-person seat inspection
      const settle = 1 - Math.exp(-5 * delta);
      this.aircraftRoot.position.y = THREE.MathUtils.lerp(
        this.aircraftRoot.position.y,
        0,
        settle,
      );
      this.aircraftRoot.rotation.z = THREE.MathUtils.lerp(
        this.aircraftRoot.rotation.z,
        0,
        settle,
      );
      this.aircraftRoot.rotation.x = THREE.MathUtils.lerp(
        this.aircraftRoot.rotation.x,
        0,
        settle,
      );
    }

    const camState = this.cameraController.update(delta, this.inXRSession);

    if (!this.inXRSession) {
      this.exterior.setCutawayState(
        camState.cutawayAmount,
        camState.inFirstPerson,
      );
      this.interior.setCutawayState(
        camState.cutawayAmount,
        camState.inFirstPerson,
      );
    }

    if (state.viewMode === 'demo') {
      appStore.updateDemoState(camState.demoProgress, camState.demoCaption);
      if (camState.demoHighlightSeatId) {
        const s = SEAT_BY_ID.get(camState.demoHighlightSeatId);
        if (s) this.interior.setSelectedSeats([s]);
      }
      if (camState.demoBoardingPassStage && !this.demoTriggeredBoarding) {
        this.demoTriggeredBoarding = true;
        // Show the sample preview boarding pass card in the final 2 seconds of demo
        if (state.selectedSeatIds.length === 0) {
          appStore.toggleSelectSeat('32A');
        }
      }
    }

    this.cloudEnv.update(this.elapsed);
    this.exterior.update(delta, this.elapsed);
    this.interior.update(delta, this.elapsed);
  }

  dispose(): void {
    this.unsubScene?.();
    const dom = (xb.core.renderer as THREE.WebGLRenderer)?.domElement;
    if (dom && this.boundPointerMove) {
      dom.removeEventListener('pointermove', this.boundPointerMove);
    }
    if (dom && this.boundPointerUp) {
      dom.removeEventListener('pointerup', this.boundPointerUp);
    }
    if (this.boundVisibility) {
      document.removeEventListener('visibilitychange', this.boundVisibility);
    }
    this.cameraController?.dispose();
    this.cloudEnv?.dispose();
    this.exterior?.dispose();
    this.interior?.dispose();
    this.ambientAudio.dispose();
    this.pmremEnvTex?.dispose();
  }
}
