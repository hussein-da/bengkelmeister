// kurze bestätigung nach einer aktion („Antwort gesendet“): die seite meldet, die kopfzeile zeigt sie an
export const TOAST_EVENT = 'bm:toast';

export function showToast(message: string): void {
  window.dispatchEvent(new CustomEvent<string>(TOAST_EVENT, { detail: message }));
}
