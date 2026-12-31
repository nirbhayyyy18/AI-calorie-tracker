import { describe, expect, it } from 'vitest';
import { addDays, calculateAgeYears, isValidDateString, toLocalDateString } from '../src/lib/date.js';

describe('timezone and calendar date helpers', () => {
  it('converts UTC timestamp crossing midnight in Asia/Kolkata correctly', () => {
    // 2026-12-30T20:00:00Z is 2026-12-31 01:30 IST
    const utcDate = new Date('2026-12-30T20:00:00.000Z');
    expect(toLocalDateString(utcDate, 'UTC')).toBe('2026-12-30');
    expect(toLocalDateString(utcDate, 'Asia/Kolkata')).toBe('2026-12-31');
  });

  it('validates real calendar dates and adds days across month boundary', () => {
    expect(isValidDateString('2026-02-28')).toBe(true);
    expect(isValidDateString('2026-02-30')).toBe(false);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('calculates age accurately relative to asOf date', () => {
    expect(calculateAgeYears('2000-06-15', new Date('2026-06-14T12:00:00Z'))).toBe(25);
    expect(calculateAgeYears('2000-06-15', new Date('2026-06-15T12:00:00Z'))).toBe(26);
  });
});
