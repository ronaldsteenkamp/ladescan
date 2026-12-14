import { render } from 'preact';
import { App } from './app';
import { startInstalleren } from './lib/installeren';
import { verwerkWachtrij } from './lib/aiwachtrij';
import { vraagPersistent } from './lib/opslag';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import '@fontsource/ibm-plex-mono/latin-600.css';
import './design/tokens.css';
import './style.css';

startInstalleren();
// Vraag de browser de gegevens niet weg te gooien bij ruimtegebrek
void vraagPersistent();

// Vakfoto's die offline zijn gemaakt alsnog laten analyseren
const probeer = () => void verwerkWachtrij().catch((e) => console.error('Wachtrij', e));
addEventListener('online', probeer);
setInterval(probeer, 60_000);
setTimeout(probeer, 3000);

render(<App />, document.getElementById('app')!);
