import * as xb from 'xrblocks';
import type {
  AppState,
  CabinClass,
  CurrencyCode,
  EnvironmentPreset,
  ExteriorPreset,
  GraphicsQuality,
  IFEChannel,
  SeatMetadata,
} from '../types';
import { PIA_AIRCRAFT_CONFIG, SEAT_BY_ID } from '../data/aircraftConfig';
import {
  AIRPORT_BY_CODE,
  AIRPORTS,
  SAMPLE_EXCHANGE_RATES,
  searchDemoFlights,
} from '../data/flightData';
import { TRANSLATIONS } from '../data/i18n';
import {
  ADDON_FEES_PKR,
  formatCurrency,
  formatDuration,
} from '../booking/pricing';
import { appStore } from '../booking/state';
import { downloadBoardingPassPreview } from './boardingPassExport';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ENV_OPTIONS: Array<{ id: EnvironmentPreset; label: string }> = [
  { id: 'daylight', label: 'Daylight' },
  { id: 'golden', label: 'Sunset' },
  { id: 'cloudy', label: 'Cloudy' },
  { id: 'bluehour', label: 'Blue Hour' },
  { id: 'night', label: 'Night' },
];

const EXTERIOR_PRESETS: Array<{ id: ExteriorPreset; label: string }> = [
  { id: 'hero', label: 'Hero' },
  { id: 'wing', label: 'Wing' },
  { id: 'nose', label: 'Nose' },
  { id: 'tail', label: 'Tail' },
  { id: 'orbit', label: 'Auto Orbit' },
];

const IFE_CHANNELS: Array<{ id: IFEChannel; label: string }> = [
  { id: 'flight_map', label: 'Flight Map' },
  { id: 'pakistani_movies', label: 'Pakistani Cinema' },
  { id: 'international_movies', label: 'International' },
  { id: 'music', label: 'Music' },
  { id: 'travel_info', label: 'Travel Info' },
];

const WINDOW_VIEW_LABELS: Record<SeatMetadata['windowView'], string> = {
  forward_sky: 'Forward sky & horizon clouds',
  engine_view: 'GE90-115B engine & sky view',
  over_wing: 'Boeing 777 swept wing & cloud deck',
  trailing_wing: 'Trailing wingtip & cloud horizon',
  aft_clouds: 'Panoramic aft cloud sea',
  interior: 'Interior cabin view',
};

/**
 * Minimal, kinetic PIA-branded DOM HUD overlay keeping 85-95% of the viewport pure 3D.
 */
export class OverlayController {
  private root: HTMLElement;
  private seatPanelCollapsed = false;
  private seatMapCabinFilter: CabinClass | 'all' = 'all';
  private checkoutErrors: string[] = [];
  private seatFeedbackMsg = '';
  private unsub: () => void;

  // Persistent container slots so active inputs inside modals keep focus cleanly
  private loadingEl: HTMLDivElement;
  private topBarEl: HTMLElement;
  private heroEl: HTMLDivElement;
  private demoBarEl: HTMLDivElement;
  private hoverTipEl: HTMLDivElement;
  private seatPanelEl: HTMLElement;
  private dockEl: HTMLElement;
  private modalEl: HTMLDivElement;
  private conceptNoticeEl: HTMLDivElement;

  private lastModalType: AppState['activeModal'] = 'none';
  private lastSeatMapFilter: CabinClass | 'all' = 'all';
  private lastSeatMapSelectionKey = '';
  private lastSearchKey = '';

  constructor(root: HTMLElement) {
    this.root = root;
    this.root.className = 'pia-hud-root';

    this.loadingEl = document.createElement('div');
    this.loadingEl.className = 'pia-loading-screen';

    this.topBarEl = document.createElement('header');
    this.topBarEl.className = 'pia-topbar';

    this.heroEl = document.createElement('div');
    this.heroEl.className = 'pia-hero-slot';

    this.demoBarEl = document.createElement('div');
    this.demoBarEl.className = 'pia-demo-bar-slot';

    this.hoverTipEl = document.createElement('div');
    this.hoverTipEl.className = 'pia-hover-tip';

    this.seatPanelEl = document.createElement('aside');
    this.seatPanelEl.className = 'pia-seat-panel-slot';

    this.dockEl = document.createElement('nav');
    this.dockEl.className = 'pia-dock-slot';
    this.dockEl.setAttribute('aria-label', 'Aircraft controls');

    this.modalEl = document.createElement('div');
    this.modalEl.className = 'pia-modal-slot';

    this.conceptNoticeEl = document.createElement('div');
    this.conceptNoticeEl.className = 'pia-concept-notice';

    this.root.append(
      this.topBarEl,
      this.heroEl,
      this.demoBarEl,
      this.hoverTipEl,
      this.seatPanelEl,
      this.dockEl,
      this.conceptNoticeEl,
      this.modalEl,
      this.loadingEl,
    );

    this.bindGlobalShortcuts();
    this.unsub = appStore.subscribe((st) => this.render(st));
    this.render(appStore.getState());
  }

