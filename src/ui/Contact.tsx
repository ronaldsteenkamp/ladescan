/** Hulp en contact, onderaan de instellingen van de telefoon en de pc. */
import badge from '../design/rs-badge.svg';
import badgeDonker from '../design/rs-badge-donker.svg';
import { APP_VERSIE } from '../lib/versie';
import { Kopieer, Rij, Sectie } from './ds';

export const CONTACT = { naam: 'Ronald Steenkamp', mail: 'rsteenkamp@benu.nl' };

const mailto = `mailto:${CONTACT.mail}?subject=${encodeURIComponent(`Ladescan ${APP_VERSIE}: vraag, fout of verbeterpunt`)}`;

/** "Gemaakt door Ronald Steenkamp. Vraag of probleem? Laat het me weten." `mail`: een tik opent de mailapp. */
export function Badge(props: { mail?: boolean }) {
  const beeld = (
    <picture>
      <source srcset={badgeDonker} media="(prefers-color-scheme: dark)" />
      <img src={badge} alt={`Gemaakt door ${CONTACT.naam}. Vraag of probleem? Laat het me weten.`} width={1148} height={190} />
    </picture>
  );
  return props.mail ? (
    <a class="rs-badge" href={mailto}>
      {beeld}
    </a>
  ) : (
    <div class="rs-badge">{beeld}</div>
  );
}

/** `mail`: een knop die de mailapp opent. Het pc-programma laat geen andere adressen toe; daar kopieer je het adres. */
export function Contact(props: { mail?: boolean }) {
  return (
    <Sectie
      titel="Hulp en contact"
      voet="Beschrijf bij een fout wat je deed en welke melding je zag, met het versienummer erbij. Stuur geen patiëntgegevens mee."
    >
      <Rij
        label={CONTACT.naam}
        sub={`Contactpersoon voor vragen, foutmeldingen en verbeterpunten${props.mail ? '' : ` · je gebruikt versie ${APP_VERSIE}`}`}
        stapel
      >
        <Kopieer waarde={CONTACT.mail} label="e-mailadres">
          {CONTACT.mail}
        </Kopieer>
      </Rij>
      {props.mail && <Rij label="E-mail opstellen" sub="Opent je mailapp, met het versienummer al ingevuld" href={mailto} />}
      <Badge mail={props.mail} />
    </Sectie>
  );
}
