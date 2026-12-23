/** Tabletten in een aangebroken doosje: zelf invullen, of een foto die de AI telt. De app onthoudt de laatste keuze. */
import { setInstellingen, useInstellingen, type TelWijze } from '../lib/settings';
import { Segment } from './ds';

export const useTelWijze = (): TelWijze => useInstellingen().telWijze ?? 'ai';

export function TelWijzeKeuze() {
  return (
    <Segment<TelWijze>
      label="Hoe tel je de tabletten?"
      class="segment-breed"
      waarde={useTelWijze()}
      onKies={(telWijze) => setInstellingen({ telWijze })}
      opties={[
        ['zelf', 'Zelf invullen'],
        ['ai', 'Tellen met AI'],
      ]}
    />
  );
}
