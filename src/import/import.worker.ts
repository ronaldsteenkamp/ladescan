/// <reference lib="webworker" />
import { ImportVerwerker, type ImportVraag } from './verwerking';

const verwerker = new ImportVerwerker();
const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (e: MessageEvent<ImportVraag>) => {
  scope.postMessage(verwerker.verwerk(e.data));
};
