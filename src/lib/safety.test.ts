import { describe, expect, it } from 'vitest';
import { safetyLevel, stripSignal } from './safety';

describe('safety', () => {
  it('liest die warnstufe aus dem signalwort', () => {
    expect(safetyLevel({ en: 'Danger: live parts', de: 'Gefahr: Spannung', id: 'Bahaya: tegangan' })).toBe('danger');
    expect(safetyLevel({ en: 'Notice: check', de: 'Hinweis: prüfen', id: 'Perhatian: periksa' })).toBe('notice');
    expect(safetyLevel({ en: 'Keep clear', de: 'Abstand halten', id: 'Jaga jarak' })).toBe('warning');
  });

  it('entfernt das signalwort und beginnt den rest groß', () => {
    expect(stripSignal('Peringatan: lengan bisa turun.')).toBe('Lengan bisa turun.');
    expect(stripSignal('Gefahr: Spannung prüfen.')).toBe('Spannung prüfen.');
    expect(stripSignal('Abstand halten.')).toBe('Abstand halten.');
  });
});
