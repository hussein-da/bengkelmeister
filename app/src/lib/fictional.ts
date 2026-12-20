import type { L10n } from './types';

// erfundene namen erscheinen ohne zusatz (pitch tritt auf wie ein echtes projekt, claude.md)
export const fictional = (name: string): L10n => ({ en: name, id: name, de: name });

// gleicher text in allen sprachen, zum beispiel eine eingabe, die noch nicht übersetzt ist
export const untranslated = (text: string): L10n => ({ en: text, id: text, de: text });
