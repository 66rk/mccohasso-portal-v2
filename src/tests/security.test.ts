import { describe, expect, it } from 'vitest';
import { normalizeReg, REG_REGEX, sanitizeText, validateUploadFile } from '../lib/security';

describe('MCCOHASSO Security & Validation', () => {
  it('normalizes and validates registration numbers', () => {
    const reg = normalizeReg('ns 4766/0045/2018');
    expect(reg).toBe('NS4766/0045/2018');
    expect(REG_REGEX.test(reg)).toBe(true);
  });

  it('strips XSS payloads from text', () => {
    const clean = sanitizeText('<img src=x onerror=alert(1)>Hello');
    expect(clean).toBe('Hello');
  });

  it('rejects oversized PDF files', () => {
    const bigPdf = new File([new Uint8Array(11 * 1024 * 1024)], 'big.pdf', { type: 'application/pdf' });
    const res = validateUploadFile(bigPdf);
    expect(res.ok).toBe(false);
  });
});
