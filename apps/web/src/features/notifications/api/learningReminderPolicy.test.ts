import { test } from 'node:test';
import assert from 'node:assert/strict';
import { minutesToTime, timeToMinutes, validateReminder, type ReminderSettings } from './learningReminderPolicy.ts';

const settings: ReminderSettings = {
  enabled: false, timezone: 'Asia/Riyadh', days: [1,3], minuteOfDay: 1020,
  quietStartMinute: 1320, quietEndMinute: 480, maxPerWeek: 2,
};

test('converts valid wall clock minutes without rounding or accepting invalid input', () => {
  assert.equal(minutesToTime(0), '00:00');
  assert.equal(minutesToTime(1020), '17:00');
  assert.equal(timeToMinutes('23:59'), 1439);
  assert.equal(timeToMinutes('24:00'), -1);
  assert.equal(timeToMinutes(''), -1);
});

test('validates distinct ISO days, weekly cap, overnight quiet hours and boundaries', () => {
  assert.equal(validateReminder(settings), '');
  for (const patch of [{ days: [] }, { days: [1,1] }, { days: [8] }, { days: [1,2,3] }, { maxPerWeek: 4 }, { quietStartMinute: 480 }, { minuteOfDay: 1320 }, { minuteOfDay: 0 }, { minuteOfDay: -1 }]) {
    assert.notEqual(validateReminder({ ...settings, ...patch }), '', JSON.stringify(patch));
  }
  assert.equal(validateReminder({ ...settings, minuteOfDay: 480 }), '');
  assert.notEqual(validateReminder({ ...settings, quietStartMinute: 600, quietEndMinute: 1200 }), '');
});
