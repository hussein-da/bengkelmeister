// mit ?emulate=1 wird ein quest im browser nachgebildet, nur zum testen ohne headset.
// ohne synthetischen raum: er bringt eine eigene three.js-kopie mit und brach die sitzung ab („e.onBuild is not a function“)
type Emulation = { type: 'metaQuest3'; syntheticEnvironment: false; inject: boolean };
export const emulationOption = (): Emulation | false =>
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('emulate') === '1' ? { type: 'metaQuest3', syntheticEnvironment: false, inject: true } : false;
