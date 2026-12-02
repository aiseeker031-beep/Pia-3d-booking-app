import type { Airport, CurrencyCode, FlightOption } from '../types';
import { PIA_B777_300ER_ID } from './aircraftConfig';

export const AIRPORTS: Airport[] = [
  // Major Pakistani Airports
  {
    code: 'ISB',
    city: 'Islamabad',
    country: 'Pakistan',
    name: 'Islamabad International Airport',
    isDomestic: true,
  },
  {
    code: 'KHI',
    city: 'Karachi',
    country: 'Pakistan',
    name: 'Jinnah International Airport',
    isDomestic: true,
  },
  {
    code: 'LHE',
    city: 'Lahore',
    country: 'Pakistan',
    name: 'Allama Iqbal International Airport',
    isDomestic: true,
  },
  {
    code: 'PEW',
    city: 'Peshawar',
    country: 'Pakistan',
    name: 'Bacha Khan International Airport',
    isDomestic: true,
  },
  {
    code: 'MUX',
    city: 'Multan',
    country: 'Pakistan',
    name: 'Multan International Airport',
    isDomestic: true,
  },
  {
    code: 'UET',
    city: 'Quetta',
    country: 'Pakistan',
    name: 'Quetta International Airport',
    isDomestic: true,
  },
  {
    code: 'SKT',
    city: 'Sialkot',
    country: 'Pakistan',
    name: 'Sialkot International Airport',
    isDomestic: true,
  },
  {
    code: 'LYP',
    city: 'Faisalabad',
    country: 'Pakistan',
    name: 'Faisalabad International Airport',
    isDomestic: true,
  },
  // International Destinations
  {
    code: 'LHR',
    city: 'London',
    country: 'United Kingdom',
    name: 'London Heathrow Airport',
    isDomestic: false,
  },
  {
    code: 'MAN',
    city: 'Manchester',
    country: 'United Kingdom',
    name: 'Manchester Airport',
    isDomestic: false,
  },
  {
    code: 'CDG',
    city: 'Paris',
    country: 'France',
    name: 'Charles de Gaulle Airport',
    isDomestic: false,
  },
  {
    code: 'YYZ',
    city: 'Toronto',
    country: 'Canada',
    name: 'Toronto Pearson International',
    isDomestic: false,
  },
  {
    code: 'DXB',
    city: 'Dubai',
    country: 'UAE',
    name: 'Dubai International Airport',
    isDomestic: false,
  },
  {
    code: 'JED',
    city: 'Jeddah',
    country: 'Saudi Arabia',
    name: 'King Abdulaziz International',
    isDomestic: false,
  },
  {
    code: 'RUH',
    city: 'Riyadh',
    country: 'Saudi Arabia',
    name: 'King Khalid International',
    isDomestic: false,
  },
  {
    code: 'DOH',
    city: 'Doha',
    country: 'Qatar',
    name: 'Hamad International Airport',
    isDomestic: false,
  },
];

export const AIRPORT_BY_CODE = new Map<string, Airport>(
  AIRPORTS.map((a) => [a.code, a]),
);

/** Sample exchange rates relative to 1 PKR (clearly labelled simulated demo rates) */
export const SAMPLE_EXCHANGE_RATES: Record<
  CurrencyCode,
  { rate: number; symbol: string; label: string }
> = {
  PKR: { rate: 1, symbol: 'PKR ', label: 'PKR (Pakistani Rupee)' },
  USD: { rate: 1 / 278.5, symbol: '$', label: 'USD (Demo rate)' },
  GBP: { rate: 1 / 354.0, symbol: '£', label: 'GBP (Demo rate)' },
  EUR: { rate: 1 / 302.0, symbol: '€', label: 'EUR (Demo rate)' },
  AED: { rate: 1 / 75.8, symbol: 'AED ', label: 'AED (Demo rate)' },
  SAR: { rate: 1 / 74.2, symbol: 'SAR ', label: 'SAR (Demo rate)' },
};

