import * as xb from 'xrblocks';
import { AircraftScene } from './scene/AircraftScene';
import { OverlayController } from './ui/OverlayController';

document.addEventListener('DOMContentLoaded', async () => {
  const hudRoot = document.getElementById('hud-root');
  if (hudRoot) {
    new OverlayController(hudRoot);
  }

  const options = new xb.Options();
  options.setAppTitle('PIA 3D — Experience Before You Fly');
  options.setAppDescription(
    'Interactive 3D & WebXR Pakistan International Airlines Boeing 777-300ER cabin exploration and demonstration seat booking.',
  );
  // Render the live 3D Boeing 777 viewport immediately at full 1:1 scale without auto-starting
  // the desktop WASD simulator overlay; XR / Simulator launches on demand from the dock "XR" control.
  options.xrButton.enabled = false;
  options.xrButton.alwaysAutostartSimulator = false;
  options.reticles.enabled = false;
  options.controllers.visualizeRays = false;
  options.enableSimulator = false;

  xb.add(new AircraftScene());
  await xb.init(options);
});
