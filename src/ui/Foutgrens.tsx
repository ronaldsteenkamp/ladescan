import { Component, type ComponentChildren } from 'preact';
import { meldFout } from '../lib/fouten';

interface Props {
  scherm: string;
  children: ComponentChildren;
}
interface State {
  fout?: Error;
}

/**
 * Error boundary rond een scherm: één fout in een scherm maakt niet de hele app wit.
 * De gegevens staan in IndexedDB en zijn dus niet weg.
 */
export class Foutgrens extends Component<Props, State> {
  state: State = {};

  static getDerivedStateFromError(fout: Error): State {
    return { fout };
  }

  componentDidCatch(fout: Error) {
    meldFout(`het scherm ${this.props.scherm}`, fout);
  }

  componentDidUpdate(vorige: Props) {
    // ander scherm gekozen: opnieuw proberen
    if (vorige.scherm !== this.props.scherm && this.state.fout) this.setState({ fout: undefined });
  }

  render() {
    if (!this.state.fout) return this.props.children;
    return (
      <div class="page">
        <div class="melding melding-fout" role="alert">
          <div class="melding-tekst">
            <p>
              <strong>Er ging iets mis bij het scherm {this.props.scherm}.</strong> Je telling is bewaard.
            </p>
            <p class="hint">De fout staat in Instellingen → Diagnose.</p>
            <div class="knoppen">
              <button class="knop" onClick={() => this.setState({ fout: undefined })}>
                Opnieuw proberen
              </button>
              <button class="knop-tweede" onClick={() => location.reload()}>
                App herladen
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
}
