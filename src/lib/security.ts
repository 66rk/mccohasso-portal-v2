import DOMPurify from 'dompurify';

export const REG_REGEX = /^NS\s*\d{4}\/\d{4}\/\d{4}$/i;
export const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export function normalizeReg(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function sanitizeText(input: string): string {
  return DOMPurify.sanitize(input, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] }).trim();
}

export function validateUploadFile(file: File): { ok: boolean; error?: string } {
  const isPdf = file.type === 'application/pdf';
  const isImg = ['image/png', 'image/jpeg', 'image/webp'].includes(file.type);
  const isDoc = [
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain'
  ].includes(file.type);

  if (!isPdf && !isImg && !isDoc) {
    return { ok: false, error: 'Aina ya faili hairuhusiwi. Tumia PDF, Picha (JPG/PNG/WebP), au DOC/DOCX.' };
  }
  if (isPdf && file.size > MAX_PDF_BYTES) {
    return { ok: false, error: 'PDF isizidi 10 MB.' };
  }
  if (isImg && file.size > MAX_IMAGE_BYTES) {
    return { ok: false, error: 'Picha isizidi 5 MB.' };
  }
  return { ok: true };
}

export async function sha256File(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