export const DEMO_FLIGHTS: FlightOption[] = [
  {
    id: 'demo-pk785-isb-lhr',
    flightNumber: 'PK-785',
    origin: 'ISB',
    destination: 'LHR',
    departureTime: '11:30',
    arrivalTime: '16:05',
    durationMinutes: 515,
    aircraftConfigId: PIA_B777_300ER_ID,
    aircraftLabel: 'Boeing 777-300ER',
    baseFaresPkr: {
      business: 545000,
      premium_economy: 295000,
      economy: 168000,
    },
    stops: 0,
    isDemoData: true,
  },
  {
    id: 'demo-pk787-isb-lhr-eve',
    flightNumber: 'PK-787',
    origin: 'ISB',
    destination: 'LHR',
    departureTime: '22:45',
    arrivalTime: '03:25',
    durationMinutes: 520,
    aircraftConfigId: PIA_B777_300ER_ID,
    aircraftLabel: 'Boeing 777-300ER',
    baseFaresPkr: {
      business: 528000,
      premium_economy: 282000,
      economy: 159500,
    },
    stops: 0,
    isDemoData: true,
  },
  {
    id: 'demo-pk757-lhe-lhr',
    flightNumber: 'PK-757',
    origin: 'LHE',
    destination: 'LHR',
    departureTime: '12:15',
    arrivalTime: '17:00',
    durationMinutes: 525,
    aircraftConfigId: PIA_B777_300ER_ID,
    aircraftLabel: 'Boeing 777-300ER',
    baseFaresPkr: {
      business: 560000,
      premium_economy: 304000,
      economy: 174000,
    },
    stops: 0,
    isDemoData: true,
  },
  {
    id: 'demo-pk701-isb-man',
    flightNumber: 'PK-701',
    origin: 'ISB',
    destination: 'MAN',
    departureTime: '13:10',
    arrivalTime: '17:40',
    durationMinutes: 510,
    aircraftConfigId: PIA_B777_300ER_ID,
    aircraftLabel: 'Boeing 777-300ER',
    baseFaresPkr: {
      business: 515000,
      premium_economy: 274000,
      economy: 154000,
    },
    stops: 0,
    isDemoData: true,
  },
  {
    id: 'demo-pk749-isb-cdg',
    flightNumber: 'PK-749',
    origin: 'ISB',
    destination: 'CDG',
    departureTime: '11:50',
    arrivalTime: '16:20',
    durationMinutes: 480,
    aircraftConfigId: PIA_B777_300ER_ID,
    aircraftLabel: 'Boeing 777-300ER',
    baseFaresPkr: {
      business: 535000,
      premium_economy: 288000,
      economy: 162000,
    },
    stops: 0,
    isDemoData: true,
  },
  {
    id: 'demo-pk781-isb-yyz',
    flightNumber: 'PK-781',
    origin: 'ISB',
    destination: 'YYZ',
    departureTime: '03:40',
    arrivalTime: '08:55',
    durationMinutes: 855,
    aircraftConfigId: PIA_B777_300ER_ID,
    aircraftLabel: 'Boeing 777-300ER',
    baseFaresPkr: {
      business: 785000,
      premium_economy: 425000,
      economy: 248000,
    },
    stops: 0,
    isDemoData: true,
  },
  {
    id: 'demo-pk213-khi-dxb',
    flightNumber: 'PK-213',
    origin: 'KHI',
    destination: 'DXB',
    departureTime: '09:20',
    arrivalTime: '10:35',
    durationMinutes: 135,
    aircraftConfigId: PIA_B777_300ER_ID,
    aircraftLabel: 'Boeing 777-300ER',
    baseFaresPkr: {
      business: 185000,
      premium_economy: 108000,
      economy: 64000,
    },
    stops: 0,
    isDemoData: true,
  },
  {
    id: 'demo-pk741-isb-jed',
    flightNumber: 'PK-741',
    origin: 'ISB',
    destination: 'JED',
    departureTime: '15:05',
    arrivalTime: '18:35',
    durationMinutes: 330,
    aircraftConfigId: PIA_B777_300ER_ID,
    aircraftLabel: 'Boeing 777-300ER',
    baseFaresPkr: {
      business: 318000,
      premium_economy: 179000,
      economy: 104000,
    },
    stops: 0,
    isDemoData: true,
  },
];

/**
 * Returns matching demonstration flights for any selected origin/destination pair,
 * synthesizing a clearly labelled demo B777-300ER option if the pair isn't pre-seeded.
 */
export function searchDemoFlights(
  origin: string,
  destination: string,
): FlightOption[] {
  const exact = DEMO_FLIGHTS.filter(
    (f) => f.origin === origin && f.destination === destination,
  );
  if (exact.length > 0) return exact;

  const destAirport = AIRPORT_BY_CODE.get(destination);
  const isLongHaul =
    destAirport &&
    ['LHR', 'MAN', 'CDG', 'YYZ'].includes(destAirport.code);
  const durationMinutes = isLongHaul ? 510 : destAirport?.isDomestic ? 115 : 240;
  const baseEco = isLongHaul ? 166000 : destAirport?.isDomestic ? 36000 : 88000;

  return [
    {
      id: `demo-pk791-${origin.toLowerCase()}-${destination.toLowerCase()}`,
      flightNumber: 'PK-791',
      origin,
      destination,
      departureTime: '10:45',
      arrivalTime: isLongHaul ? '15:15' : '14:45',
      durationMinutes,
      aircraftConfigId: PIA_B777_300ER_ID,
      aircraftLabel: 'Boeing 777-300ER',
      baseFaresPkr: {
        business: Math.round(baseEco * 3.1),
        premium_economy: Math.round(baseEco * 1.72),
        economy: baseEco,
      },
      stops: 0,
      isDemoData: true,
    },
    {
      id: `demo-pk793-${origin.toLowerCase()}-${destination.toLowerCase()}`,
      flightNumber: 'PK-793',
      origin,
      destination,
      departureTime: '21:20',
      arrivalTime: isLongHaul ? '01:55' : '01:20',
      durationMinutes: durationMinutes + 15,
      aircraftConfigId: PIA_B777_300ER_ID,
      aircraftLabel: 'Boeing 777-300ER',
      baseFaresPkr: {
        business: Math.round(baseEco * 2.95),
        premium_economy: Math.round(baseEco * 1.64),
        economy: Math.round(baseEco * 0.94),
      },
      stops: 0,
      isDemoData: true,
    },
  ];
}
