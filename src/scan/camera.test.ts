import { describe, expect, it } from 'vitest';
import { groothoekUit } from './camera';

const kies = (...namen: string[]) => groothoekUit(namen.map((naam) => ({ id: naam, naam })));

describe('groothoekUit', () => {
  it.each([
    ['iPhone, Engels', ['Front Camera', 'Back Triple Camera', 'Back Dual Wide Camera', 'Back Ultra Wide Camera', 'Back Camera'], 3],
    ['iPhone, Nederlands', ['Camera aan voorzijde', 'Camera aan achterzijde', 'Ultragroothoekcamera aan achterzijde'], 2],
  ])('%s', (_, namen, i) => expect(kies(...namen)).toBe(namen[i]));
  it.each([
    ['geen groothoeklens', ['Front Camera', 'Back Camera', 'Back Telephoto Camera']],
    ['alleen aan de voorkant', ['Front Ultra Wide Camera', 'Back Camera']],
    ['Android', ['camera2 1, facing front', 'camera2 0, facing back']],
    ['namen nog onbekend', ['Camera 1', 'Camera 2']],
  ])('%s: gewone camera', (_, namen) => expect(kies(...namen)).toBeUndefined());
});
