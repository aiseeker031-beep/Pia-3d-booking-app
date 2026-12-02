import type {
  AircraftConfiguration,
  CabinClass,
  SeatMetadata,
  SeatStatus,
  WindowViewType,
} from '../types';

export const PIA_B777_300ER_ID = 'pia-b777-300er-442';

/** Future fleet extensibility registry (Section 06) */
export const PIA_FLEET_REGISTRY = [
  {
    id: PIA_B777_300ER_ID,
    model: 'Boeing 777-300ER',
    registration: 'AP-BHV (Concept)',
    totalSeats: 442,
    status: 'active' as const,
  },
  {
    id: 'pia-b777-200er',
    model: 'Boeing 777-200ER',
    registration: 'AP-BGJ (Planned)',
    totalSeats: 329,
    status: 'planned' as const,
  },
  {
    id: 'pia-b777-200lr',
    model: 'Boeing 777-200LR',
    registration: 'AP-BGY (Planned)',
    totalSeats: 310,
    status: 'planned' as const,
  },
  {
    id: 'pia-a320',
    model: 'Airbus A320-200',
    registration: 'AP-BLV (Planned)',
    totalSeats: 170,
    status: 'planned' as const,
  },
  {
    id: 'pia-atr-42',
    model: 'ATR 42-500',
    registration: 'AP-BHH (Planned)',
    totalSeats: 48,
    status: 'planned' as const,
  },
];

const CABIN_FLOOR_Y = -0.52;
const EYE_HEIGHT_OFFSET = 1.18;

/** Deterministic pseudo-random helper so availability is consistent across sessions & tests */
function seededHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function getWindowView(z: number, windowAccess: boolean): WindowViewType {
  if (!windowAccess) return 'interior';
  if (z < -11.5) return 'forward_sky';
  if (z < -5.5) return 'engine_view';
  if (z < 6.5) return 'over_wing';
  if (z < 14.0) return 'trailing_wing';
  return 'aft_clouds';
}

function determineSeatStatus(
  seatId: string,
  row: number,
  cabin: CabinClass,
): { status: SeatStatus; reason?: string } {
  // Guarantee hero demonstration seats remain available
  if (
    seatId === '1A' ||
    seatId === '2A' ||
    seatId === '2K' ||
    seatId === '11A' ||
    seatId === '12K' ||
    seatId === '21A' ||
    seatId === '28A' ||
    seatId === '32A' ||
    seatId === '32B' ||
    seatId === '32C' ||
    seatId === '32K' ||
    seatId === '41A'
  ) {
    return { status: 'available' };
  }

  // Crew rest / technical hold seats in final row
  if (row === 62 && (seatId === '62D' || seatId === '62G')) {
    return {
      status: 'unavailable',
      reason: 'Reserved for crew rest & bulkhead equipment (demo)',
    };
  }

  const h = seededHash(`pia-pk785-${seatId}`);
  const reservedRatio =
    cabin === 'business' ? 0.28 : cabin === 'premium_economy' ? 0.3 : 0.34;
  if (h < reservedRatio) {
    return { status: 'reserved' };
  }
  return { status: 'available' };
}

