import { describe, expect, it } from 'vitest';
import { getOpeningHoursEntries, hasOpeningHours } from '../src/lib/restaurantHours.js';

describe('restaurant opening-hours display', () => {
  it('distinguishes scheduled, closed, and unset weekdays', () => {
    const openingHours = {
      monday: { open: '09:00', close: '17:00' },
      sunday: null,
    };
    const entries = getOpeningHoursEntries(openingHours);

    expect(hasOpeningHours(openingHours)).toBe(true);
    expect(entries.find(day => day.key === 'monday').value).toBe('09:00–17:00');
    expect(entries.find(day => day.key === 'sunday').value).toBe('Closed');
    expect(entries.find(day => day.key === 'tuesday').value).toBe('Not set');
    expect(hasOpeningHours({})).toBe(false);
  });
});
