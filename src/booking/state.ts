import type {
  AddonServices,
  AppState,
  CabinClass,
  CurrencyCode,
  DemoBookingRecord,
  EnvironmentPreset,
  ExteriorPreset,
  FlightOption,
  FlightSearchParams,
  GraphicsQuality,
  IFEChannel,
  LanguageCode,
  PassengerDetail,
  SeatMetadata,
  ViewMode,
} from '../types';
import { PIA_AIRCRAFT_CONFIG, SEAT_BY_ID } from '../data/aircraftConfig';
import { DEMO_FLIGHTS } from '../data/flightData';
import {
  calculateFareBreakdown,
  generateDemoBookingReference,
  validatePassengers,
} from './pricing';
import { loadPreferences, saveDemoBooking, savePreferences } from './storage';

type Listener = (state: AppState) => void;

function buildInitialPassengers(adults: number, children: number): PassengerDetail[] {
  const list: PassengerDetail[] = [];
  for (let i = 0; i < adults; i++) {
    list.push({
      id: `pax-a-${i + 1}`,
      fullName: '',
      type: 'adult',
      email: '',
      seatId: null,
    });
  }
  for (let i = 0; i < children; i++) {
    list.push({
      id: `pax-c-${i + 1}`,
      fullName: '',
      type: 'child',
      email: '',
      seatId: null,
    });
  }
  return list;
}

function getDefaultDateOffset(days: number): string {
  const d = new Date(Date.now() + days * 86400_000);
  return d.toISOString().slice(0, 10);
}

export class AppStore {
  private state: AppState;
  private listeners = new Set<Listener>();
  private sceneHooks = new Set<(action: string, payload?: unknown) => void>();

  constructor() {
    const prefs = loadPreferences();
    const urlParams =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search)
        : new URLSearchParams();
    const autostart = urlParams.get('autostart') === '1';
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const initialPassengers = buildInitialPassengers(1, 0);

