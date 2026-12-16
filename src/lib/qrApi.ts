/**
 * Address of the QR server (Cloudflare Worker, DL-018). Set `VITE_QR_API_URL` to its origin,
 * e.g. https://idss-attendance-qr.<account>.workers.dev — no trailing slash.
 */
export function qrApiUrl(path: '/api/qr/token' | '/api/qr/validate' | '/api/push/test' | '/api/push/correction' | '/api/admin/person' | '/api/mail/test'): string {
  const base = (import.meta.env.VITE_QR_API_URL ?? '').replace(/\/+$/, '');
  return `${base}${path}`;
}
