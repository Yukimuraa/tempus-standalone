import type { PhilippineHolidaySuggestion } from '../types/calendar';

/**
 * Computes the last Monday of August for a given year (National Heroes Day in PH).
 */
function getLastMondayOfAugust(year: number): string {
  const lastDay = new Date(year, 7, 31); // Aug 31
  const dow = lastDay.getDay(); // 0 = Sun, 1 = Mon, ...
  const offset = (dow + 6) % 7;
  const day = 31 - offset;
  return `${year}-08-${String(day).padStart(2, '0')}`;
}

/**
 * Returns maintainable local Philippine holiday suggestions for a given year.
 * Fixed statutory dates are marked `isProvisional: false` only for historical/established
 * statutory patterns, while proclamation-dependent or future-year dates are clearly marked
 * `isProvisional: true` so users review and confirm them manually.
 * Never automatically inserted into the workspace calendar.
 */
export function getPhilippineHolidaySuggestions(year: number): PhilippineHolidaySuggestion[] {
  const isFutureOrUnverified = year >= 2027;
  const y = String(year);

  return [
    {
      date: `${y}-01-01`,
      name: "New Year's Day",
      category: 'regular_holiday',
      isProvisional: isFutureOrUnverified,
    },
    {
      date: `${y}-02-25`,
      name: 'EDSA People Power Revolution Anniversary',
      category: 'special_non_working',
      isProvisional: true,
      note: 'Verify annual Malacañang proclamation.',
    },
    {
      date: `${y}-04-09`,
      name: 'Araw ng Kagitingan (Day of Valor)',
      category: 'regular_holiday',
      isProvisional: isFutureOrUnverified,
    },
    {
      date: `${y}-05-01`,
      name: 'Labor Day',
      category: 'regular_holiday',
      isProvisional: isFutureOrUnverified,
    },
    {
      date: `${y}-06-12`,
      name: 'Independence Day',
      category: 'regular_holiday',
      isProvisional: isFutureOrUnverified,
    },
    {
      date: `${y}-08-21`,
      name: 'Ninoy Aquino Day',
      category: 'special_non_working',
      isProvisional: true,
      note: 'Subject to annual proclamation / holiday economics.',
    },
    {
      date: getLastMondayOfAugust(year),
      name: 'National Heroes Day',
      category: 'regular_holiday',
      isProvisional: isFutureOrUnverified,
    },
    {
      date: `${y}-11-01`,
      name: "All Saints' Day",
      category: 'special_non_working',
      isProvisional: isFutureOrUnverified,
    },
    {
      date: `${y}-11-02`,
      name: "All Souls' Day",
      category: 'special_non_working',
      isProvisional: true,
      note: 'Verify annual proclamation.',
    },
    {
      date: `${y}-11-30`,
      name: 'Bonifacio Day',
      category: 'regular_holiday',
      isProvisional: isFutureOrUnverified,
    },
    {
      date: `${y}-12-08`,
      name: 'Feast of the Immaculate Conception',
      category: 'special_non_working',
      isProvisional: isFutureOrUnverified,
    },
    {
      date: `${y}-12-24`,
      name: 'Christmas Eve',
      category: 'special_non_working',
      isProvisional: true,
      note: 'Verify annual proclamation.',
    },
    {
      date: `${y}-12-25`,
      name: 'Christmas Day',
      category: 'regular_holiday',
      isProvisional: isFutureOrUnverified,
    },
    {
      date: `${y}-12-30`,
      name: 'Rizal Day',
      category: 'regular_holiday',
      isProvisional: isFutureOrUnverified,
    },
    {
      date: `${y}-12-31`,
      name: 'Last Day of the Year',
      category: 'special_non_working',
      isProvisional: true,
      note: 'Verify annual proclamation.',
    },
  ];
}
