export type CabinClass = 'business' | 'premium_economy' | 'economy';

export type ViewMode = 'exterior' | 'cutaway' | 'cabin' | 'seat' | 'demo';

export type ExteriorPreset = 'hero' | 'wing' | 'nose' | 'tail' | 'orbit';

export type EnvironmentPreset =
  | 'daylight'
  | 'golden'
  | 'cloudy'
  | 'bluehour'
  | 'night';

export type GraphicsQuality = 'ultra' | 'high' | 'performance';

export type CurrencyCode = 'PKR' | 'USD' | 'GBP' | 'EUR' | 'AED' | 'SAR';

export type LanguageCode = 'en' | 'ur';

export type IFEChannel =
  | 'flight_map'
  | 'pakistani_movies'
  | 'international_movies'
  | 'music'
  | 'travel_info';

export type SeatStatus = 'available' | 'reserved' | 'unavailable';

export type WindowViewType =
  | 'forward_sky'
  | 'engine_view'
  | 'over_wing'
  | 'trailing_wing'
  | 'aft_clouds'
  | 'interior';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface SeatMetadata {
  configId: string;
  id: string;
  seatNumber: string;
  row: number;
  column: string;
  cabinClass: CabinClass;
  cabinDisplayName: string;
  status: SeatStatus;
  unavailableReason?: string;
  seatFeePkr: number;
  windowAccess: boolean;
  aisleAccess: boolean;
  middleSeat: boolean;
  side: 'left' | 'center' | 'right';
  pitchInches: number;
  widthInches: number;
  reclineDegrees: number;
  hasIFE: boolean;
  extraLegroom: boolean;
  exitRow: boolean;
  accessibilityNote?: string;
  windowView: WindowViewType;
  position: Vec3;
  cameraAnchor: Vec3;
  lookTarget: Vec3;
}

export interface CabinSectionSpec {
  id: CabinClass;
  name: string;
  conceptLabel?: string;
  layoutPattern: string;
  rowStart: number;
  rowEnd: number;
  seatCount: number;
  pitchInches: number;
  widthInches: number;
  zStart: number;
  zEnd: number;
  cameraOverviewPos: Vec3;
  cameraOverviewTarget: Vec3;
}

export interface AircraftConfiguration {
  id: string;
  aircraftType: string;
  registration: string;
  isConcept: boolean;
  referenceUrl: string;
  fuselageLength: number;
  fuselageRadius: number;
  cabinFloorY: number;
  wingspan: number;
  cabins: Record<CabinClass, CabinSectionSpec>;
  seats: SeatMetadata[];
  totalSeats: number;
}

export interface Airport {
  code: string;
  city: string;
  country: string;
  name: string;
  isDomestic: boolean;
}

export interface FlightOption {
  id: string;
  flightNumber: string;
  origin: string;
  destination: string;
  departureTime: string;
  arrivalTime: string;
  durationMinutes: number;
  aircraftConfigId: string;
  aircraftLabel: string;
  baseFaresPkr: Record<CabinClass, number>;
  stops: number;
  isDemoData: boolean;
}

export interface FlightSearchParams {
  origin: string;
  destination: string;
  departureDate: string;
  returnDate: string;
  tripType: 'one-way' | 'round-trip';
  adults: number;
  children: number;
  cabinPreference: CabinClass;
}

export interface AddonServices {
  extraBaggage: boolean;
  priorityBoarding: boolean;
  loungeAccessConcept: boolean;
}

export interface PassengerDetail {
  id: string;
  fullName: string;
  type: 'adult' | 'child';
  email: string;
  seatId: string | null;
}

export interface FareBreakdown {
  baseFarePkr: number;
  seatFeesPkr: number;
  addonsPkr: number;
  taxesPkr: number;
  totalPkr: number;
  passengerCount: number;
}

export interface DemoBookingRecord {
  reference: string;
  createdAt: string;
  flight: FlightOption;
  departureDate: string;
  passengers: PassengerDetail[];
  cabinClass: CabinClass;
  currency: CurrencyCode;
  fare: FareBreakdown;
  isDemoOnly: true;
}

export interface AppState {
  ready: boolean;
  loadProgress: number;
  loadMessage: string;
  heroDismissed: boolean;
  viewMode: ViewMode;
  exteriorPreset: ExteriorPreset;
  activeCabin: CabinClass;
  environment: EnvironmentPreset;
  quality: GraphicsQuality;
  currency: CurrencyCode;
  language: LanguageCode;
  audioEnabled: boolean;
  dockCollapsed: boolean;
  reducedMotion: boolean;
  inspectedSeatId: string | null;
  hoveredSeatId: string | null;
  activePassengerIndex: number;
  selectedSeatIds: string[];
  seatRecline: number;
  windowShadeClosed: number;
  trayTableOpen: boolean;
  ifeChannel: IFEChannel;
  searchParams: FlightSearchParams;
  selectedFlight: FlightOption;
  activeModal: 'none' | 'search' | 'seatmap' | 'checkout' | 'boarding_pass';
  addons: AddonServices;
  passengers: PassengerDetail[];
  latestBooking: DemoBookingRecord | null;
  demoProgress: number;
  demoCaption: string;
  xrActive: boolean;
}
