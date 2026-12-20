import { describe, expect, it } from 'vitest';
import { buildYear, serialFromCode } from './scan';

describe('scan', () => {
  it('liest die nummer aus dem link auf dem typenschild', () => {
    expect(serialFromCode('https://bengkelmeister.example/machine/200-2023-00417?lang=id&role=technician')).toBe('200-2023-00417');
    expect(serialFromCode('https://x.example/base/machine/BS1-2021-00088')).toBe('BS1-2021-00088');
  });
  it('nimmt eine nummer ohne link an', () => {
    expect(serialFromCode('  200-2023-00417 ')).toBe('200-2023-00417');
  });
  it('lehnt fremde codes ab', () => {
    expect(serialFromCode('https://example.com/shop/item/5')).toBeNull();
    expect(serialFromCode('Hallo Welt')).toBeNull();
    expect(serialFromCode('')).toBeNull();
  });
  it('kennt das baujahr nur im typenschild-format', () => {
    expect(buildYear('200-2023-00417')).toBe(2023);
    expect(buildYear('BS1-2021-00088')).toBe(2021);
    expect(buildYear('VM300-1')).toBeNull();
  });
});
