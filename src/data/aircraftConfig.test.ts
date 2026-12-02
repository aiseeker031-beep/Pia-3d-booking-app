import test from 'node:test';
import assert from 'node:assert/strict';
import { createPIAB777300ERConfig } from './aircraftConfig';

test('PIA Boeing 777-300ER configuration has exact 442 seats (18/40/384)', () => {
  const config = createPIAB777300ERConfig();
  assert.equal(config.totalSeats, 442);
  assert.equal(config.seats.length, 442);

  const biz = config.seats.filter((s) => s.cabinClass === 'business');
  const prem = config.seats.filter((s) => s.cabinClass === 'premium_economy');
  const eco = config.seats.filter((s) => s.cabinClass === 'economy');

  assert.equal(biz.length, 18);
  assert.equal(prem.length, 40);
  assert.equal(eco.length, 384);
});

test('all seat IDs are unique and positioned inside the 777 fuselage hull', () => {
  const config = createPIAB777300ERConfig();
  const seen = new Set<string>();

  for (const seat of config.seats) {
    assert.equal(seen.has(seat.id), false, `Duplicate seat ID: ${seat.id}`);
    seen.add(seat.id);

    assert.ok(
      Math.abs(seat.position.x) < config.fuselageRadius - 0.5,
      `Seat ${seat.id} X=${seat.position.x} clips outside fuselage`,
    );
    assert.ok(
      seat.position.z > -30 && seat.position.z < 30,
      `Seat ${seat.id} Z=${seat.position.z} outside cabin bounds`,
    );
    assert.ok(
      seat.cameraAnchor.y > config.cabinFloorY + 1.0 &&
        seat.cameraAnchor.y < config.cabinFloorY + 1.4,
      `Seat ${seat.id} eye height must be 1.0-1.4m above cabin floor`,
    );
  }
});

test('hero window seat 32A is available with over-wing window metadata', () => {
  const config = createPIAB777300ERConfig();
  const seat32A = config.seats.find((s) => s.id === '32A');
  assert.ok(seat32A);
  assert.equal(seat32A.status, 'available');
  assert.equal(seat32A.cabinClass, 'economy');
  assert.equal(seat32A.windowAccess, true);
  assert.equal(seat32A.windowView, 'over_wing');
  assert.equal(seat32A.seatFeePkr, 2500);
});
