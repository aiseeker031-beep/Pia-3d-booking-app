import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADDON_FEES_PKR,
  calculateFareBreakdown,
  formatCurrency,
  validatePassengers,
} from './pricing';
import { DEMO_FLIGHTS } from '../data/flightData';
import { SEAT_BY_ID } from '../data/aircraftConfig';

test('calculates multi-passenger fare, seat fees, addons, and taxes accurately', () => {
  const flight = DEMO_FLIGHTS[0]; // ISB -> LHR, Economy 168,000 PKR
  const seat32A = SEAT_BY_ID.get('32A')!;
  const seat32B = SEAT_BY_ID.get('32B')!;

  const fare = calculateFareBreakdown({
    flight,
    cabinClass: 'economy',
    tripType: 'one-way',
    adults: 1,
    children: 1,
    selectedSeats: [seat32A, seat32B],
    addons: {
      extraBaggage: true,
      priorityBoarding: false,
      loungeAccessConcept: false,
    },
  });

  const expectedBase = 168000 + Math.round(168000 * 0.75);
  const expectedSeats = seat32A.seatFeePkr + seat32B.seatFeePkr;
  const expectedAddons = ADDON_FEES_PKR.extraBaggage * 2;
  const expectedTaxes = Math.round((expectedBase + expectedSeats) * 0.145);

  assert.equal(fare.passengerCount, 2);
  assert.equal(fare.baseFarePkr, expectedBase);
  assert.equal(fare.seatFeesPkr, expectedSeats);
  assert.equal(fare.addonsPkr, expectedAddons);
  assert.equal(fare.taxesPkr, expectedTaxes);
  assert.equal(
    fare.totalPkr,
    expectedBase + expectedSeats + expectedAddons + expectedTaxes,
  );
});

test('formats PKR and converted currencies cleanly', () => {
  assert.equal(formatCurrency(2500, 'PKR'), 'PKR 2,500');
  assert.ok(formatCurrency(278500, 'USD').startsWith('$'));
  assert.ok(formatCurrency(354000, 'GBP').startsWith('£'));
});

test('validates passenger names, email, seat count, and prevents duplicates', () => {
  const emptyRes = validatePassengers(
    [{ id: '1', fullName: '', type: 'adult', email: '', seatId: null }],
    [],
  );
  assert.equal(emptyRes.valid, false);
  assert.ok(emptyRes.errors.length >= 2);

  const dupRes = validatePassengers(
    [
      { id: '1', fullName: 'Ayesha Khan', type: 'adult', email: 'ayesha@example.com', seatId: '32A' },
      { id: '2', fullName: 'Bilal Khan', type: 'adult', email: '', seatId: '32A' },
    ],
    ['32A', '32A'],
  );
  assert.equal(dupRes.valid, false);
  assert.ok(dupRes.errors.some((e) => e.includes('Duplicate')));

  const validRes = validatePassengers(
    [
      { id: '1', fullName: 'Ayesha Khan', type: 'adult', email: 'ayesha@example.com', seatId: '32A' },
    ],
    ['32A'],
  );
  assert.equal(validRes.valid, true);
  assert.equal(validRes.errors.length, 0);
});
