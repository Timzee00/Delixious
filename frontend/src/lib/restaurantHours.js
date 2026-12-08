export const OPENING_DAYS = [
  { key: 'monday', label: 'Monday', short: 'Mon' },
  { key: 'tuesday', label: 'Tuesday', short: 'Tue' },
  { key: 'wednesday', label: 'Wednesday', short: 'Wed' },
  { key: 'thursday', label: 'Thursday', short: 'Thu' },
  { key: 'friday', label: 'Friday', short: 'Fri' },
  { key: 'saturday', label: 'Saturday', short: 'Sat' },
  { key: 'sunday', label: 'Sunday', short: 'Sun' },
];

export function hasOpeningHours(openingHours) {
  return Boolean(openingHours && typeof openingHours === 'object' &&
    !Array.isArray(openingHours) && Object.keys(openingHours).length);
}

export function getOpeningHoursEntries(openingHours) {
  const schedule = openingHours && typeof openingHours === 'object' && !Array.isArray(openingHours)
    ? openingHours
    : {};

  return OPENING_DAYS.map(day => {
    const hours = schedule[day.key];
    return {
      ...day,
      value: hours === null
        ? 'Closed'
        : hours?.open && hours?.close
          ? `${hours.open}–${hours.close}`
          : 'Not set',
    };
  });
}
