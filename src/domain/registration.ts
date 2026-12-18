/** Audit F-05 (DL-029): the name a person registers with must be a plain name (rules check it). */
export function registrationName(displayName: string, email: string): string {
  const clean = (v: string) => v.replace(/[^\p{L}0-9 .'_-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).trim();
  const fromName = displayName.includes('@') ? '' : clean(displayName);
  const name = fromName.length >= 2 ? fromName : clean(email.split('@')[0] ?? '');
  return name.length >= 2 ? name : 'Zaposlenik';
}
