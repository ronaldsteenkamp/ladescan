import { render } from 'preact';
import { App } from './app';
import { MetWelkom } from './ui/Welkom';
import { startInstalleren } from './lib/installeren';
import { verwerkWachtrij } from './lib/aiwachtrij';
import { vraagPersistent } from './lib/opslag';
import { hervatKoppeling } from './koppel/telefoon';
import { installeerFoutafhandeling, logRegel } from './lib/fouten';
import { onDatabaseVerouderd } from './lib/db';
import { houdSchermAan } from './lib/schermaan';
import { APP_VERSIE } from './lib/versie';
import { startTerug } from './lib/terug';
import { startUpdates } from './lib/update';
import { haalTeamAssortiment } from './lib/teamassortiment';
import '@fontsource/nunito-sans/latin-400.css';
import '@fontsource/nunito-sans/latin-700.css';
import '@fontsource/nunito-sans/latin-800.css';
import '@fontsource/nunito-sans/latin-900.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import '@fontsource/ibm-plex-mono/latin-600.css';
import './design/tokens.css';
import './style.css';
import './design/benu.css';
import './ui/kast/kast.css';

installeerFoutafhandeling();
startTerug();
hervatKoppeling();
logRegel('info', `App gestart, versie ${APP_VERSIE}`);
onDatabaseVerouderd(() => location.reload());
startInstalleren();
houdSchermAan();
void startUpdates().catch((e) => logRegel('waarschuwing', `Service worker: ${String(e)}`));
// Vraag de browser de gegevens niet weg te gooien bij ruimtegebrek
void vraagPersistent();

// Vakfoto's die offline zijn gemaakt alsnog laten analyseren
const probeer = () => void verwerkWachtrij().catch((e) => logRegel('fout', `Wachtrij: ${String(e)}`));
addEventListener('online', probeer);
setInterval(probeer, 60_000);
setTimeout(probeer, 3000);

// Gedeeld assortiment van de beheerder ophalen (alleen als er een nieuwere versie is)
const haalAssortiment = () =>
  void haalTeamAssortiment()
    .then((u) => u.staat === 'fout' && logRegel('waarschuwing', `Gedeeld assortiment: ${u.fout}`))
    .catch((e) => logRegel('fout', `Gedeeld assortiment: ${String(e)}`));
addEventListener('online', haalAssortiment);
setInterval(haalAssortiment, 6 * 60 * 60_000);
setTimeout(haalAssortiment, 5000);

render(
  <MetWelkom>
    <App />
  </MetWelkom>,
  document.getElementById('app')!,
);
