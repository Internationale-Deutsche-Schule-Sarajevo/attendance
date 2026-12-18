import { describe, expect, it } from 'vitest';
import { registrationName } from '../../src/domain/registration';

describe('audit F-05: registration name', () => {
  it('keeps a plain name, strips markup, falls back to the e-mail name', () => {
    expect(registrationName("Ana-Marija O'Neil Čučić", 'a@example.com')).toBe("Ana-Marija O'Neil Čučić");
    expect(registrationName('<b>Direktor</b>', 'x@example.com')).toBe('b Direktor b');
    expect(registrationName('ana.anic@example.com', 'ana.anic@example.com')).toBe('ana.anic');
    expect(registrationName('', 'x@example.com')).toBe('Zaposlenik');
    expect(registrationName('A'.repeat(200), 'x@example.com')).toHaveLength(80);
  });
});
