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
import { PcApp } from './PcApp';

installeerFoutafhandeling();
render(<PcApp />, document.getElementById('app')!);
// het Windows-programma wacht hierop voordat het zegt dat het scherm werkt
(window as unknown as { chrome?: { webview?: { postMessage(s: string): void } } }).chrome?.webview?.postMessage('klaar');
