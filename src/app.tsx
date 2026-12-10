import { useEffect, useState } from 'preact/hooks';
import { InstellingenScherm } from './ui/InstellingenScherm';
import { ProductenScherm } from './ui/ProductenScherm';
import { ScanScherm } from './ui/ScanScherm';
import { TellingScherm } from './ui/TellingScherm';
import { Gs1Proef } from './ui/Gs1Proef';
import { TestVak } from './ui/TestVak';
import { TestStrips } from './ui/TestStrips';
import { TelScherm } from './ui/TelScherm';

type Tab = 'scan' | 'tellen' | 'telling' | 'producten' | 'instellingen' | 'gs1' | 'test-vak' | 'test-strips';
const TABS: { id: Tab; label: string; icoon: string }[] = [
  { id: 'scan', label: 'Scannen', icoon: '▣' },
  { id: 'tellen', label: 'Tellen', icoon: '⁘' },
  { id: 'telling', label: 'Telling', icoon: '☰' },
  { id: 'producten', label: 'Producten', icoon: '⊞' },
  { id: 'instellingen', label: 'Instellingen', icoon: '⚙' },
];

function uitHash(): Tab {
  const h = location.hash.replace('#/', '') as Tab;
  return ['scan', 'tellen', 'telling', 'producten', 'instellingen', 'gs1', 'test-vak', 'test-strips'].includes(h) ? h : 'scan';
}

export function App() {
  const [tab, setTab] = useState<Tab>(uitHash);
  useEffect(() => {
    const f = () => setTab(uitHash());
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  const ga = (t: Tab) => { location.hash = `#/${t}`; };

  return (
    <div class={`app tab-${tab}`}>
      <main class="inhoud">
        {tab === 'scan' && <ScanScherm />}
        {tab === 'tellen' && <TelScherm />}
        {tab === 'telling' && <TellingScherm naarScan={() => ga('scan')} />}
        {tab === 'producten' && <ProductenScherm />}
        {tab === 'instellingen' && <InstellingenScherm />}
        {tab === 'gs1' && <Gs1Proef />}
        {tab === 'test-vak' && <TestVak />}
        {tab === 'test-strips' && <TestStrips />}
      </main>
      <nav class="tabbalk">
        {TABS.map((t) => (
          <button key={t.id} class={tab === t.id ? 'actief' : ''} onClick={() => ga(t.id)} aria-current={tab === t.id ? 'page' : undefined}>
            <span aria-hidden>{t.icoon}</span>
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
