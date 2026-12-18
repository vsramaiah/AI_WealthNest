import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextDueDate } from '../js/reminders.js';

test('monthly reminders clamp short months but retain their original day', () => {
  assert.equal(nextDueDate('2024-01-31', 'monthly', '2024-02-01'), '2024-02-29');
  assert.equal(nextDueDate('2024-01-31', 'monthly', '2024-03-01'), '2024-03-31');
  assert.equal(nextDueDate('2024-02-29', 'monthly', '2024-03-01', '', 31), '2024-03-31');
});
test('quarterly and yearly schedules remain anchored to their start month', () => {
  assert.equal(nextDueDate('2025-01-15', 'quarterly', '2025-02-01'), '2025-04-15');
  assert.equal(nextDueDate('2024-02-29', 'yearly', '2025-02-01'), '2025-02-28');
});
test('honours start and end dates, one-time dates and invalid input', () => {
  assert.equal(nextDueDate('2026-08-10', 'monthly', '2026-01-01'), '2026-08-10');
  assert.equal(nextDueDate('2026-01-10', 'monthly', '2026-03-11', '2026-04-09'), null);
  assert.equal(nextDueDate('2026-01-10', 'once', '2026-01-11'), null);
  assert.equal(nextDueDate('2026-02-30', 'monthly', '2026-01-01'), null);
});
