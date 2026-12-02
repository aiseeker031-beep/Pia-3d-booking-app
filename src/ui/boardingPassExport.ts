import type { DemoBookingRecord } from '../types';
import { AIRPORT_BY_CODE } from '../data/flightData';
import { formatCurrency } from '../booking/pricing';

/**
 * Renders a crisp high-resolution PNG preview of the PIA Demonstration Boarding Pass
 * (explicitly watermarked DEMO — NOT VALID FOR TRAVEL, with zero operational airline barcodes).
 */
export function downloadBoardingPassPreview(booking: DemoBookingRecord): void {
  const W = 1200;
  const H = 560;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Warm ivory card base
  ctx.fillStyle = '#F6F5EF';
  ctx.fillRect(0, 0, W, H);

  // Deep Pakistan green header band
  ctx.fillStyle = '#00452B';
  ctx.fillRect(0, 0, W, 112);

  // Champagne gold hairline accent
  ctx.fillStyle = '#C6A76A';
  ctx.fillRect(0, 112, W, 6);

  // Header brand text
  ctx.fillStyle = '#F6F5EF';
  ctx.font = '700 32px Archivo, Arial, sans-serif';
  ctx.fillText('PIA 3D · PAKISTAN INTERNATIONAL AIRLINES', 42, 58);
  ctx.fillStyle = '#DFC48A';
  ctx.font = '500 16px Manrope, Arial, sans-serif';
  ctx.fillText('UNOFFICIAL DESIGN CONCEPT · GREAT PEOPLE TO FLY WITH', 42, 88);

  // Right stub divider
  ctx.strokeStyle = '#C6A76A';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(860, 120);
  ctx.lineTo(860, H - 20);
  ctx.stroke();
  ctx.setLineDash([]);

  // Route display
  const origin = AIRPORT_BY_CODE.get(booking.flight.origin);
  const dest = AIRPORT_BY_CODE.get(booking.flight.destination);

  ctx.fillStyle = '#00452B';
  ctx.font = '700 64px Archivo, Arial, sans-serif';
  ctx.fillText(booking.flight.origin, 42, 224);
  ctx.fillText(booking.flight.destination, 330, 224);

  ctx.fillStyle = '#C6A76A';
  ctx.font = '600 38px Archivo, Arial, sans-serif';
  ctx.fillText('→', 228, 218);

  ctx.fillStyle = '#53625C';
  ctx.font = '500 18px Manrope, Arial, sans-serif';
  ctx.fillText(origin?.city ?? booking.flight.origin, 42, 254);
  ctx.fillText(dest?.city ?? booking.flight.destination, 330, 254);

  // Passenger & Flight metadata grid
  const fields: Array<[string, string, number, number]> = [
    [
      'PASSENGER',
      booking.passengers.map((p) => p.fullName).join(', '),
      42,
      334,
    ],
    ['FLIGHT (DEMO)', booking.flight.flightNumber, 42, 424],
    ['DATE', booking.departureDate, 240, 424],
    ['AIRCRAFT', booking.flight.aircraftLabel, 440, 424],
    [
      'SEAT(S)',
      booking.passengers.map((p) => p.seatId ?? '—').join(', '),
      900,
      210,
    ],
    ['CABIN', booking.cabinClass.replace('_', ' ').toUpperCase(), 900, 300],
    ['DEMO REF', booking.reference, 900, 390],
    [
      'SIMULATED TOTAL',
      formatCurrency(booking.fare.totalPkr, booking.currency),
      900,
      475,
    ],
  ];

  for (const [label, val, x, y] of fields) {
    ctx.fillStyle = '#73817B';
    ctx.font = '600 13px Manrope, Arial, sans-serif';
    ctx.fillText(label, x, y - 24);
    ctx.fillStyle = '#101916';
    ctx.font = '700 24px "JetBrains Mono", monospace';
    ctx.fillText(val, x, y);
  }

  // Prominent DEMO — NOT VALID FOR TRAVEL watermark
  ctx.save();
  ctx.translate(W / 2, H / 2 + 40);
  ctx.rotate(-0.18);
  ctx.fillStyle = 'rgba(180, 38, 38, 0.14)';
  ctx.font = '700 62px Archivo, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('DEMO — NOT VALID FOR TRAVEL', 0, 0);
  ctx.restore();

  // Footer disclaimer strip
  ctx.fillStyle = '#E8E5DA';
  ctx.fillRect(0, H - 44, W, 44);
  ctx.fillStyle = '#53625C';
  ctx.font = '600 14px Manrope, Arial, sans-serif';
  ctx.fillText(
    'DEMO — NOT VALID FOR TRAVEL · SIMULATED PREVIEW ONLY · NO OPERATIONAL AIRLINE TICKET OR BARCODE ISSUED',
    42,
    H - 17,
  );

  const link = document.createElement('a');
  link.download = `PIA-3D-Demo-Boarding-Pass-${booking.reference}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
