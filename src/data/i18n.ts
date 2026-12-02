import type { LanguageCode } from '../types';

export interface Translations {
  brandTitle: string;
  tagline: string;
  conceptNotice: string;
  heroTitle: string;
  heroSubtitle: string;
  exploreAircraft: string;
  watchDemo: string;
  searchFlights: string;
  exterior: string;
  cutaway: string;
  business: string;
  execEconomy: string;
  economy: string;
  seatView: string;
  seatMap2d: string;
  confirmSeat: string;
  selectSeat: string;
  removeSeat: string;
  seatReserved: string;
  seatUnavailable: string;
  windowShade: string;
  recline: string;
  trayTable: string;
  ifeChannel: string;
  hideControls: string;
  showControls: string;
  demoWatermark: string;
}

export const TRANSLATIONS: Record<LanguageCode, Translations> = {
  en: {
    brandTitle: 'PIA 3D',
    tagline: 'Great People to Fly With',
    conceptNotice: 'Unofficial PIA Design Concept · Simulated Demonstration Data',
    heroTitle: 'Your journey begins here.',
    heroSubtitle:
      'Step aboard a Pakistan International Airlines Boeing 777-300ER in interactive 3D before you choose your seat.',
    exploreAircraft: 'Explore your aircraft',
    watchDemo: '19s Cinematic Tour',
    searchFlights: 'Search Flights',
    exterior: 'Exterior',
    cutaway: 'Cutaway',
    business: 'Business',
    execEconomy: 'Exec Economy',
    economy: 'Economy',
    seatView: 'Seat View',
    seatMap2d: '2D Map',
    confirmSeat: 'Confirm Booking',
    selectSeat: 'Select This Seat',
    removeSeat: 'Release Seat',
    seatReserved: 'Reserved (Demo)',
    seatUnavailable: 'Unavailable',
    windowShade: 'Window Shade',
    recline: 'Seat Recline',
    trayTable: 'Tray Table',
    ifeChannel: 'IFE Screen',
    hideControls: 'Hide Controls',
    showControls: 'Show Controls',
    demoWatermark: 'DEMO — NOT VALID FOR TRAVEL',
  },
  ur: {
    brandTitle: 'پی آئی اے 3D',
    tagline: 'باکمال لوگ لاجواب سروس',
    conceptNotice: 'غیر سرکاری ڈیزائن کانسیپٹ · نمائشی ڈیٹا',
    heroTitle: 'آپ کا سفر یہاں سے شروع ہوتا ہے۔',
    heroSubtitle:
      'نشست منتخب کرنے سے پہلے پاکستان انٹرنیشنل ایئرلائنز کے بوئنگ 777-300ER کا 3D تجربہ کریں۔',
    exploreAircraft: 'طیارہ دیکھیں',
    watchDemo: 'سنیما ٹور',
    searchFlights: 'پرواز تلاش کریں',
    exterior: 'بیرونی منظر',
    cutaway: 'اندرونی خاکہ',
    business: 'بزنس کلاس',
    execEconomy: 'ایگزیکٹو اکانومی',
    economy: 'اکانومی کلاس',
    seatView: 'نشست کا منظر',
    seatMap2d: '2D نقشہ',
    confirmSeat: 'بکنگ مکمل کریں',
    selectSeat: 'یہ نشست منتخب کریں',
    removeSeat: 'نشست ختم کریں',
    seatReserved: 'پہلے سے بُک',
    seatUnavailable: 'دستیاب نہیں',
    windowShade: 'کھڑکی کا پردہ',
    recline: 'نشست جھکاؤ',
    trayTable: 'ٹرے ٹیبل',
    ifeChannel: 'اسکرین چینل',
    hideControls: 'کنٹرول چھپائیں',
    showControls: 'کنٹرول دکھائیں',
    demoWatermark: 'ڈیمو — سفر کے لیے قابلِ استعمال نہیں',
  },
};
