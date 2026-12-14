import { describe, expect, it } from 'vitest';
import { installeerFoutafhandeling, leesLog, LOG_MAX, logRegel, meldFout, onFoutMelding, schoon, wisLog } from './fouten';

describe('foutenlogboek', () => {
  it('ringbuffer van maximaal 500 regels', () => {
    wisLog();
    for (let i = 0; i < LOG_MAX + 20; i++) logRegel('info', `regel ${i}`);
    const log = leesLog();
    expect(log).toHaveLength(LOG_MAX);
    expect(log[0].tekst).toBe('regel 20');
  });
  it('geen tokens, sleutels of beelden in het logboek', () => {
    expect(schoon('Authorization: Bearer abc.def-123')).not.toContain('abc.def');
    expect(schoon('sleutel sk-ant-api03-XYZ')).toBe('sleutel [sleutel]');
    expect(schoon('{"token":"geheim123"}')).not.toContain('geheim123');
    expect(schoon(`data:image/jpeg;base64,${'A'.repeat(500)}`)).toBe('[beeld]');
    expect(schoon('A'.repeat(300))).toBe('[lange data]');
  });
  it('meldFout: nette melding en logregel; afgeronde telling toont de uitleg', () => {
    wisLog();
    const m: string[] = [];
    const uit = onFoutMelding((x) => m.push(x.tekst));
    meldFout('het opslaan', new Error('kapot'));
    const af = Object.assign(new Error('Deze telling is afgerond.'), { name: 'TellingAfgerondFout' });
    meldFout('het scannen', af);
    uit();
    expect(m).toEqual(['Er ging iets mis bij het opslaan. Je telling is bewaard.', 'Deze telling is afgerond.']);
    expect(leesLog()[0].tekst).toContain('kapot');
  });
  it('vangt onafgehandelde promises en fouten op', () => {
    const doel = new EventTarget();
    installeerFoutafhandeling(doel as unknown as Window);
    const m: string[] = [];
    const uit = onFoutMelding((x) => m.push(x.tekst));
    const ev = Object.assign(new Event('unhandledrejection'), { reason: new Error('weg') });
    doel.dispatchEvent(ev);
    const fe = Object.assign(new Event('error'), { message: 'boem', error: new Error('boem') });
    doel.dispatchEvent(fe);
    uit();
    expect(m).toHaveLength(2);
    expect(m[0]).toMatch(/^Er ging iets mis bij/);
  });
});
