// Erzeugt docs/muttersprachler-pruefliste.md: die wichtigsten indonesischen Texte mit Kontext und Frage.
//   node scripts/pruefliste-id.mjs ../docs/muttersprachler-pruefliste.md

import { readFileSync, writeFileSync } from 'node:fs';
const load = async (l) => Object.values(await import(process.cwd() + `/src/i18n/${l}.ts`))[0];
const id = await load('id'), en = await load('en');
const get = (o, k) => k.split('.').reduce((x, p) => x?.[p], o);
// [schlüssel, wo, fall, frage]
const UI = [
  ['home.title', 'Startseite Techniker', 'F2', 'Klingt die Frage natürlich als Überschrift?'],
  ['home.scan', 'Startseite, Hauptknopf', 'F2', 'Sagt man „pindai“ oder eher „scan“?'],
  ['home.scanHint', 'Startseite', 'F2', ''],
  ['home.resume', 'Startseite', '–', ''],
  ['proof.lockoutTitle', 'Anleitung Schritt 1', 'F2', 'Wird „lockout“ in der Halle verstanden, oder braucht es „LOTO“ / eine Erklärung?'],
  ['proof.lockoutText', 'Anleitung Schritt 1', 'F2', 'Ist „sakelar utama dikunci“ die übliche Formulierung?'],
  ['proof.takeLockoutPhoto', 'Anleitung Schritt 1, Hauptknopf', 'F2', ''],
  ['proof.blockedLockout', 'Anleitung Schritt 1', 'F2', 'Klingt das freundlich, nicht wie ein Verbot?'],
  ['proof.criticalTextBan', 'Nachweis bei Handyverbot', '–', 'Sagt man „paraf“ für die Abzeichnung? „kepala shift“ oder „leader shift“/„kepala regu“?'],
  ['proof.takePhotoPlant', 'Nachweis bei Handyverbot', '–', 'Ist „perangkat pabrik“ verständlich für das Firmengerät?'],
  ['proof.signTitle', 'Nachweis bei Handyverbot', '–', ''],
  ['settings.phoneBan', 'Menü „Mehr“', '–', ''],
  ['settings.phoneBanHint', 'Menü „Mehr“', '–', ''],
  ['access.levelNeeded', 'Sperre einer Aufgabe', '–', 'Passt „tingkat“ für die Qualifikationsstufe?'],
  ['access.k3Needed', 'Sperre Kategorie C', '–', ''],
  ['access.k3Hint', 'Sperre Kategorie C', '–', 'Ist „lisensi K3“ der Begriff, den Techniker benutzen?'],
  ['guide.failed', 'Anleitung, Hilfe-Knopf', 'F3', 'Klingt das ohne Schuld (niemand hat etwas falsch gemacht)?'],
  ['guide.failedSaved', 'Nach der Meldung', 'F3', 'Wirkt der Satz beruhigend?'],
  ['guide.failedInfo', 'Meldung', 'F3', ''],
  ['help.sheetTitle', 'Hilfe', 'F3', '„tahap“ für die drei Hilfe-Ebenen, getrennt von „tingkat“: verständlich?'],
  ['help.intro', 'Hilfe', 'F3', ''],
  ['help.tier2Hint', 'Hilfe Ebene 2', 'F3', ''],
  ['help.tier3Hint', 'Hilfe Ebene 3', 'F4', ''],
  ['help.sealBlocked', 'Hilfe, Werkstatt ohne Siegel', 'F3', ''],
  ['chat.messages.greeting', 'Chat mit der Werkstatt', 'F3', 'Ist „Halo“ für den ersten Kontakt höflich genug?'],
  ['chat.messages.explain', 'Chat mit der Werkstatt', 'F3', ''],
  ['call.windowHint', 'Meister-Call, Terminwahl', 'F4', 'Werden Gebetszeiten so respektvoll benannt?'],
  ['call.consent', 'Meister-Call', 'F4', ''],
  ['call.propose', 'Nach dem Call', 'F4', ''],
  ['complete.title', 'Abschluss', 'F2', ''],
  ['complete.causeLabel', 'Abschluss', '–', ''],
  ['complete.solutionHint', 'Abschluss', '–', ''],
  ['complete.savedWaiting', 'Abschluss Kategorie C', 'F5', ''],
  ['status.awaitingAcceptance', 'Servicebuch', 'F5', '„pemeriksaan“ für die Kontrolle durch den Meister: passend?'],
  ['status.rejected', 'Servicebuch, Startseite', 'F5', 'Klingt „mohon ulangi“ respektvoll?'],
  ['log.title', 'Maschinenseite', 'F5', 'Sagt man „buku servis“?'],
  ['log.authorised', 'Servicebuch', 'F5', 'Ist „perawatan resmi“ der richtige Begriff für garantiewirksame Wartung?'],
  ['accept.partnerIntroShort', 'Werkstatt, Kontrolle', 'F5', ''],
  ['accept.correctHint', 'Meister, Kontrolle', 'F5', ''],
  ['accept.rejectHint', 'Meister, Kontrolle', 'F5', ''],
  ['accept.accepted', 'Meister, Kontrolle', 'F5', ''],
  ['seal.title', 'Werkstatt, Zertifikate', 'F6', 'Ist „segel“ verständlich, oder klingt es nach Versiegeln? Alternative „lencana“ / „sertifikat bengkel“?'],
  ['seal.status.expired', 'Siegel', 'F6', ''],
  ['seal.status.withdrawn', 'Siegel', 'F6', ''],
  ['seal.rule', 'Siegel', 'F6', ''],
  ['seal.renewText', 'Siegel', 'F6', 'Ist „modul penyegaran“ verständlich?'],
  ['check.title', 'Prüfseite (QR)', 'F6', '„verifikasi“ für die öffentliche Prüfung: passend?'],
  ['check.unknown', 'Prüfseite (QR)', 'F6', ''],
  ['passport.title', 'Meine Zertifikate', 'F6', 'Ist „Sertifikat saya“ verständlich?'],
  ['passport.k3Hint', 'Meine Zertifikate', '–', ''],
  ['learn.intro', 'Lernpfad', 'F9', ''],
  ['training.chooseHint', 'Trainingswahl', 'F9', ''],
  ['training.examNote', 'Training', 'F9', ''],
];
const ui = UI.map(([k, where, fall, q]) => {
  const v = get(id, k), e = get(en, k);
  if (v === undefined) throw new Error('fehlt ' + k);
  return { k, where, fall, id: v, en: e, q };
});
// schritte der bs-1-anleitung im demo-pfad (riemen) und sicherheitshinweise der schütz-aufgabe
const bs1 = JSON.parse(readFileSync('src/data/content/bs-1.json', 'utf8'));
const ins = (bs1.instructions ?? []).find((i) => i.id === 'bs-1-belt');
const steps = [];
for (const [n, s] of ins.steps.entries()) {
  steps.push({ k: `bs-1-belt · Schritt ${n + 1}`, where: 'Anleitung „Antriebsriemen wechseln“', fall: 'F2', id: `${s.title.id}. ${s.text.id}${s.safety?.id ? ' — ' + s.safety.id : ''}`, en: `${s.title.en}. ${s.text.en}${s.safety?.en ? ' — ' + s.safety.en : ''}`, q: n === 7 ? 'Wird die Riemenspannung („melentur sedikit“) richtig verstanden?' : n === 0 ? '„tombol stop“, „steker“, „tercolok“: so in der Halle üblich?' : '' });
}
const rows = [...ui, ...steps];
const esc = (s) => String(s).replaceAll('|', '\\|');
let md = `# Prüfliste für einen Muttersprachler (Bahasa Indonesia)

Stand: 09.12.2026 · Session B · Teil des Auftrags „Alles perfekt“ (Phase 7). Erzeugt mit \`scripts/pruefliste-id.mjs\` aus den Sprachdateien und der Anleitung der BS-1 (nach jeder Textänderung neu erzeugen).

**Warum:** Alle indonesischen Texte sind KI-Übersetzungen. Zwei KI-Lektorate (09.12.) haben sie verbessert, ersetzen aber keinen Menschen. Diese ${rows.length} Texte stehen im Demo-Pfad oder tragen Sicherheit. Bitte je Zeile: **ok**, **Vorschlag** oder **unklar**.

**Kontext:** Bildschirmfotos je Fall in der Ausgabe des Probelaufs (\`node scripts/probelauf.mjs <url> --lang id\`, Ordner \`prototype/.probelauf/\`, Dateinamen \`<Fall>-id-<Nr>-<Schritt>.png\`). Absicht des Textes: Spalte „Englisch“. Ton: höflich, klar, Anrede „Anda“, Schritte im Imperativ, nie Schuld zuweisen (\`docs/stilguide-sprache.md\`).

**Begriffe, bei denen die KI unsicher ist:** lockout (oder LOTO?), segel (Werkstatt-Siegel), paraf (Abzeichnung), kepala shift, perangkat pabrik, tombol darurat, rem penahan, pengendali (Roboter-Steuerung), sumbu 2, baut terminal (oder sekrup terminal), kembaran digital.

| Nr | Wo | Fall | Schlüssel | Bahasa Indonesia | Englisch (Absicht) | Frage | Urteil |
|---|---|---|---|---|---|---|---|
`;
rows.forEach((r, i) => { md += `| ${i + 1} | ${esc(r.where)} | ${r.fall} | \`${r.k}\` | ${esc(r.id)} | ${esc(r.en)} | ${esc(r.q)} | |\n`; });
writeFileSync(process.argv[2], md);
console.log(rows.length, 'Zeilen');
