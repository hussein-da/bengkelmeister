import { describe, expect, it } from 'vitest';
import { formatNumber, formatPercent, formatTime } from './format';

// testfälle je locale für zahlen und uhrzeiten
describe('locale-formate', () => {
  const d = new Date('2026-12-07T07:30:00Z');

  it('formatiert uhrzeiten je zone und sprache', () => {
    expect(formatTime(d, 'de', 'Europe/Berlin')).toBe('08:30');
    expect(formatTime(d, 'en', 'Europe/Berlin')).toBe('08:30');
    expect(formatTime(d, 'id', 'Asia/Jakarta')).toMatch(/^14[.:]30$/);
  });

  it('formatiert zahlen mit dem passenden dezimaltrenner', () => {
    expect(formatNumber(1234.5, 'de', 1)).toBe('1.234,5');
    expect(formatNumber(1234.5, 'id', 1)).toBe('1.234,5');
    expect(formatNumber(1234.5, 'en', 1)).toBe('1,234.5');
  });

  it('formatiert prozent', () => {
    expect(formatPercent(0.78, 'en')).toBe('78%');
    expect(formatPercent(0.78, 'de').replace(/\s/g, ' ')).toBe('78 %');
  });
});
