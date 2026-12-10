import { render } from 'preact';
import { App } from './app';
import { startInstalleren } from './lib/installeren';
import { verwerkWachtrij } from './lib/vakfoto';
import './style.css';

startInstalleren();

// Vakfoto's die offline zijn gemaakt alsnog laten analyseren
const probeer = () => void verwerkWachtrij().catch((e) => console.error('Wachtrij', e));
addEventListener('online', probeer);
setInterval(probeer, 60_000);
setTimeout(probeer, 3000);

render(<App />, document.getElementById('app')!);