    this.state = {
      ready: false,
      loadProgress: 0,
      loadMessage: 'Preparing your aircraft',
      heroDismissed: autostart,
      viewMode: 'exterior',
      exteriorPreset: 'hero',
      activeCabin: 'economy',
      environment: 'daylight',
      quality: prefs.quality ?? 'high',
      currency: prefs.currency ?? 'PKR',
      language: prefs.language ?? 'en',
      audioEnabled: false,
      dockCollapsed: false,
      reducedMotion,
      inspectedSeatId: null,
      hoveredSeatId: null,
      activePassengerIndex: 0,
      selectedSeatIds: [],
      seatRecline: 0,
      windowShadeClosed: 0,
      trayTableOpen: false,
      ifeChannel: 'flight_map',
      searchParams: {
        origin: 'ISB',
        destination: 'LHR',
        departureDate: getDefaultDateOffset(14),
        returnDate: getDefaultDateOffset(28),
        tripType: 'one-way',
        adults: 1,
        children: 0,
        cabinPreference: 'economy',
      },
      selectedFlight: DEMO_FLIGHTS[0],
      activeModal: 'none',
      addons: {
        extraBaggage: false,
        priorityBoarding: false,
        loungeAccessConcept: false,
      },
      passengers: initialPassengers,
      latestBooking: null,
      demoProgress: 0,
      demoCaption: '',
      xrActive: false,
    };
  }

  getState(): AppState {
    return this.state;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onSceneAction(cb: (action: string, payload?: unknown) => void): () => void {
    this.sceneHooks.add(cb);
    return () => this.sceneHooks.delete(cb);
  }

  private emitScene(action: string, payload?: unknown): void {
    this.sceneHooks.forEach((cb) => cb(action, payload));
  }

  private setState(partial: Partial<AppState>): void {
    this.state = { ...this.state, ...partial };
    if (typeof document !== 'undefined') {
      document.body.dataset.state = !this.state.ready
        ? 'loading'
        : this.state.activeModal !== 'none'
          ? `modal-${this.state.activeModal}`
          : this.state.viewMode;
      document.body.dataset.seat = this.state.inspectedSeatId ?? '';
      document.body.dataset.selectedCount = String(
        this.state.selectedSeatIds.length,
      );
    }
    this.listeners.forEach((fn) => fn(this.state));
  }

  setLoading(progress: number, message: string, ready = false): void {
    this.setState({ loadProgress: progress, loadMessage: message, ready });
  }

  dismissHero(): void {
    this.setState({ heroDismissed: true });
  }

  setViewMode(mode: ViewMode, cabin?: CabinClass): void {
    const nextCabin = cabin ?? this.state.activeCabin;
    this.setState({
      heroDismissed: true,
      viewMode: mode,
      activeCabin: nextCabin,
      activeModal: mode === 'demo' ? 'none' : this.state.activeModal,
    });
    this.emitScene('viewMode', { mode, cabin: nextCabin });
  }

  setExteriorPreset(preset: ExteriorPreset): void {
    this.setState({
      heroDismissed: true,
      viewMode: 'exterior',
      exteriorPreset: preset,
    });
    this.emitScene('exteriorPreset', preset);
  }

  setEnvironment(env: EnvironmentPreset): void {
    this.setState({ environment: env });
    this.emitScene('environment', env);
  }

  setQuality(quality: GraphicsQuality): void {
    this.setState({ quality });
    savePreferences({ quality });
    this.emitScene('quality', quality);
  }

  setCurrency(currency: CurrencyCode): void {
    this.setState({ currency });
    savePreferences({ currency });
  }

  setLanguage(language: LanguageCode): void {
    this.setState({ language });
    savePreferences({ language });
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
      document.documentElement.dir = language === 'ur' ? 'rtl' : 'ltr';
    }
  }

  toggleAudio(): void {
    const next = !this.state.audioEnabled;
    this.setState({ audioEnabled: next });
    this.emitScene('audio', next);
  }

  toggleDockCollapsed(): void {
    this.setState({ dockCollapsed: !this.state.dockCollapsed });
  }

  setActiveModal(modal: AppState['activeModal']): void {
    this.setState({ activeModal: modal, heroDismissed: true });
    if (modal === 'boarding_pass') {
      const targetSeat =
        this.state.selectedSeatIds[0] ?? this.state.inspectedSeatId ?? '32A';
      this.inspectSeat(targetSeat, true, false);
    }
  }

  setHoveredSeat(seatId: string | null): void {
    if (this.state.hoveredSeatId === seatId) return;
    this.setState({ hoveredSeatId: seatId });
  }

  inspectSeat(
    seatId: string,
    enterFirstPerson = true,
    closeModal = true,
  ): void {
    const seat = SEAT_BY_ID.get(seatId);
    if (!seat) return;
    this.setState({
      heroDismissed: true,
      inspectedSeatId: seatId,
      activeCabin: seat.cabinClass,
      viewMode: enterFirstPerson ? 'seat' : this.state.viewMode,
      activeModal: closeModal ? 'none' : this.state.activeModal,
      seatRecline: 0,
      trayTableOpen: false,
    });
    this.emitScene('inspectSeat', { seat, enterFirstPerson });
  }

  setActivePassengerIndex(index: number): void {
    if (index < 0 || index >= this.state.passengers.length) return;
    this.setState({ activePassengerIndex: index });
  }

  toggleSelectSeat(seatId: string): { ok: boolean; reason?: string } {
    const seat = SEAT_BY_ID.get(seatId);
    if (!seat) return { ok: false, reason: 'Seat not found.' };
    if (seat.status === 'reserved') {
      return { ok: false, reason: 'This seat is already reserved (demo).' };
    }
    if (seat.status === 'unavailable') {
      return {
        ok: false,
        reason: seat.unavailableReason ?? 'Seat unavailable.',
      };
    }

    const passengers = this.state.passengers.map((p) => ({ ...p }));
    const existingOwnerIdx = passengers.findIndex((p) => p.seatId === seatId);

    if (existingOwnerIdx >= 0) {
      // Deselect seat
      passengers[existingOwnerIdx].seatId = null;
    } else {
      // Assign to active passenger (or first unassigned passenger)
      let targetIdx = this.state.activePassengerIndex;
      if (
        passengers[targetIdx]?.seatId &&
        passengers.some((p) => p.seatId === null)
      ) {
        targetIdx = passengers.findIndex((p) => p.seatId === null);
      }
      passengers[targetIdx].seatId = seatId;
    }

    const selectedSeatIds = passengers
      .map((p) => p.seatId)
      .filter((id): id is string => Boolean(id));

    // Advance active passenger index if another passenger still needs a seat
    let nextActivePax = this.state.activePassengerIndex;
    const nextUnassigned = passengers.findIndex((p) => p.seatId === null);
    if (nextUnassigned >= 0) {
      nextActivePax = nextUnassigned;
    }

    this.setState({
      passengers,
      selectedSeatIds,
      activePassengerIndex: nextActivePax,
      activeCabin: seat.cabinClass,
      inspectedSeatId: seatId,
    });
    this.emitScene('selectionChanged', selectedSeatIds);
    return { ok: true };
  }

  setSeatRecline(val: number): void {
    const clamped = Math.max(0, Math.min(1, val));
    this.setState({ seatRecline: clamped });
    this.emitScene('seatRecline', clamped);
  }

  setWindowShadeClosed(val: number): void {
    const clamped = Math.max(0, Math.min(1, val));
    this.setState({ windowShadeClosed: clamped });
    this.emitScene('windowShade', clamped);
  }

  toggleTrayTable(): void {
    const next = !this.state.trayTableOpen;
    this.setState({ trayTableOpen: next });
    this.emitScene('trayTable', next);
  }

  setIFEChannel(channel: IFEChannel): void {
    this.setState({ ifeChannel: channel });
    this.emitScene('ifeChannel', channel);
  }

  updateSearchParams(partial: Partial<FlightSearchParams>): void {
    const nextSearch = { ...this.state.searchParams, ...partial };
    const totalNeeded = nextSearch.adults + nextSearch.children;
    let passengers = this.state.passengers;
    if (totalNeeded !== passengers.length) {
      const rebuilt = buildInitialPassengers(
        nextSearch.adults,
        nextSearch.children,
      );
      for (let i = 0; i < Math.min(rebuilt.length, passengers.length); i++) {
        rebuilt[i].fullName = passengers[i].fullName;
        rebuilt[i].email = passengers[i].email;
        rebuilt[i].seatId = passengers[i].seatId;
      }
      passengers = rebuilt;
    }
    const selectedSeatIds = passengers
      .map((p) => p.seatId)
      .filter((id): id is string => Boolean(id));

    this.setState({
      searchParams: nextSearch,
      passengers,
      selectedSeatIds,
      activePassengerIndex: Math.min(
        this.state.activePassengerIndex,
        passengers.length - 1,
      ),
    });
  }

  selectFlight(flight: FlightOption): void {
    this.setState({
      selectedFlight: flight,
      activeCabin: this.state.searchParams.cabinPreference,
      activeModal: 'none',
      heroDismissed: true,
      viewMode: 'cutaway',
    });
    this.emitScene('flightSelected', flight);
    this.emitScene('viewMode', {
      mode: 'cutaway',
      cabin: this.state.searchParams.cabinPreference,
    });
  }

  updateAddon(key: keyof AddonServices, value: boolean): void {
    this.setState({
      addons: { ...this.state.addons, [key]: value },
    });
  }

  updatePassenger(
    index: number,
    partial: Partial<Pick<PassengerDetail, 'fullName' | 'email'>>,
  ): void {
    const passengers = this.state.passengers.map((p, i) =>
      i === index ? { ...p, ...partial } : p,
    );
    this.setState({ passengers });
  }

  getSelectedSeats(): SeatMetadata[] {
    return this.state.selectedSeatIds
      .map((id) => SEAT_BY_ID.get(id))
      .filter((s): s is SeatMetadata => Boolean(s));
  }

  getCurrentFare() {
    const selectedSeats = this.getSelectedSeats();
    const primaryCabin: CabinClass =
      selectedSeats[0]?.cabinClass ?? this.state.activeCabin;
    return calculateFareBreakdown({
      flight: this.state.selectedFlight,
      cabinClass: primaryCabin,
      tripType: this.state.searchParams.tripType,
      adults: this.state.searchParams.adults,
      children: this.state.searchParams.children,
      selectedSeats,
      addons: this.state.addons,
    });
  }

  async confirmDemoBooking(): Promise<{
    ok: boolean;
    errors: string[];
    booking?: DemoBookingRecord;
  }> {
    const validation = validatePassengers(
      this.state.passengers,
      this.state.selectedSeatIds,
    );
    if (!validation.valid) {
      return { ok: false, errors: validation.errors };
    }

    const fare = this.getCurrentFare();
    const selectedSeats = this.getSelectedSeats();
    const primaryCabin = selectedSeats[0]?.cabinClass ?? this.state.activeCabin;

    const record: DemoBookingRecord = {
      reference: generateDemoBookingReference(),
      createdAt: new Date().toISOString(),
      flight: this.state.selectedFlight,
      departureDate: this.state.searchParams.departureDate,
      passengers: this.state.passengers.map((p) => ({
        ...p,
        fullName: p.fullName.trim(),
        email: p.email.trim(),
      })),
      cabinClass: primaryCabin,
      currency: this.state.currency,
      fare,
      isDemoOnly: true,
    };

    await saveDemoBooking(record);

    const focusSeat = this.state.selectedSeatIds[0] ?? '32A';
    this.setState({
      latestBooking: record,
      activeModal: 'boarding_pass',
      inspectedSeatId: focusSeat,
      viewMode: 'seat',
    });
    this.emitScene('boardingPassConfirmed', { seatId: focusSeat });
    return { ok: true, errors: [], booking: record };
  }

  startNewReservation(): void {
    const passengers = buildInitialPassengers(1, 0);
    this.setState({
      passengers,
      selectedSeatIds: [],
      activePassengerIndex: 0,
      inspectedSeatId: null,
      latestBooking: null,
      activeModal: 'none',
      viewMode: 'exterior',
      exteriorPreset: 'hero',
      addons: {
        extraBaggage: false,
        priorityBoarding: false,
        loungeAccessConcept: false,
      },
    });
    this.emitScene('selectionChanged', []);
    this.emitScene('viewMode', { mode: 'exterior', cabin: 'economy' });
  }

  startCinematicDemo(): void {
    this.setState({
      heroDismissed: true,
      activeModal: 'none',
      viewMode: 'demo',
      demoProgress: 0,
      demoCaption: 'Inside PIA Business Class · Boeing 777-300ER',
    });
    this.emitScene('startDemo');
  }

  updateDemoState(progress: number, caption: string): void {
    this.setState({ demoProgress: progress, demoCaption: caption });
  }

  stopCinematicDemo(): void {
    if (this.state.viewMode !== 'demo') return;
    this.setState({ viewMode: 'seat', demoProgress: 0, demoCaption: '' });
    this.emitScene('stopDemo');
  }

  resetCamera(): void {
    this.emitScene('resetCamera');
  }

  setXRActive(active: boolean): void {
    this.setState({ xrActive: active });
  }

  getAircraftConfig() {
    return PIA_AIRCRAFT_CONFIG;
  }
}

export const appStore = new AppStore();