function buildSeat(params: {
  row: number;
  column: string;
  x: number;
  z: number;
  cabinClass: CabinClass;
  cabinDisplayName: string;
  windowAccess: boolean;
  aisleAccess: boolean;
  side: 'left' | 'center' | 'right';
  pitchInches: number;
  widthInches: number;
  reclineDegrees: number;
  extraLegroom: boolean;
  exitRow: boolean;
  accessibilityNote?: string;
}): SeatMetadata {
  const seatNumber = `${params.row}${params.column}`;
  const { status, reason } = determineSeatStatus(
    seatNumber,
    params.row,
    params.cabinClass,
  );
  const middleSeat = !params.windowAccess && !params.aisleAccess;

  let seatFeePkr = 0;
  if (params.cabinClass === 'business') {
    seatFeePkr = 0; // Included in Business fare
  } else if (params.cabinClass === 'premium_economy') {
    seatFeePkr = params.windowAccess ? 6500 : params.aisleAccess ? 5500 : 4000;
  } else {
    if (params.extraLegroom || params.exitRow) {
      seatFeePkr = 9500;
    } else if (params.windowAccess) {
      seatFeePkr = 2500;
    } else if (params.aisleAccess) {
      seatFeePkr = 2200;
    } else {
      seatFeePkr = 1200;
    }
  }

  const eyeY = CABIN_FLOOR_Y + EYE_HEIGHT_OFFSET;
  // Passenger sits slightly back from seat center facing -Z (forward)
  const camZ = params.z + 0.08;

  return {
    configId: PIA_B777_300ER_ID,
    id: seatNumber,
    seatNumber,
    row: params.row,
    column: params.column,
    cabinClass: params.cabinClass,
    cabinDisplayName: params.cabinDisplayName,
    status,
    unavailableReason: reason,
    seatFeePkr,
    windowAccess: params.windowAccess,
    aisleAccess: params.aisleAccess,
    middleSeat,
    side: params.side,
    pitchInches: params.pitchInches,
    widthInches: params.widthInches,
    reclineDegrees: params.reclineDegrees,
    hasIFE: true,
    extraLegroom: params.extraLegroom,
    exitRow: params.exitRow,
    accessibilityNote: params.accessibilityNote,
    windowView: getWindowView(params.z, params.windowAccess),
    position: { x: params.x, y: CABIN_FLOOR_Y, z: params.z },
    cameraAnchor: { x: params.x, y: eyeY, z: camZ },
    lookTarget: { x: params.x, y: eyeY - 0.06, z: camZ - 1.35 },
  };
}

/**
 * Generates the PIA Boeing 777-300ER 442-seat configuration inspired by Aerolopa PK-773-2:
 * - Business: 18 seats (Rows 1-3, 2-2-2)
 * - Executive Economy / Premium Economy (Concept): 40 seats (Rows 11-15, 2-4-2)
 * - Economy: 384 seats (Rows 21-37 3-4-3, Rows 41-59 3-4-3, Rows 60-62 2-4-2 aft taper)
 */
