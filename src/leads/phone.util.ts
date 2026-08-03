/** Chuẩn hóa SĐT VN: chỉ số, 84xxxxxxxx → 0xxxxxxxx */
export function normalizePhone(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('84') && digits.length >= 11) {
    digits = `0${digits.slice(2)}`;
  }
  return digits;
}

/** Ẩn 3–4 số giữa: 0912345678 → 091***5678 */
export function maskPhone(normalized: string): string {
  const d = normalized.replace(/\D/g, '');
  if (d.length < 7) return d || '***';
  const keepStart = d.length >= 10 ? 3 : 2;
  const keepEnd = 4;
  const mid = Math.max(3, d.length - keepStart - keepEnd);
  return `${d.slice(0, keepStart)}${'*'.repeat(mid)}${d.slice(-keepEnd)}`;
}
