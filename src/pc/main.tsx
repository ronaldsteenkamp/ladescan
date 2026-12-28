/** Scherm van Ladescan voor pc. Wordt met het programma meegeleverd en in een WebView2-venster getoond. */
import { render } from 'preact';
import { installeerFoutafhandeling } from '../lib/fouten';
import '@fontsource/nunito-sans/latin-400.css';
import '@fontsource/nunito-sans/latin-700.css';
import '@fontsource/nunito-sans/latin-800.css';
import '@fontsource/nunito-sans/latin-900.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '../design/tokens.css';
import '../style.css';
import '../design/benu.css';
import './pc.css';
import { heeftHost, naarHost, vraagHost } from './host';
import { installeerSlot } from './internet';
import { PcApp } from './PcApp';

installeerFoutafhandeling();
installeerSlot();
render(<PcApp />, document.getElementById('app')!);
// het Windows-programma wacht hierop voordat het zegt dat het scherm werkt
naarHost('klaar');
const proef = new URLSearchParams(location.search).get('runnerproef');
if (heeftHost() && proef)
  void import('./runner/proef').then(async (m) =>
    vraagHost(
      `uitslag ${JSON.stringify(await (proef === 'overzicht' ? m.overzichtProef() : proef === 'parameters' ? m.parameterProef() : m.runnerProef()))}`,
    ),
  );