export function createPIAB777300ERConfig(): AircraftConfiguration {
  const seats: SeatMetadata[] = [];

  // 1. Business Class — 18 seats (Rows 1-3, 2-2-2: A C | D G | H K)
  const bizColumns: Array<{
    col: string;
    x: number;
    win: boolean;
    aisle: boolean;
    side: 'left' | 'center' | 'right';
  }> = [
    { col: 'A', x: -2.24, win: true, aisle: false, side: 'left' },
    { col: 'C', x: -1.48, win: false, aisle: true, side: 'left' },
    { col: 'D', x: -0.4, win: false, aisle: true, side: 'center' },
    { col: 'G', x: 0.4, win: false, aisle: true, side: 'center' },
    { col: 'H', x: 1.48, win: false, aisle: true, side: 'right' },
    { col: 'K', x: 2.24, win: true, aisle: false, side: 'right' },
  ];

  const bizStartZ = -23.6;
  const bizPitch = 1.62;
  for (let r = 1; r <= 3; r++) {
    const z = bizStartZ + (r - 1) * bizPitch;
    for (const c of bizColumns) {
      seats.push(
        buildSeat({
          row: r,
          column: c.col,
          x: c.x,
          z,
          cabinClass: 'business',
          cabinDisplayName: 'Business Class',
          windowAccess: c.win,
          aisleAccess: c.aisle,
          side: c.side,
          pitchInches: 60,
          widthInches: 21,
          reclineDegrees: 165,
          extraLegroom: true,
          exitRow: false,
          accessibilityNote:
            c.aisle ? 'Movable aisle armrest available' : undefined,
        }),
      );
    }
  }

  // 2. Executive Economy / Premium Economy (Concept) — 40 seats (Rows 11-15, 2-4-2: A C | D E F G | H K)
  const premColumns: Array<{
    col: string;
    x: number;
    win: boolean;
    aisle: boolean;
    side: 'left' | 'center' | 'right';
  }> = [
    { col: 'A', x: -2.32, win: true, aisle: false, side: 'left' },
    { col: 'C', x: -1.72, win: false, aisle: true, side: 'left' },
    { col: 'D', x: -0.84, win: false, aisle: true, side: 'center' },
    { col: 'E', x: -0.28, win: false, aisle: false, side: 'center' },
    { col: 'F', x: 0.28, win: false, aisle: false, side: 'center' },
    { col: 'G', x: 0.84, win: false, aisle: true, side: 'center' },
    { col: 'H', x: 1.72, win: false, aisle: true, side: 'right' },
    { col: 'K', x: 2.32, win: true, aisle: false, side: 'right' },
  ];

  const premStartZ = -16.4;
  const premPitch = 1.06;
  for (let r = 11; r <= 15; r++) {
    const z = premStartZ + (r - 11) * premPitch;
    for (const c of premColumns) {
      seats.push(
        buildSeat({
          row: r,
          column: c.col,
          x: c.x,
          z,
          cabinClass: 'premium_economy',
          cabinDisplayName: 'Executive Economy (Concept)',
          windowAccess: c.win,
          aisleAccess: c.aisle,
          side: c.side,
          pitchInches: 38,
          widthInches: 19,
          reclineDegrees: 122,
          extraLegroom: r === 11,
          exitRow: false,
          accessibilityNote:
            r === 11 ? 'Bulkhead bassinet position (demo)' : undefined,
        }),
      );
    }
  }

  // 3. Economy Class — 384 seats
  // 3-4-3 columns: A B C | D E F G | H J K
  const eco10Cols: Array<{
    col: string;
    x: number;
    win: boolean;
    aisle: boolean;
    side: 'left' | 'center' | 'right';
  }> = [
    { col: 'A', x: -2.4, win: true, aisle: false, side: 'left' },
    { col: 'B', x: -1.94, win: false, aisle: false, side: 'left' },
    { col: 'C', x: -1.48, win: false, aisle: true, side: 'left' },
    { col: 'D', x: -0.69, win: false, aisle: true, side: 'center' },
    { col: 'E', x: -0.23, win: false, aisle: false, side: 'center' },
    { col: 'F', x: 0.23, win: false, aisle: false, side: 'center' },
    { col: 'G', x: 0.69, win: false, aisle: true, side: 'center' },
    { col: 'H', x: 1.48, win: false, aisle: true, side: 'right' },
    { col: 'J', x: 1.94, win: false, aisle: false, side: 'right' },
    { col: 'K', x: 2.4, win: true, aisle: false, side: 'right' },
  ];

  // Forward Economy: Rows 21-37 (17 rows x 10 = 170 seats)
  const ecoFwdStartZ = -8.7;
  const ecoPitch = 0.84;
  for (let r = 21; r <= 37; r++) {
    const z = ecoFwdStartZ + (r - 21) * ecoPitch;
    const isExit = r === 21;
    for (const c of eco10Cols) {
      seats.push(
        buildSeat({
          row: r,
          column: c.col,
          x: c.x,
          z,
          cabinClass: 'economy',
          cabinDisplayName: 'Economy Class',
          windowAccess: c.win,
          aisleAccess: c.aisle,
          side: c.side,
          pitchInches: isExit ? 40 : 32,
          widthInches: 17.2,
          reclineDegrees: 112,
          extraLegroom: isExit,
          exitRow: isExit,
          accessibilityNote: isExit
            ? 'Exit row eligibility applies; generous legroom'
            : c.aisle
              ? 'Step-free aisle access'
              : undefined,
        }),
      );
    }
  }

  // Aft Economy main: Rows 41-59 (19 rows x 10 = 190 seats)
  const ecoAftStartZ = 9.0;
  for (let r = 41; r <= 59; r++) {
    const z = ecoAftStartZ + (r - 41) * 0.83;
    const isExit = r === 41;
    for (const c of eco10Cols) {
      seats.push(
        buildSeat({
          row: r,
          column: c.col,
          x: c.x,
          z,
          cabinClass: 'economy',
          cabinDisplayName: 'Economy Class',
          windowAccess: c.win,
          aisleAccess: c.aisle,
          side: c.side,
          pitchInches: isExit ? 40 : 31,
          widthInches: 17.2,
          reclineDegrees: 112,
          extraLegroom: isExit,
          exitRow: isExit,
          accessibilityNote: isExit
            ? 'Overwing / Door 3 exit row — extra legroom'
            : undefined,
        }),
      );
    }
  }

  // Aft Economy tapered fuselage: Rows 60-62 (3 rows x 8 = 24 seats, 2-4-2)
  const ecoTaperCols: Array<{
    col: string;
    x: number;
    win: boolean;
    aisle: boolean;
    side: 'left' | 'center' | 'right';
  }> = [
    { col: 'A', x: -2.06, win: true, aisle: false, side: 'left' },
    { col: 'C', x: -1.58, win: false, aisle: true, side: 'left' },
    { col: 'D', x: -0.69, win: false, aisle: true, side: 'center' },
    { col: 'E', x: -0.23, win: false, aisle: false, side: 'center' },
    { col: 'F', x: 0.23, win: false, aisle: false, side: 'center' },
    { col: 'G', x: 0.69, win: false, aisle: true, side: 'center' },
    { col: 'H', x: 1.58, win: false, aisle: true, side: 'right' },
    { col: 'K', x: 2.06, win: true, aisle: false, side: 'right' },
  ];

  for (let r = 60; r <= 62; r++) {
    const z = ecoAftStartZ + (r - 41) * 0.83;
    for (const c of ecoTaperCols) {
      seats.push(
        buildSeat({
          row: r,
          column: c.col,
          x: c.x,
          z,
          cabinClass: 'economy',
          cabinDisplayName: 'Economy Class',
          windowAccess: c.win,
          aisleAccess: c.aisle,
          side: c.side,
          pitchInches: 31,
          widthInches: 17.2,
          reclineDegrees: r === 62 ? 105 : 112,
          extraLegroom: false,
          exitRow: false,
          accessibilityNote:
            r === 60 ? 'Extra shoulder space in 2-seat side pair' : undefined,
        }),
      );
    }
  }

  return {
    id: PIA_B777_300ER_ID,
    aircraftType: 'Boeing 777-300ER',
    registration: 'AP-BHV',
    isConcept: true,
    referenceUrl: 'https://www.aerolopa.com/pk-773-2',
    fuselageLength: 73.86,
    fuselageRadius: 3.1,
    cabinFloorY: CABIN_FLOOR_Y,
    wingspan: 64.8,
    totalSeats: seats.length,
    cabins: {
      business: {
        id: 'business',
        name: 'Business Class',
        layoutPattern: '2-2-2',
        rowStart: 1,
        rowEnd: 3,
        seatCount: 18,
        pitchInches: 60,
        widthInches: 21,
        zStart: -25.0,
        zEnd: -19.2,
        cameraOverviewPos: { x: 4.8, y: 5.4, z: -20.5 },
        cameraOverviewTarget: { x: 0, y: 0.2, z: -22.2 },
      },
      premium_economy: {
        id: 'premium_economy',
        name: 'Executive Economy',
        conceptLabel: 'Concept Product',
        layoutPattern: '2-4-2',
        rowStart: 11,
        rowEnd: 15,
        seatCount: 40,
        pitchInches: 38,
        widthInches: 19,
        zStart: -17.4,
        zEnd: -11.0,
        cameraOverviewPos: { x: 5.4, y: 5.6, z: -12.8 },
        cameraOverviewTarget: { x: 0, y: 0.2, z: -14.3 },
      },
      economy: {
        id: 'economy',
        name: 'Economy Class',
        layoutPattern: '3-4-3',
        rowStart: 21,
        rowEnd: 62,
        seatCount: 384,
        pitchInches: 32,
        widthInches: 17.2,
        zStart: -9.6,
        zEnd: 27.6,
        cameraOverviewPos: { x: 7.4, y: 7.6, z: 3.8 },
        cameraOverviewTarget: { x: 0, y: 0.1, z: -0.5 },
      },
    },
    seats,
  };
}

export const PIA_AIRCRAFT_CONFIG = createPIAB777300ERConfig();
export const SEAT_BY_ID = new Map<string, SeatMetadata>(
  PIA_AIRCRAFT_CONFIG.seats.map((s) => [s.id, s]),
);
