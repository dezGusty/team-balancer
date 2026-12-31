import { GameEventData } from '../history/data-access/create-game-request.model';

export const ROMANIAN_DAY_INITIALS: { [dayOfWeek: number]: string } = {
  0: 'D', // Duminică
  1: 'L', // Luni
  2: 'M', // Marți
  3: 'M', // Miercuri
  4: 'J', // Joi
  5: 'V', // Vineri
  6: 'S', // Sâmbătă
};

export const ROMANIAN_DAY_NAMES: { [dayOfWeek: number]: string } = {
  0: 'duminică',
  1: 'luni',
  2: 'marți',
  3: 'miercuri',
  4: 'joi',
  5: 'vineri',
  6: 'sâmbătă',
};

export const ROMANIAN_MONTHS: string[] = [
  'ian', // Ianuarie
  'feb', // Februarie
  'mar', // Martie
  'apr', // Aprilie
  'mai', // Mai
  'iun', // Iunie
  'iul', // Iulie
  'aug', // August
  'sep', // Septembrie
  'oct', // Octombrie
  'nov', // Noiembrie
  'dec', // Decembrie
];

/**
 * Parses a YYYY-MM-DD date string into year, 0-based month, and day components safely without timezone shift.
 */
export function parseDateComponents(dateStr: string): { year: number; month: number; day: number; dayOfWeek: number } {
  const parts = dateStr.split('-').map(Number);
  const year = parts[0] || 1970;
  const month = (parts[1] || 1) - 1; // 0-based
  const day = parts[2] || 1;
  const dateObj = new Date(year, month, day);
  return { year, month, day, dayOfWeek: dateObj.getDay() };
}

/**
 * Formats date groups for the email subject.
 * E.g.
 * - Same month: "oct 06,08"
 * - Different months: "sep 29,oct 01"
 */
export function formatEventsDatePart(dates: { month: number; day: number }[]): string {
  if (dates.length === 0) return '';
  let result = '';
  let prevMonth = -1;

  dates.forEach((d, idx) => {
    const monthName = ROMANIAN_MONTHS[d.month] ?? '';
    const dayStr = String(d.day).padStart(2, '0');

    if (idx === 0) {
      result = `${monthName} ${dayStr}`;
    } else if (d.month === prevMonth) {
      result += `,${dayStr}`;
    } else {
      result += `,${monthName} ${dayStr}`;
    }
    prevMonth = d.month;
  });

  return result;
}

/**
 * Formats the player count for a match, distinguishing any reserves with a '+' sign.
 * E.g.
 * - 8 players, 0 reserves: "8"
 * - 8 players (7 regular, 1 reserve): "7+1"
 * - 9 players (7 regular, 2 reserves): "7+2"
 * - 3 players (0 regular, 3 reserves): "0+3"
 */
export function formatPlayerCount(players?: { reserve?: boolean }[]): string {
  const list = players ?? [];
  const reserveCount = list.filter(p => Boolean(p.reserve)).length;
  const regularCount = list.length - reserveCount;
  return reserveCount > 0 ? `${regularCount}+${reserveCount}` : `${regularCount}`;
}

/**
 * Generates the email subject for a list of active matches.
 * Format: [fotbal] ⚽ M,J oct 06,08- 8, 5
 * With reserves: [fotbal] ⚽ M,J oct 06,08- 7+1, 5
 */
export function generateEmailSubjectForMatches(matches: GameEventData[]): string {
  const localMatches = matches.filter(m => !m.inactive);
  if (localMatches.length === 0) {
    return '[fotbal] ⚽ Update';
  }

  const parsedEvents = localMatches.map(m => {
    const comp = parseDateComponents(m.matchDate);
    return {
      match: m,
      comp,
      initial: ROMANIAN_DAY_INITIALS[comp.dayOfWeek] ?? '',
      playerCount: formatPlayerCount(m.registeredPlayers)
    };
  });

  const daysPart = parsedEvents.map(e => e.initial).join(',');
  const datesPart = formatEventsDatePart(parsedEvents.map(e => ({ month: e.comp.month, day: e.comp.day })));
  const countsPart = parsedEvents.map(e => e.playerCount).join(', ');

  return `[fotbal] ⚽ ${daysPart} ${datesPart}- ${countsPart}`;
}

/**
 * Generates the email subject for a single match's teams listing.
 * Format: [fotbal] ⚽ marți dec 22 - echipe
 */
export function generateTeamsEmailSubjectForDate(dateStr: string): string {
  const normalizedDate = dateStr.substring(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalizedDate)) {
    return '[fotbal] ⚽ echipe';
  }

  const comp = parseDateComponents(normalizedDate);
  const dayName = ROMANIAN_DAY_NAMES[comp.dayOfWeek] ?? '';
  const monthName = ROMANIAN_MONTHS[comp.month] ?? '';

  return `[fotbal] ⚽ ${dayName} ${monthName} ${comp.day} - echipe`;
}
