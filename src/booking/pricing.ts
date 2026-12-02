import type {
  AddonServices,
  CabinClass,
  CurrencyCode,
  FareBreakdown,
  FlightOption,
  PassengerDetail,
  SeatMetadata,
} from '../types';
import { SAMPLE_EXCHANGE_RATES } from '../data/flightData';

export const ADDON_FEES_PKR = {
  extraBaggage: 14500,
  priorityBoarding: 5500,
  loungeAccessConcept: 12000,
} as const;

export function calculateFareBreakdown(params: {
  flight: FlightOption;
  cabinClass: CabinClass;
  tripType: 'one-way' | 'round-trip';
  adults: number;
  children: number;
  selectedSeats: SeatMetadata[];
  addons: AddonServices;
}): FareBreakdown {
  const tripMultiplier = params.tripType === 'round-trip' ? 1.85 : 1;
  const adultBase = params.flight.baseFaresPkr[params.cabinClass];
  const childBase = Math.round(adultBase * 0.75);

  const passengerCount = Math.max(1, params.adults + params.children);
  const baseFarePkr = Math.round(
    (params.adults * adultBase + params.children * childBase) * tripMultiplier,
  );

  const seatFeesPkr = params.selectedSeats.reduce(
    (sum, s) => sum + s.seatFeePkr,
    0,
  );

  let perPassengerAddons = 0;
  if (params.addons.extraBaggage) {
    perPassengerAddons += ADDON_FEES_PKR.extraBaggage;
  }
  if (params.addons.priorityBoarding) {
    perPassengerAddons += ADDON_FEES_PKR.priorityBoarding;
  }
  if (params.addons.loungeAccessConcept) {
    perPassengerAddons += ADDON_FEES_PKR.loungeAccessConcept;
  }
  const addonsPkr = perPassengerAddons * passengerCount;

  // Simulated aviation taxes & airport surcharges (~14.5%)
  const taxesPkr = Math.round((baseFarePkr + seatFeesPkr) * 0.145);
  const totalPkr = baseFarePkr + seatFeesPkr + addonsPkr + taxesPkr;

  return {
    baseFarePkr,
    seatFeesPkr,
    addonsPkr,
    taxesPkr,
    totalPkr,
    passengerCount,
  };
}

export function formatCurrency(
  amountPkr: number,
  currency: CurrencyCode,
): string {
  const info = SAMPLE_EXCHANGE_RATES[currency];
  const converted = amountPkr * info.rate;
  const rounded = currency === 'PKR' ? Math.round(converted) : Math.round(converted * 100) / 100;

  if (currency === 'PKR') {
    return `${info.symbol}${rounded.toLocaleString('en-US')}`;
  }
  return `${info.symbol}${rounded.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${m.toString().padStart(2, '0')}m`;
}

export interface PassengerValidationResult {
  valid: boolean;
  errors: string[];
}

export function validatePassengers(
  passengers: PassengerDetail[],
  selectedSeatIds: string[],
): PassengerValidationResult {
  const errors: string[] = [];

  if (passengers.length === 0) {
    errors.push('At least one passenger is required.');
  }

  if (selectedSeatIds.length < passengers.length) {
    errors.push(
      `Please select ${passengers.length} seat${passengers.length > 1 ? 's' : ''} before confirming (${selectedSeatIds.length} selected).`,
    );
  }

  const seenSeats = new Set<string>();
  for (const id of selectedSeatIds) {
    if (seenSeats.has(id)) {
      errors.push(`Duplicate seat assignment detected (${id}).`);
    }
    seenSeats.add(id);
  }

  passengers.forEach((p, idx) => {
    const cleanName = p.fullName.trim();
    if (cleanName.length < 2) {
      errors.push(`Passenger ${idx + 1}: Enter a demonstration full name (min 2 characters).`);
    } else if (!/^[a-zA-Z\u0600-\u06FF\s.'-]{2,64}$/.test(cleanName)) {
      errors.push(`Passenger ${idx + 1}: Name contains unsupported characters.`);
    }

    if (idx === 0) {
      const cleanEmail = p.email.trim();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        errors.push('Enter a valid demonstration email address for the primary passenger.');
      }
    }
  });

  return { valid: errors.length === 0, errors };
}

export function generateDemoBookingReference(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 5; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `DEMO-${suffix}`;
}
