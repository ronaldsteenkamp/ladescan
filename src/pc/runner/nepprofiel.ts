/** Stappen van een boeking zoals het nagemaakte Pharmacom ze vraagt. Zegt niets over het echte: dat moeten we nog bekijken. */
import { STANDAARD_PROFIEL, type Profiel } from './profiel';

const stappen = (soort: string, naam: string) => [
  { toets: soort, wacht: `Mutatie-reden +: ${soort} ${naam} +Rapp\\.code:` },
  { toets: '{ENTER}', wacht: 'hele verpakk\\. : .{1,14} *<verpakking>\\s*\\n' },
  { toets: '<verp>' as const, wacht: 'hele verpakk\\. : *<verp>(?![0-9])' },
  { toets: '{ENTER}', wacht: 'hele verpakk\\. : *<verp>(?![0-9])' },
  { toets: '<los>' as const, wacht: 'aangebr\\. : *<los>(?![0-9])' },
  { toets: '{ENTER}', wacht: 'aangebr\\. : *<los>(?![0-9])' },
];
export const NEP_PROFIEL: Profiel = {
  ...STANDAARD_PROFIEL,
  boeken: {
    bekend: true,
    HI: { stappen: stappen('HI', 'Herinventarisatie'), vraag: 'Akkoord \\(J/N\\) :', opslaan: 'J' },
    VV: {
      stappen: [...stappen('VV', 'Vervallen'), { toets: 'A', wacht: 'Bij/Af/Her: A' }],
      vraag: 'Akkoord \\(J/N\\) :',
      opslaan: 'J',
    },
  },
};
