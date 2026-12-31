import test from 'node:test';
import assert from 'node:assert/strict';
import { netWorkMs, summarizeWeek, targetReachedAt } from '../src/lib/workingtime.ts';

const at = (clock: string, day = '2026-03-11') => new Date(`${day}T${clock}`).toISOString();
const block = (start: string, end: string | null) => ({ id: 1, start: at(start), end: end && at(end) });
const hours = (value: string) => {
  const [h, m] = value.split(':').map(Number);
  return (h * 60 + m) * 60_000;
};
const net = (...blocks: [string, string][]) =>
  netWorkMs(blocks.map(([start, end]) => block(start, end)), 0);

test('mandatory break is phased in above 6 h and 9 h presence', () => {
  for (const [end, expected] of [
    ['14:00', '6:00'], ['14:15', '6:00'], ['14:30', '6:00'], ['16:30', '8:00'],
    ['17:00', '8:30'], ['17:15', '8:30'], ['18:00', '9:15'],
  ]) {
    assert.equal(net(['08:00', end]), hours(expected), end);
  }
});

test('gaps of at least 15 minutes reduce the deduction', () => {
  assert.equal(net(['08:00', '12:00'], ['12:20', '16:30']), hours('8:00'));
  assert.equal(net(['08:00', '12:00'], ['13:00', '17:00']), hours('8:00'));
  assert.equal(net(['08:00', '12:00'], ['12:10', '16:30']), hours('7:50'));
});

test('target time includes the break and requires a running booking', () => {
  const now = Date.parse(at('10:00'));
  assert.equal(targetReachedAt([block('08:00', null)], now, hours('8:00')), Date.parse(at('16:30')));
  assert.equal(targetReachedAt([block('08:00', '10:00')], now, hours('8:00')), null);
});

test('week total credits absences and counts overnight work on its start day', () => {
  const overnight = { id: 2, start: at('22:00', '2026-03-10'), end: at('02:00') };
  const week = summarizeWeek(new Date(2026, 2, 9), [overnight], ['2026-03-09'], 40, 0);
  assert.equal(week.days[1].totalMs, hours('4:00'));
  assert.equal(week.days[2].totalMs, 0);
  assert.equal(week.totalMs, hours('12:00'));
});