  private bindGlobalShortcuts(): void {
    window.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA')
      ) {
        if (e.key === 'Escape') appStore.setActiveModal('none');
        return;
      }
      if (e.key === 'Escape') {
        const st = appStore.getState();
        if (st.activeModal !== 'none') appStore.setActiveModal('none');
        else if (st.viewMode === 'demo') appStore.stopCinematicDemo();
      } else if (e.key === 'h' || e.key === 'H') {
        appStore.toggleDockCollapsed();
      }
    });
  }

  private render(state: AppState): void {
    const t = TRANSLATIONS[state.language];
    const fare = appStore.getCurrentFare();

    // 1. Cinematic Loading Screen
    if (!state.ready) {
      this.loadingEl.style.display = 'flex';
      this.loadingEl.innerHTML = `
        <div class="pia-loading-inner">
          <div class="pia-loading-emblem" aria-hidden="true">
            <svg viewBox="0 0 64 28" width="72" height="32" fill="none">
              <path d="M4 18 L24 14 L38 4 L43 4 L34 14 L54 14 L59 10 L62 10 L59 16 L62 22 L59 22 L54 18 L34 18 L43 26 L38 26 L24 18 Z" fill="#C6A76A"/>
            </svg>
          </div>
          <div class="pia-loading-brand">PIA 3D</div>
          <div class="pia-loading-tagline">${escapeHtml(t.tagline)}</div>
          <div class="pia-loading-track">
            <div class="pia-loading-fill" style="width:${Math.min(100, Math.round(state.loadProgress))}%"></div>
          </div>
          <div class="pia-loading-msg">${escapeHtml(state.loadMessage)} · ${Math.round(state.loadProgress)}%</div>
        </div>
      `;
    } else {
      this.loadingEl.style.display = 'none';
    }

    // 2. Persistent Discreet Concept Notice
    this.conceptNoticeEl.textContent = t.conceptNotice;

    // 3. Top Navigation Bar (clean 3-zone header)
    const originAirport = AIRPORT_BY_CODE.get(state.selectedFlight.origin);
    const destAirport = AIRPORT_BY_CODE.get(state.selectedFlight.destination);
    const stepIdx =
      state.activeModal === 'boarding_pass'
        ? 4
        : state.activeModal === 'checkout'
          ? 3
          : state.selectedSeatIds.length > 0
            ? 2
            : 1;

    this.topBarEl.innerHTML = `
      <div class="pia-topbar-brand">
        <span class="pia-flag-mark" aria-hidden="true">
          <span class="pia-flag-hoist"></span>
          <span class="pia-flag-green"></span>
        </span>
        <span class="pia-wordmark">${escapeHtml(t.brandTitle)}</span>
      </div>

      <button type="button" class="pia-route-summary" data-action="open-search" aria-label="Change flight route">
        <span class="pia-route-codes">${escapeHtml(state.selectedFlight.origin)} → ${escapeHtml(state.selectedFlight.destination)}</span>
        <span class="pia-sep" aria-hidden="true">·</span>
        <span class="pia-route-meta">${escapeHtml(state.selectedFlight.flightNumber)} (Demo)</span>
        <span class="pia-sep pia-hide-sm" aria-hidden="true">·</span>
        <span class="pia-route-meta pia-hide-sm">${escapeHtml(state.selectedFlight.aircraftLabel)}</span>
        <span class="pia-sep pia-hide-md" aria-hidden="true">·</span>
        <span class="pia-route-step pia-hide-md">Step ${stepIdx}/4</span>
      </button>

      <div class="pia-topbar-actions">
        <select class="pia-select-mini" data-action="currency" aria-label="Display currency">
          ${(['PKR', 'USD', 'GBP', 'EUR', 'AED', 'SAR'] as CurrencyCode[])
            .map(
              (c) =>
                `<option value="${c}" ${state.currency === c ? 'selected' : ''}>${c}</option>`,
            )
            .join('')}
        </select>
        <button type="button" class="pia-ghost-btn" data-action="toggle-lang" aria-label="Switch language">
          ${state.language === 'en' ? 'اردو' : 'EN'}
        </button>
        <button type="button" class="pia-primary-btn pia-btn-sm" data-action="open-search">
          ${escapeHtml(t.searchFlights)}
        </button>
      </div>
    `;
    this.wireTopBarEvents();

    // 4. Opening Cinematic Hero Card (leaves Boeing 777-300ER 100% unobstructed in center!)
    if (!state.heroDismissed && state.ready) {
      this.heroEl.style.display = 'block';
      this.heroEl.innerHTML = `
        <section class="pia-hero-card" aria-label="Welcome to PIA 3D">
          <div class="pia-hero-kicker">Pakistan International Airlines · Boeing 777-300ER</div>
          <h1 class="pia-hero-title">${escapeHtml(t.heroTitle)}</h1>
          <p class="pia-hero-sub">${escapeHtml(t.heroSubtitle)}</p>
          <div class="pia-hero-route-line">
            ${escapeHtml(originAirport?.city ?? 'Islamabad')} (${escapeHtml(state.selectedFlight.origin)})
            → ${escapeHtml(destAirport?.city ?? 'London')} (${escapeHtml(state.selectedFlight.destination)})
            · ${escapeHtml(state.selectedFlight.flightNumber)} Demo
          </div>
          <div class="pia-hero-actions">
            <button type="button" class="pia-primary-btn" data-action="explore-aircraft">
              ${escapeHtml(t.exploreAircraft)}
            </button>
            <button type="button" class="pia-secondary-btn" data-action="start-demo">
              ${escapeHtml(t.watchDemo)}
            </button>
            <button type="button" class="pia-ghost-btn" data-action="open-search">
              ${escapeHtml(t.searchFlights)}
            </button>
          </div>
        </section>
      `;
      this.heroEl
        .querySelector('[data-action="explore-aircraft"]')
        ?.addEventListener('click', () => {
          appStore.setViewMode('cutaway');
        });
      this.heroEl
        .querySelector('[data-action="start-demo"]')
        ?.addEventListener('click', () => {
          appStore.startCinematicDemo();
        });
      this.heroEl
        .querySelector('[data-action="open-search"]')
        ?.addEventListener('click', () => {
          appStore.setActiveModal('search');
        });
    } else {
      this.heroEl.style.display = 'none';
    }

    // 5. Real-Time 19s Demo Progress Bar (interruptible)
    if (state.viewMode === 'demo') {
      this.demoBarEl.style.display = 'flex';
      this.demoBarEl.innerHTML = `
        <div class="pia-demo-bar">
          <div class="pia-demo-head">
            <span class="pia-demo-caption">${escapeHtml(state.demoCaption)}</span>
            <button type="button" class="pia-ghost-btn pia-btn-xs" data-action="stop-demo">Exit Tour</button>
          </div>
          <div class="pia-demo-track">
            <div class="pia-demo-fill" style="width:${Math.round(state.demoProgress * 100)}%"></div>
          </div>
        </div>
      `;
      this.demoBarEl
        .querySelector('[data-action="stop-demo"]')
        ?.addEventListener('click', () => appStore.stopCinematicDemo());
    } else {
      this.demoBarEl.style.display = 'none';
    }

    // 6. Lightweight Hover Tooltip for 3D Seat Raycasting
    if (
      state.hoveredSeatId &&
      state.activeModal === 'none' &&
      state.viewMode !== 'exterior'
    ) {
      const hs = SEAT_BY_ID.get(state.hoveredSeatId);
      if (hs) {
        this.hoverTipEl.style.display = 'block';
        this.hoverTipEl.textContent = `${hs.seatNumber} · ${hs.cabinDisplayName} · ${
          hs.status === 'available'
            ? formatCurrency(hs.seatFeePkr, state.currency)
            : hs.status === 'reserved'
              ? 'Reserved'
              : 'Unavailable'
        }`;
      }
    } else {
      this.hoverTipEl.style.display = 'none';
    }

    // 7. Floating Seat Information Card (compact desktop card / expandable mobile bottom sheet)
    const inspectedSeat = state.inspectedSeatId
      ? SEAT_BY_ID.get(state.inspectedSeatId) ?? null
      : null;

    if (
      inspectedSeat &&
      state.heroDismissed &&
      state.activeModal === 'none' &&
      state.viewMode !== 'exterior' &&
      state.viewMode !== 'demo'
    ) {
      this.seatPanelEl.style.display = 'block';
      const isSelected = state.selectedSeatIds.includes(inspectedSeat.id);
      const seatPositionType = inspectedSeat.windowAccess
        ? 'Window seat'
        : inspectedSeat.aisleAccess
          ? 'Aisle seat'
          : 'Middle seat';

      this.seatPanelEl.innerHTML = `
        <div class="pia-seat-card ${this.seatPanelCollapsed ? 'is-collapsed' : ''}">
          <div class="pia-seat-card-head">
            <div>
              <div class="pia-seat-number-row">
                <span class="pia-seat-num">${escapeHtml(inspectedSeat.seatNumber)}</span>
                <span class="pia-seat-class">${escapeHtml(inspectedSeat.cabinDisplayName)} · ${escapeHtml(seatPositionType)}</span>
              </div>
              <div class="pia-seat-fee-sub">
                ${
                  inspectedSeat.seatFeePkr === 0
                    ? 'Included in Business fare (Demo)'
                    : `Seat fee: ${escapeHtml(formatCurrency(inspectedSeat.seatFeePkr, state.currency))} (Simulated)`
                }
              </div>
            </div>
            <div class="pia-seat-head-btns">
              <button type="button" class="pia-icon-btn" data-action="toggle-seat-panel" aria-label="${this.seatPanelCollapsed ? 'Expand seat details' : 'Collapse seat details'}">
                ${this.seatPanelCollapsed ? '▴' : '▾'}
              </button>
              <button type="button" class="pia-icon-btn" data-action="close-seat-panel" aria-label="Close seat panel">✕</button>
            </div>
          </div>

          ${
            this.seatPanelCollapsed
              ? ''
              : `
            <div class="pia-seat-specs">
              <span>Pitch ${inspectedSeat.pitchInches}"</span>
              <span aria-hidden="true">·</span>
              <span>Width ${inspectedSeat.widthInches}"</span>
              <span aria-hidden="true">·</span>
              <span>Recline ${inspectedSeat.reclineDegrees}°</span>
            </div>
            <ul class="pia-seat-features">
              <li>${escapeHtml(WINDOW_VIEW_LABELS[inspectedSeat.windowView])}</li>
              <li>${inspectedSeat.extraLegroom ? 'Extra legroom row' : 'Standard ergonomic legroom'}</li>
              <li>Personal seatback entertainment (PIA Studio)</li>
              ${inspectedSeat.accessibilityNote ? `<li>${escapeHtml(inspectedSeat.accessibilityNote)}</li>` : ''}
              ${inspectedSeat.unavailableReason ? `<li class="pia-text-warn">${escapeHtml(inspectedSeat.unavailableReason)}</li>` : ''}
            </ul>

            ${
              state.viewMode === 'seat'
                ? `
              <div class="pia-cabin-controls">
                <div class="pia-ctrl-group">
                  <label class="pia-ctrl-label" for="pia-recline-range">${escapeHtml(t.recline)} <span>${Math.round(state.seatRecline * 100)}%</span></label>
                  <input id="pia-recline-range" type="range" min="0" max="100" value="${Math.round(state.seatRecline * 100)}" data-action="recline-range" />
                </div>
                ${
                  inspectedSeat.windowAccess
                    ? `
                  <div class="pia-ctrl-group">
                    <label class="pia-ctrl-label" for="pia-shade-range">${escapeHtml(t.windowShade)} <span>${Math.round(state.windowShadeClosed * 100)}% closed</span></label>
                    <input id="pia-shade-range" type="range" min="0" max="100" value="${Math.round(state.windowShadeClosed * 100)}" data-action="shade-range" />
                  </div>
                `
                    : ''
                }
                <div class="pia-ctrl-row">
                  <button type="button" class="pia-secondary-btn pia-btn-xs" data-action="toggle-tray">
                    ${state.trayTableOpen ? 'Stow Tray Table' : 'Open Tray Table'}
                  </button>
                  <select class="pia-select-mini" data-action="ife-channel" aria-label="In-flight entertainment channel">
                    ${IFE_CHANNELS.map(
                      (ch) =>
                        `<option value="${ch.id}" ${state.ifeChannel === ch.id ? 'selected' : ''}>IFE: ${ch.label}</option>`,
                    ).join('')}
                  </select>
                </div>
              </div>
            `
                : ''
            }

            ${this.seatFeedbackMsg ? `<div class="pia-seat-feedback">${escapeHtml(this.seatFeedbackMsg)}</div>` : ''}

            <div class="pia-seat-card-footer">
              ${
                state.viewMode !== 'seat'
                  ? `<button type="button" class="pia-secondary-btn pia-btn-sm" data-action="enter-fp-seat">Sit in ${escapeHtml(inspectedSeat.seatNumber)}</button>`
                  : `<button type="button" class="pia-secondary-btn pia-btn-sm" data-action="back-cutaway">Full Cabin View</button>`
              }
              <button
                type="button"
                class="${isSelected ? 'pia-secondary-btn' : 'pia-primary-btn'} pia-btn-sm"
                data-action="toggle-select-seat"
                ${inspectedSeat.status !== 'available' && !isSelected ? 'disabled' : ''}
              >
                ${
                  inspectedSeat.status === 'reserved'
                    ? escapeHtml(t.seatReserved)
                    : inspectedSeat.status === 'unavailable'
                      ? escapeHtml(t.seatUnavailable)
                      : isSelected
                        ? escapeHtml(t.removeSeat)
                        : escapeHtml(t.selectSeat)
                }
              </button>
            </div>
          `
          }
        </div>
      `;
      this.wireSeatPanelEvents(inspectedSeat);
    } else {
      this.seatPanelEl.style.display = 'none';
    }

    // 8. Unified Collapsible Bottom Control Dock
    if (state.heroDismissed && state.activeModal === 'none') {
      this.dockEl.style.display = 'flex';
      const selectedSummary =
        state.selectedSeatIds.length > 0
          ? `${state.selectedSeatIds.join(', ')} · ${formatCurrency(fare.totalPkr, state.currency)}`
          : 'Select a seat';

      this.dockEl.innerHTML = `
        <button type="button" class="pia-dock-toggle" data-action="toggle-dock" aria-expanded="${!state.dockCollapsed}">
          ${state.dockCollapsed ? `▴ ${escapeHtml(t.showControls)}` : `▾ ${escapeHtml(t.hideControls)}`}
        </button>

        <div class="pia-dock-body ${state.dockCollapsed ? 'is-collapsed' : ''}">
          <div class="pia-dock-row">
            <div class="pia-seg-group" role="group" aria-label="Viewing mode">
              <button type="button" class="pia-seg-btn ${state.viewMode === 'exterior' ? 'is-active' : ''}" data-view="exterior">${escapeHtml(t.exterior)}</button>
              <button type="button" class="pia-seg-btn ${state.viewMode === 'cutaway' ? 'is-active' : ''}" data-view="cutaway">${escapeHtml(t.cutaway)}</button>
              <button type="button" class="pia-seg-btn ${state.viewMode === 'cabin' && state.activeCabin === 'business' ? 'is-active' : ''}" data-cabin="business">${escapeHtml(t.business)}</button>
              <button type="button" class="pia-seg-btn ${state.viewMode === 'cabin' && state.activeCabin === 'premium_economy' ? 'is-active' : ''}" data-cabin="premium_economy">${escapeHtml(t.execEconomy)}</button>
              <button type="button" class="pia-seg-btn ${state.viewMode === 'cabin' && state.activeCabin === 'economy' ? 'is-active' : ''}" data-cabin="economy">${escapeHtml(t.economy)}</button>
              <button type="button" class="pia-seg-btn ${state.viewMode === 'seat' ? 'is-active' : ''}" data-view="seat">${escapeHtml(t.seatView)}</button>
            </div>

            <button type="button" class="pia-primary-btn pia-dock-cta" data-action="open-checkout">
              ${escapeHtml(t.confirmSeat)} · ${escapeHtml(selectedSummary)}
            </button>
          </div>

          <div class="pia-dock-row pia-dock-subrow">
            ${
              state.viewMode === 'exterior'
                ? `
              <div class="pia-inline-group" role="group" aria-label="Exterior camera angles">
                ${EXTERIOR_PRESETS.map(
                  (p) =>
                    `<button type="button" class="pia-mini-btn ${state.exteriorPreset === p.id ? 'is-active' : ''}" data-ext-preset="${p.id}">${p.label}</button>`,
                ).join('')}
              </div>
            `
                : `
              <div class="pia-inline-group">
                <button type="button" class="pia-mini-btn" data-quick-seat="2A">Preview 2A (Biz)</button>
                <button type="button" class="pia-mini-btn" data-quick-seat="11A">Preview 11A (Exec)</button>
                <button type="button" class="pia-mini-btn" data-quick-seat="32A">Preview 32A (Wing)</button>
              </div>
            `
            }

            <div class="pia-inline-group">
              <button type="button" class="pia-mini-btn" data-action="open-seatmap">${escapeHtml(t.seatMap2d)}</button>
              <select class="pia-select-mini" data-action="env-preset" aria-label="Sky environment lighting">
                ${ENV_OPTIONS.map(
                  (o) =>
                    `<option value="${o.id}" ${state.environment === o.id ? 'selected' : ''}>Sky: ${o.label}</option>`,
                ).join('')}
              </select>
              <select class="pia-select-mini" data-action="quality" aria-label="Graphics quality">
                <option value="ultra" ${state.quality === 'ultra' ? 'selected' : ''}>Ultra</option>
                <option value="high" ${state.quality === 'high' ? 'selected' : ''}>High</option>
                <option value="performance" ${state.quality === 'performance' ? 'selected' : ''}>Perf</option>
              </select>
              <button type="button" class="pia-mini-btn ${state.audioEnabled ? 'is-active' : ''}" data-action="toggle-audio" aria-label="Toggle cabin ambience audio">
                ${state.audioEnabled ? 'Audio On' : 'Audio Off'}
              </button>
              <button type="button" class="pia-mini-btn" data-action="start-demo">19s Tour</button>
              <button type="button" class="pia-mini-btn" data-action="reset-cam">Reset</button>
              <button type="button" class="pia-mini-btn" data-action="enter-xr">XR</button>
            </div>
          </div>
        </div>
      `;
      this.wireDockEvents();
    } else {
      this.dockEl.style.display = 'none';
    }

    // 9. Modals (Search / 2D Accessible Seat Map / Checkout / Cinematic Boarding Pass)
    this.renderModalIfNeeded(state);
  }

  private wireTopBarEvents(): void {
    this.topBarEl.querySelectorAll('[data-action="open-search"]').forEach((el) =>
      el.addEventListener('click', () => appStore.setActiveModal('search')),
    );
    this.topBarEl
      .querySelector('[data-action="toggle-lang"]')
      ?.addEventListener('click', () => {
        const cur = appStore.getState().language;
        appStore.setLanguage(cur === 'en' ? 'ur' : 'en');
      });
    this.topBarEl
      .querySelector('[data-action="currency"]')
      ?.addEventListener('change', (e) => {
        appStore.setCurrency(
          (e.target as HTMLSelectElement).value as CurrencyCode,
        );
      });
  }

  private wireSeatPanelEvents(seat: SeatMetadata): void {
    this.seatPanelEl
      .querySelector('[data-action="toggle-seat-panel"]')
      ?.addEventListener('click', () => {
        this.seatPanelCollapsed = !this.seatPanelCollapsed;
        this.render(appStore.getState());
      });
    this.seatPanelEl
      .querySelector('[data-action="close-seat-panel"]')
      ?.addEventListener('click', () => {
        appStore.setViewMode('cutaway');
      });
    this.seatPanelEl
      .querySelector('[data-action="enter-fp-seat"]')
      ?.addEventListener('click', () => {
        appStore.inspectSeat(seat.id, true);
      });
    this.seatPanelEl
      .querySelector('[data-action="back-cutaway"]')
      ?.addEventListener('click', () => {
        appStore.setViewMode('cutaway');
      });
    this.seatPanelEl
      .querySelector('[data-action="toggle-select-seat"]')
      ?.addEventListener('click', () => {
        const res = appStore.toggleSelectSeat(seat.id);
        this.seatFeedbackMsg = res.ok ? '' : (res.reason ?? '');
        this.render(appStore.getState());
      });
    this.seatPanelEl
      .querySelector('[data-action="recline-range"]')
      ?.addEventListener('input', (e) => {
        const val = Number((e.target as HTMLInputElement).value) / 100;
        appStore.setSeatRecline(val);
      });
    this.seatPanelEl
      .querySelector('[data-action="shade-range"]')
      ?.addEventListener('input', (e) => {
        const val = Number((e.target as HTMLInputElement).value) / 100;
        appStore.setWindowShadeClosed(val);
      });
    this.seatPanelEl
      .querySelector('[data-action="toggle-tray"]')
      ?.addEventListener('click', () => appStore.toggleTrayTable());
    this.seatPanelEl
      .querySelector('[data-action="ife-channel"]')
      ?.addEventListener('change', (e) => {
        appStore.setIFEChannel(
          (e.target as HTMLSelectElement).value as IFEChannel,
        );
      });
  }

  private wireDockEvents(): void {
    this.dockEl
      .querySelector('[data-action="toggle-dock"]')
      ?.addEventListener('click', () => appStore.toggleDockCollapsed());

    this.dockEl.querySelectorAll('[data-view]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const mode = (btn as HTMLElement).dataset.view as AppState['viewMode'];
        appStore.setViewMode(mode);
      }),
    );

    this.dockEl.querySelectorAll('[data-cabin]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const cabin = (btn as HTMLElement).dataset.cabin as CabinClass;
        appStore.setViewMode('cabin', cabin);
      }),
    );

    this.dockEl.querySelectorAll('[data-ext-preset]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const preset = (btn as HTMLElement).dataset.extPreset as ExteriorPreset;
        appStore.setExteriorPreset(preset);
      }),
    );

    this.dockEl.querySelectorAll('[data-quick-seat]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const seatId = (btn as HTMLElement).dataset.quickSeat!;
        appStore.inspectSeat(seatId, true);
      }),
    );

    this.dockEl
      .querySelector('[data-action="open-seatmap"]')
      ?.addEventListener('click', () => appStore.setActiveModal('seatmap'));
    this.dockEl
      .querySelector('[data-action="open-checkout"]')
      ?.addEventListener('click', () => {
        this.checkoutErrors = [];
        appStore.setActiveModal('checkout');
      });
    this.dockEl
      .querySelector('[data-action="env-preset"]')
      ?.addEventListener('change', (e) => {
        appStore.setEnvironment(
          (e.target as HTMLSelectElement).value as EnvironmentPreset,
        );
      });
    this.dockEl
      .querySelector('[data-action="quality"]')
      ?.addEventListener('change', (e) => {
        appStore.setQuality(
          (e.target as HTMLSelectElement).value as GraphicsQuality,
        );
      });
    this.dockEl
      .querySelector('[data-action="toggle-audio"]')
      ?.addEventListener('click', () => appStore.toggleAudio());
    this.dockEl
      .querySelector('[data-action="start-demo"]')
      ?.addEventListener('click', () => appStore.startCinematicDemo());
    this.dockEl
      .querySelector('[data-action="reset-cam"]')
      ?.addEventListener('click', () => appStore.resetCamera());
    this.dockEl
      .querySelector('[data-action="enter-xr"]')
      ?.addEventListener('click', () => {
        const coreAny = xb.core as unknown as {
          options?: { enableSimulator?: boolean };
          startSimulator?: () => Promise<void>;
        };
        if (coreAny.options) {
          coreAny.options.enableSimulator = true;
        }
        if (typeof coreAny.startSimulator === 'function') {
          void coreAny.startSimulator();
        }
      });
  }

  private renderModalIfNeeded(state: AppState): void {
    if (state.activeModal === 'none') {
      this.modalEl.style.display = 'none';
      this.modalEl.innerHTML = '';
      this.lastModalType = 'none';
      return;
    }

    this.modalEl.style.display = 'flex';

    if (state.activeModal === 'search') {
      const key = JSON.stringify({
        s: state.searchParams,
        c: state.currency,
      });
      if (this.lastModalType === 'search' && this.lastSearchKey === key) return;
      this.lastModalType = 'search';
      this.lastSearchKey = key;
      this.renderSearchModal(state);
      return;
    }

    if (state.activeModal === 'seatmap') {
      const selKey = `${state.selectedSeatIds.join(',')}|${state.activePassengerIndex}|${state.currency}|${this.seatMapCabinFilter}`;
      if (
        this.lastModalType === 'seatmap' &&
        this.lastSeatMapSelectionKey === selKey &&
        this.lastSeatMapFilter === this.seatMapCabinFilter
      ) {
        return;
      }
      this.lastModalType = 'seatmap';
      this.lastSeatMapSelectionKey = selKey;
      this.lastSeatMapFilter = this.seatMapCabinFilter;
      this.renderSeatMapModal(state);
      return;
    }

    if (state.activeModal === 'checkout') {
      // Only full-rebuild checkout modal when switching into it or addons/currency/errors change; preserve input focus!
      if (this.lastModalType !== 'checkout') {
        this.lastModalType = 'checkout';
        this.renderCheckoutModal(state);
      } else {
        this.updateCheckoutSummaryOnly(state);
      }
      return;
    }

    if (state.activeModal === 'boarding_pass') {
      this.lastModalType = 'boarding_pass';
      this.renderBoardingPassModal(state);
    }
  }

  private renderSearchModal(state: AppState): void {
    const sp = state.searchParams;
    const flights = searchDemoFlights(sp.origin, sp.destination);

    this.modalEl.innerHTML = `
      <div class="pia-modal-backdrop" data-action="close-modal"></div>
      <section class="pia-modal-card pia-modal-wide" role="dialog" aria-modal="true" aria-label="Search demonstration flights">
        <div class="pia-modal-head">
          <div>
            <h2>Search PIA Demonstration Flights</h2>
            <p class="pia-muted">Simulated routes & fares for the Boeing 777-300ER 3D booking concept</p>
          </div>
          <button type="button" class="pia-icon-btn" data-action="close-modal" aria-label="Close flight search">✕</button>
        </div>

        <div class="pia-search-grid">
          <div class="pia-field">
            <label for="pia-origin">Departure</label>
            <select id="pia-origin">
              ${AIRPORTS.map(
                (a) =>
                  `<option value="${a.code}" ${sp.origin === a.code ? 'selected' : ''}>${a.city} (${a.code})</option>`,
              ).join('')}
            </select>
          </div>
          <div class="pia-field">
            <label for="pia-dest">Destination</label>
            <select id="pia-dest">
              ${AIRPORTS.map(
                (a) =>
                  `<option value="${a.code}" ${sp.destination === a.code ? 'selected' : ''}>${a.city} (${a.code})</option>`,
              ).join('')}
            </select>
          </div>
          <div class="pia-field">
            <label for="pia-trip">Trip Type</label>
            <select id="pia-trip">
              <option value="one-way" ${sp.tripType === 'one-way' ? 'selected' : ''}>One-way</option>
              <option value="round-trip" ${sp.tripType === 'round-trip' ? 'selected' : ''}>Round-trip</option>
            </select>
          </div>
          <div class="pia-field">
            <label for="pia-dep-date">Departure Date</label>
            <input id="pia-dep-date" type="date" value="${escapeHtml(sp.departureDate)}" />
          </div>
          ${
            sp.tripType === 'round-trip'
              ? `
            <div class="pia-field">
              <label for="pia-ret-date">Return Date</label>
              <input id="pia-ret-date" type="date" value="${escapeHtml(sp.returnDate)}" />
            </div>
          `
              : ''
          }
          <div class="pia-field">
            <label for="pia-adults">Adults</label>
            <select id="pia-adults">
              ${[1, 2, 3, 4]
                .map(
                  (n) =>
                    `<option value="${n}" ${sp.adults === n ? 'selected' : ''}>${n} Adult${n > 1 ? 's' : ''}</option>`,
                )
                .join('')}
            </select>
          </div>
          <div class="pia-field">
            <label for="pia-children">Children</label>
            <select id="pia-children">
              ${[0, 1, 2, 3]
                .map(
                  (n) =>
                    `<option value="${n}" ${sp.children === n ? 'selected' : ''}>${n} Child${n === 1 ? '' : 'ren'}</option>`,
                )
                .join('')}
            </select>
          </div>
          <div class="pia-field">
            <label for="pia-cabin-pref">Cabin</label>
            <select id="pia-cabin-pref">
              <option value="business" ${sp.cabinPreference === 'business' ? 'selected' : ''}>Business Class</option>
              <option value="premium_economy" ${sp.cabinPreference === 'premium_economy' ? 'selected' : ''}>Executive Economy (Concept)</option>
              <option value="economy" ${sp.cabinPreference === 'economy' ? 'selected' : ''}>Economy Class</option>
            </select>
          </div>
        </div>

        <div class="pia-results-header">
          <span>Available Demonstration Flights (${flights.length})</span>
          <span class="pia-muted">Simulated fares · ${escapeHtml(SAMPLE_EXCHANGE_RATES[state.currency].label)}</span>
        </div>

        <div class="pia-flight-list">
          ${flights
            .map(
              (fl) => `
            <article class="pia-flight-row">
              <div class="pia-flight-times">
                <div class="pia-flight-num">${escapeHtml(fl.flightNumber)} · Demo</div>
                <div class="pia-flight-route-big">${escapeHtml(fl.departureTime)} ${escapeHtml(fl.origin)} → ${escapeHtml(fl.arrivalTime)} ${escapeHtml(fl.destination)}</div>
                <div class="pia-muted">${formatDuration(fl.durationMinutes)} · Non-stop · ${escapeHtml(fl.aircraftLabel)}</div>
              </div>
              <div class="pia-flight-price-col">
                <div class="pia-flight-price">${escapeHtml(formatCurrency(fl.baseFaresPkr[sp.cabinPreference], state.currency))}</div>
                <div class="pia-muted">Simulated / adult</div>
                <button type="button" class="pia-primary-btn pia-btn-sm" data-select-flight="${escapeHtml(fl.id)}">
                  Explore Aircraft
                </button>
              </div>
            </article>
          `,
            )
            .join('')}
        </div>
      </section>
    `;

    this.modalEl.querySelectorAll('[data-action="close-modal"]').forEach((el) =>
      el.addEventListener('click', () => appStore.setActiveModal('none')),
    );

    const bindSelect = (id: string, fn: (val: string) => void) => {
      this.modalEl
        .querySelector(`#${id}`)
        ?.addEventListener('change', (e) =>
          fn((e.target as HTMLInputElement | HTMLSelectElement).value),
        );
    };
    bindSelect('pia-origin', (origin) => appStore.updateSearchParams({ origin }));
    bindSelect('pia-dest', (destination) =>
      appStore.updateSearchParams({ destination }),
    );
    bindSelect('pia-trip', (tripType) =>
      appStore.updateSearchParams({
        tripType: tripType as 'one-way' | 'round-trip',
      }),
    );
    bindSelect('pia-dep-date', (departureDate) =>
      appStore.updateSearchParams({ departureDate }),
    );
    bindSelect('pia-ret-date', (returnDate) =>
      appStore.updateSearchParams({ returnDate }),
    );
    bindSelect('pia-adults', (v) =>
      appStore.updateSearchParams({ adults: Number(v) }),
    );
    bindSelect('pia-children', (v) =>
      appStore.updateSearchParams({ children: Number(v) }),
    );
    bindSelect('pia-cabin-pref', (v) =>
      appStore.updateSearchParams({ cabinPreference: v as CabinClass }),
    );

    this.modalEl.querySelectorAll('[data-select-flight]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.selectFlight!;
        const chosen = flights.find((f) => f.id === id);
        if (chosen) appStore.selectFlight(chosen);
      }),
    );
  }

  private renderSeatMapModal(state: AppState): void {
    const seats = PIA_AIRCRAFT_CONFIG.seats.filter(
      (s) =>
        this.seatMapCabinFilter === 'all' ||
        s.cabinClass === this.seatMapCabinFilter,
    );

    // Group seats by row number
    const rowsMap = new Map<number, SeatMetadata[]>();
    for (const s of seats) {
      if (!rowsMap.has(s.row)) rowsMap.set(s.row, []);
      rowsMap.get(s.row)!.push(s);
    }

    const rowEntries = Array.from(rowsMap.entries()).sort((a, b) => a[0] - b[0]);

    this.modalEl.innerHTML = `
      <div class="pia-modal-backdrop" data-action="close-modal"></div>
      <section class="pia-modal-card pia-modal-wide" role="dialog" aria-modal="true" aria-label="Accessible 2D Boeing 777-300ER seat map">
        <div class="pia-modal-head">
          <div>
            <h2>Accessible 2D Seat Map · Boeing 777-300ER (442 Seats)</h2>
            <p class="pia-muted">Synchronized live with the 3D cabin · Click a seat to assign or inspect in first-person 3D</p>
          </div>
          <button type="button" class="pia-icon-btn" data-action="close-modal" aria-label="Close seat map">✕</button>
        </div>

        <div class="pia-seatmap-toolbar">
          <div class="pia-seg-group" role="group" aria-label="Filter cabin class">
            <button type="button" class="pia-seg-btn ${this.seatMapCabinFilter === 'all' ? 'is-active' : ''}" data-filter="all">All (442)</button>
            <button type="button" class="pia-seg-btn ${this.seatMapCabinFilter === 'business' ? 'is-active' : ''}" data-filter="business">Business (18)</button>
            <button type="button" class="pia-seg-btn ${this.seatMapCabinFilter === 'premium_economy' ? 'is-active' : ''}" data-filter="premium_economy">Exec Eco (40)</button>
            <button type="button" class="pia-seg-btn ${this.seatMapCabinFilter === 'economy' ? 'is-active' : ''}" data-filter="economy">Economy (384)</button>
          </div>

          <div class="pia-pax-pills">
            ${state.passengers
              .map(
                (p, idx) => `
              <button type="button" class="pia-mini-btn ${state.activePassengerIndex === idx ? 'is-active' : ''}" data-pax-idx="${idx}">
                Pax ${idx + 1}: ${escapeHtml(p.seatId ?? 'Unassigned')}
              </button>
            `,
              )
              .join('')}
          </div>
        </div>

        <div class="pia-seatmap-legend">
          <span><i class="swatch sw-avail"></i> Available</span>
          <span><i class="swatch sw-selected"></i> Selected (Gold)</span>
          <span><i class="swatch sw-res"></i> Reserved (Demo)</span>
          <span><i class="swatch sw-unavail"></i> Unavailable</span>
        </div>

        <div class="pia-seatmap-scroll">
          ${rowEntries
            .map(([rowNum, rowSeats]) => {
              const first = rowSeats[0];
              const left = rowSeats.filter((s) => s.side === 'left');
              const center = rowSeats.filter((s) => s.side === 'center');
              const right = rowSeats.filter((s) => s.side === 'right');

              const renderGroup = (group: SeatMetadata[]) =>
                group
                  .map((s) => {
                    const isSel = state.selectedSeatIds.includes(s.id);
                    const cls = isSel
                      ? 'is-selected'
                      : s.status === 'reserved'
                        ? 'is-reserved'
                        : s.status === 'unavailable'
                          ? 'is-unavailable'
                          : 'is-available';
                    return `<button type="button" class="pia-sm-seat ${cls}" data-sm-seat="${s.id}" ${s.status !== 'available' && !isSel ? 'disabled' : ''} title="${s.seatNumber} · ${s.cabinDisplayName} · ${formatCurrency(s.seatFeePkr, state.currency)}">${s.column}</button>`;
                  })
                  .join('');

              return `
                <div class="pia-sm-row ${first.exitRow ? 'is-exit' : ''}">
                  <span class="pia-sm-rownum">${rowNum}${first.exitRow ? ' ★' : ''}</span>
                  <div class="pia-sm-block">${renderGroup(left)}</div>
                  <div class="pia-sm-aisle"></div>
                  <div class="pia-sm-block">${renderGroup(center)}</div>
                  <div class="pia-sm-aisle"></div>
                  <div class="pia-sm-block">${renderGroup(right)}</div>
                  <button type="button" class="pia-sm-3d-btn" data-sm-preview="${first.id}" aria-label="Preview row ${rowNum} in 3D">3D</button>
                </div>
              `;
            })
            .join('')}
        </div>

        <div class="pia-modal-foot">
          <span class="pia-muted">Selected: ${state.selectedSeatIds.length > 0 ? escapeHtml(state.selectedSeatIds.join(', ')) : 'None'}</span>
          <div class="pia-inline-group">
            <button type="button" class="pia-secondary-btn pia-btn-sm" data-action="close-modal">Return to 3D</button>
            <button type="button" class="pia-primary-btn pia-btn-sm" data-action="go-checkout">Proceed to Booking</button>
          </div>
        </div>
      </section>
    `;

    this.modalEl.querySelectorAll('[data-action="close-modal"]').forEach((el) =>
      el.addEventListener('click', () => appStore.setActiveModal('none')),
    );
    this.modalEl
      .querySelector('[data-action="go-checkout"]')
      ?.addEventListener('click', () => {
        this.checkoutErrors = [];
        appStore.setActiveModal('checkout');
      });
    this.modalEl.querySelectorAll('[data-filter]').forEach((btn) =>
      btn.addEventListener('click', () => {
        this.seatMapCabinFilter = (btn as HTMLElement).dataset.filter as
          | CabinClass
          | 'all';
        this.renderModalIfNeeded(appStore.getState());
      }),
    );
    this.modalEl.querySelectorAll('[data-pax-idx]').forEach((btn) =>
      btn.addEventListener('click', () => {
        appStore.setActivePassengerIndex(
          Number((btn as HTMLElement).dataset.paxIdx),
        );
      }),
    );
    this.modalEl.querySelectorAll('[data-sm-seat]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.smSeat!;
        appStore.toggleSelectSeat(id);
      }),
    );
    this.modalEl.querySelectorAll('[data-sm-preview]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.smPreview!;
        appStore.inspectSeat(id, true, true);
      }),
    );
  }

  private renderCheckoutModal(state: AppState): void {
    const fare = appStore.getCurrentFare();

    this.modalEl.innerHTML = `
      <div class="pia-modal-backdrop" data-action="close-modal"></div>
      <section class="pia-modal-card pia-modal-wide" role="dialog" aria-modal="true" aria-label="Demonstration reservation checkout">
        <div class="pia-modal-head">
          <div>
            <h2>Demonstration Booking Summary</h2>
            <p class="pia-muted">${escapeHtml(state.selectedFlight.flightNumber)} · ${escapeHtml(state.selectedFlight.origin)} → ${escapeHtml(state.selectedFlight.destination)} · ${escapeHtml(state.searchParams.departureDate)}</p>
          </div>
          <button type="button" class="pia-icon-btn" data-action="close-modal" aria-label="Close checkout">✕</button>
        </div>

        <div class="pia-checkout-grid">
          <div class="pia-checkout-form">
            <div class="pia-notice-box">
              <strong>Simulation Notice:</strong> Do not enter real passport numbers, CNIC details, or payment cards. This demonstration collects only a display name and email for your preview boarding pass.
            </div>

            ${state.passengers
              .map(
                (p, idx) => `
              <div class="pia-pax-block">
                <div class="pia-pax-block-head">
                  <span>Passenger ${idx + 1} (${p.type === 'adult' ? 'Adult' : 'Child'})</span>
                  <span class="pia-gold-text">Seat: ${escapeHtml(p.seatId ?? 'Not selected')}</span>
                </div>
                <div class="pia-field-row">
                  <div class="pia-field">
                    <label for="pia-pax-name-${idx}">Full Name (Demo)</label>
                    <input id="pia-pax-name-${idx}" type="text" placeholder="e.g. Ayesha Siddiqui" value="${escapeHtml(p.fullName)}" data-pax-name="${idx}" />
                  </div>
                  ${
                    idx === 0
                      ? `
                    <div class="pia-field">
                      <label for="pia-pax-email-${idx}">Email (Demo)</label>
                      <input id="pia-pax-email-${idx}" type="email" placeholder="name@example.com" value="${escapeHtml(p.email)}" data-pax-email="${idx}" />
                    </div>
                  `
                      : ''
                  }
                </div>
              </div>
            `,
              )
              .join('')}

            <div class="pia-addons-block">
              <div class="pia-section-label">Optional Demonstration Services</div>
              <label class="pia-check-row">
                <input type="checkbox" data-addon="extraBaggage" ${state.addons.extraBaggage ? 'checked' : ''} />
                <span>Extra 23kg Checked Bag (+${escapeHtml(formatCurrency(ADDON_FEES_PKR.extraBaggage, state.currency))} / pax)</span>
              </label>
              <label class="pia-check-row">
                <input type="checkbox" data-addon="priorityBoarding" ${state.addons.priorityBoarding ? 'checked' : ''} />
                <span>Priority Boarding Lane (+${escapeHtml(formatCurrency(ADDON_FEES_PKR.priorityBoarding, state.currency))} / pax)</span>
              </label>
              <label class="pia-check-row">
                <input type="checkbox" data-addon="loungeAccessConcept" ${state.addons.loungeAccessConcept ? 'checked' : ''} />
                <span>CIP Lounge Access — Concept (+${escapeHtml(formatCurrency(ADDON_FEES_PKR.loungeAccessConcept, state.currency))} / pax)</span>
              </label>
            </div>

            <div id="pia-checkout-errors" class="pia-error-list" role="alert">
              ${this.checkoutErrors.map((err) => `<div>• ${escapeHtml(err)}</div>`).join('')}
            </div>
          </div>

          <div class="pia-fare-card" id="pia-fare-summary">
            ${this.buildFareSummaryHtml(state, fare)}
          </div>
        </div>

        <div class="pia-modal-foot">
          <button type="button" class="pia-secondary-btn pia-btn-sm" data-action="open-seatmap">Change Seats</button>
          <button type="button" class="pia-primary-btn" data-action="confirm-booking">
            Confirm Demonstration Booking
          </button>
        </div>
      </section>
    `;

    this.modalEl.querySelectorAll('[data-action="close-modal"]').forEach((el) =>
      el.addEventListener('click', () => appStore.setActiveModal('none')),
    );
    this.modalEl
      .querySelector('[data-action="open-seatmap"]')
      ?.addEventListener('click', () => appStore.setActiveModal('seatmap'));

    this.modalEl.querySelectorAll('[data-pax-name]').forEach((inp) =>
      inp.addEventListener('input', (e) => {
        const idx = Number((inp as HTMLElement).dataset.paxName);
        appStore.updatePassenger(idx, {
          fullName: (e.target as HTMLInputElement).value,
        });
      }),
    );

    this.modalEl.querySelectorAll('[data-pax-email]').forEach((inp) =>
      inp.addEventListener('input', (e) => {
        const idx = Number((inp as HTMLElement).dataset.paxEmail);
        appStore.updatePassenger(idx, {
          email: (e.target as HTMLInputElement).value,
        });
      }),
    );

    this.modalEl.querySelectorAll('[data-addon]').forEach((cb) =>
      cb.addEventListener('change', (e) => {
        const key = (cb as HTMLElement).dataset
          .addon as keyof AppState['addons'];
        appStore.updateAddon(key, (e.target as HTMLInputElement).checked);
      }),
    );

    this.modalEl
      .querySelector('[data-action="confirm-booking"]')
      ?.addEventListener('click', async () => {
        const result = await appStore.confirmDemoBooking();
        if (!result.ok) {
          this.checkoutErrors = result.errors;
          const errEl = this.modalEl.querySelector('#pia-checkout-errors');
          if (errEl) {
            errEl.innerHTML = this.checkoutErrors
              .map((err) => `<div>• ${escapeHtml(err)}</div>`)
              .join('');
          }
        }
      });
  }

  private buildFareSummaryHtml(
    state: AppState,
    fare: ReturnType<typeof appStore.getCurrentFare>,
  ): string {
    return `
      <h3>Simulated Fare Breakdown</h3>
      <div class="pia-fare-row"><span>Base Fare (${fare.passengerCount} pax)</span><span>${escapeHtml(formatCurrency(fare.baseFarePkr, state.currency))}</span></div>
      <div class="pia-fare-row"><span>Seat Selection Fees</span><span>${escapeHtml(formatCurrency(fare.seatFeesPkr, state.currency))}</span></div>
      <div class="pia-fare-row"><span>Optional Demo Services</span><span>${escapeHtml(formatCurrency(fare.addonsPkr, state.currency))}</span></div>
      <div class="pia-fare-row"><span>Estimated Aviation Taxes</span><span>${escapeHtml(formatCurrency(fare.taxesPkr, state.currency))}</span></div>
      <div class="pia-fare-total">
        <span>Total (Simulated)</span>
        <span>${escapeHtml(formatCurrency(fare.totalPkr, state.currency))}</span>
      </div>
      <p class="pia-muted pia-fare-note">${escapeHtml(SAMPLE_EXCHANGE_RATES[state.currency].label)} · Demonstration quote only</p>
    `;
  }

  private updateCheckoutSummaryOnly(state: AppState): void {
    const summaryEl = this.modalEl.querySelector('#pia-fare-summary');
    if (summaryEl) {
      summaryEl.innerHTML = this.buildFareSummaryHtml(
        state,
        appStore.getCurrentFare(),
      );
    }
  }

  private renderBoardingPassModal(state: AppState): void {
    const booking = state.latestBooking;
    if (!booking) return;
    const t = TRANSLATIONS[state.language];
    const origin = AIRPORT_BY_CODE.get(booking.flight.origin);
    const dest = AIRPORT_BY_CODE.get(booking.flight.destination);

    this.modalEl.innerHTML = `
      <div class="pia-bp-scrim" data-action="close-modal"></div>
      <section class="pia-bp-container" role="dialog" aria-modal="true" aria-label="Demonstration boarding pass preview">
        <div class="pia-bp-card">
          <div class="pia-bp-watermark" aria-hidden="true">${escapeHtml(t.demoWatermark)}</div>

          <div class="pia-bp-header">
            <div class="pia-bp-brand">
              <span class="pia-flag-mark" aria-hidden="true"><span class="pia-flag-hoist"></span><span class="pia-flag-green"></span></span>
              <div>
                <div class="pia-bp-airline">PAKISTAN INTERNATIONAL AIRLINES</div>
                <div class="pia-bp-sub">PIA 3D Concept · ${escapeHtml(booking.flight.aircraftLabel)}</div>
              </div>
            </div>
            <div class="pia-bp-demo-tag">${escapeHtml(t.demoWatermark)}</div>
          </div>

          <div class="pia-bp-body">
            <div class="pia-bp-route">
              <div>
                <div class="pia-bp-iata">${escapeHtml(booking.flight.origin)}</div>
                <div class="pia-bp-city">${escapeHtml(origin?.city ?? booking.flight.origin)}</div>
              </div>
              <div class="pia-bp-flight-mid">
                <div class="pia-bp-arrow">─── ✈ ───</div>
                <div class="pia-bp-dur">${formatDuration(booking.flight.durationMinutes)} · Non-stop</div>
              </div>
              <div style="text-align:right">
                <div class="pia-bp-iata">${escapeHtml(booking.flight.destination)}</div>
                <div class="pia-bp-city">${escapeHtml(dest?.city ?? booking.flight.destination)}</div>
              </div>
            </div>

            <div class="pia-bp-grid">
              <div>
                <span class="pia-bp-label">Passenger(s)</span>
                <strong class="pia-bp-val">${escapeHtml(booking.passengers.map((p) => p.fullName).join(', '))}</strong>
              </div>
              <div>
                <span class="pia-bp-label">Flight (Demo)</span>
                <strong class="pia-bp-val pia-mono">${escapeHtml(booking.flight.flightNumber)}</strong>
              </div>
              <div>
                <span class="pia-bp-label">Departure Date</span>
                <strong class="pia-bp-val pia-mono">${escapeHtml(booking.departureDate)}</strong>
              </div>
              <div>
                <span class="pia-bp-label">Seat(s)</span>
                <strong class="pia-bp-val pia-mono pia-bp-seat-gold">${escapeHtml(booking.passengers.map((p) => p.seatId ?? '—').join(', '))}</strong>
              </div>
              <div>
                <span class="pia-bp-label">Cabin Class</span>
                <strong class="pia-bp-val">${escapeHtml(booking.cabinClass.replace('_', ' '))}</strong>
              </div>
              <div>
                <span class="pia-bp-label">Demo Reference</span>
                <strong class="pia-bp-val pia-mono">${escapeHtml(booking.reference)}</strong>
              </div>
            </div>
          </div>

          <div class="pia-bp-footer">
            <span>${escapeHtml(t.demoWatermark)} · Simulated Total: ${escapeHtml(formatCurrency(booking.fare.totalPkr, booking.currency))}</span>
            <span>No operational airline ticket or scannable barcode issued</span>
          </div>
        </div>

        <div class="pia-bp-actions">
          <button type="button" class="pia-primary-btn pia-btn-sm" data-action="download-bp">Download Preview</button>
          <button type="button" class="pia-secondary-btn pia-btn-sm" data-action="print-bp">Print Preview</button>
          <button type="button" class="pia-secondary-btn pia-btn-sm" data-action="return-aircraft">Return to Aircraft</button>
          <button type="button" class="pia-secondary-btn pia-btn-sm" data-action="modify-seat">Modify Seat</button>
          <button type="button" class="pia-ghost-btn pia-btn-sm" data-action="new-res">New Reservation</button>
        </div>
      </section>
    `;

    this.modalEl
      .querySelector('[data-action="download-bp"]')
      ?.addEventListener('click', () => downloadBoardingPassPreview(booking));
    this.modalEl
      .querySelector('[data-action="print-bp"]')
      ?.addEventListener('click', () => window.print());
    this.modalEl
      .querySelector('[data-action="return-aircraft"]')
      ?.addEventListener('click', () => appStore.setActiveModal('none'));
    this.modalEl
      .querySelector('[data-action="modify-seat"]')
      ?.addEventListener('click', () => appStore.setActiveModal('seatmap'));
    this.modalEl
      .querySelector('[data-action="new-res"]')
      ?.addEventListener('click', () => appStore.startNewReservation());
    this.modalEl
      .querySelector('[data-action="close-modal"]')
      ?.addEventListener('click', () => appStore.setActiveModal('none'));
  }

  dispose(): void {
    this.unsub();
  }
}
