export const journey = Object.freeze({ from: 'street', to: 'harbor' });

export const scenarios = [
  { id: 'normal', name: 'Baseline', detail: 'No recorded failures', failed: [] },
  { id: 'lift', name: 'North lift fails', detail: 'One lift is out', failed: ['lift-north'] },
  { id: 'shared', name: 'Shared feed fails', detail: 'Follow the common cause', failed: ['museum-feed'] },
  { id: 'both', name: 'Both feeds fail', detail: 'No confirmed detour', failed: ['museum-feed', 'harbor-feed'] },
];
