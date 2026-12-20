import { isExamTask } from '../lib/learning';
import type { LearnModule, Question } from '../lib/learning';
import type { MachineModel } from '../lib/machines';
import { LIBRARY } from './library';
import { BUILTIN_MODEL, BUILTIN_MODELS } from './machines';
import type { L10n, Level } from '../lib/types';

// lernmodule zur vm-200 (fiktiv). indonesische texte sind ki-übersetzungen, prüfung durch zada und yudhi steht aus

const l = (en: string, id: string, de: string): L10n => ({ en, id, de });

const q = (text: L10n, options: L10n[], correct: number, why: L10n): Question => ({ text, options, correct, why });

const module_ = (id: string, level: Level | undefined, guideId: string, title: L10n, questions: Question[]): LearnModule => ({ id, level, guideId, title, questions });

// anleitung, deren vr-training als simulierte praxisprüfung der stufe 3 gilt
export const EXAM_GUIDE_ID = 'vm-200-heating';

// zählt ein bestandenes vr-training dieser anleitung als praxisprüfung der stufe 3
export const isExamGuideId = (id: string): boolean => {
  const ins = LIBRARY.find((i) => i.id === id);
  return ins !== undefined && isExamTask(ins);
};

// maschinengruppe eines zertifikats: bei stufe 3 die maschine der praxisprüfung, sonst die des lernpfads.
// meine zertifikate, vollansicht, prüfseite und portal nutzen diese eine funktion
export function certificateModel(level: Level, examGuideId: string | undefined): MachineModel {
  const machineId = level === 3 ? LIBRARY.find((i) => i.id === examGuideId)?.machineId : undefined;
  return BUILTIN_MODELS.find((m) => m.id === machineId) ?? BUILTIN_MODEL;
}

export const REFRESHER_ID = 'refresher';

export const MODULES: LearnModule[] = [
  module_('care', 1, 'vm-200-cleaning', l('Cleaning and lockout', 'Pembersihan dan lockout', 'Reinigung und Lockout'), [
    q(
      l('What comes first before you clean the machine?', 'Apa yang dilakukan pertama sebelum membersihkan mesin?', 'Was kommt vor der Reinigung zuerst?'),
      [
        l('Open the guard hood', 'Membuka tutup pelindung', 'Die Schutzhaube öffnen'),
        l('Stop the machine, switch off the main switch and lock it', 'Menghentikan mesin, mematikan sakelar utama, dan menguncinya', 'Maschine stoppen, Hauptschalter ausschalten und sichern'),
        l('Start a test run', 'Memulai uji coba', 'Einen Testlauf starten'),
      ],
      1,
      l('The lockout is always step 1 of every guide.', 'Lockout selalu langkah 1 di setiap panduan.', 'Der Lockout ist immer Schritt 1 jeder Anleitung.'),
    ),
    q(
      l('Whose padlock secures the main switch?', 'Gembok siapa yang mengunci sakelar utama?', 'Wessen Schloss sichert den Hauptschalter?'),
      [
        l('The padlock of the person doing the work', 'Gembok milik orang yang mengerjakan', 'Das Schloss der Person, die die Arbeit macht'),
        l('Any padlock that is close by', 'Gembok apa saja yang ada di dekat mesin', 'Irgendein Schloss in der Nähe'),
        l('No padlock, a tag is enough', 'Tanpa gembok, cukup tanda saja', 'Kein Schloss, ein Schild reicht'),
      ],
      0,
      l('Your own padlock makes sure that nobody else switches the machine on.', 'Gembok sendiri memastikan tidak ada orang lain yang menyalakan mesin.', 'Mit dem eigenen Schloss schaltet niemand anderes die Maschine ein.'),
    ),
    q(
      l('How is the sensor lens cleaned?', 'Bagaimana cara membersihkan lensa sensor?', 'Womit wird die Sensorlinse gereinigt?'),
      [
        l('With a screwdriver', 'Dengan obeng', 'Mit einem Schraubendreher'),
        l('With a wet sponge', 'Dengan spons basah', 'Mit einem nassen Schwamm'),
        l('With a clean, dry, lint-free cloth', 'Dengan kain bersih, kering, dan tidak berbulu', 'Mit einem sauberen, trockenen, fusselfreien Tuch'),
      ],
      2,
      l('Sharp tools and moisture can damage the lens or cause E-204 again.', 'Alat tajam dan kelembapan dapat merusak lensa atau memicu E-204 lagi.', 'Scharfe Werkzeuge und Feuchtigkeit können die Linse beschädigen oder E-204 erneut auslösen.'),
    ),
  ]),
  module_('diagnosis', 2, 'vm-200-e204', l('Fault diagnosis E-204', 'Diagnosis gangguan E-204', 'Fehlerdiagnose E-204'), [
    q(
      l('What is often the cause of E-204 in humid air?', 'Apa penyebab E-204 yang sering terjadi pada udara lembap?', 'Was ist bei feuchter Luft oft die Ursache von E-204?'),
      [
        l('Moisture on the sensor lens', 'Embun pada lensa sensor', 'Feuchtigkeit auf der Sensorlinse'),
        l('A worn knife', 'Pisau yang aus', 'Ein verschlissenes Messer'),
        l('A cold sealing jaw', 'Rahang penyegel yang dingin', 'Eine kalte Siegelbacke'),
      ],
      0,
      l('Condensation on the lens hides the print mark from the light barrier.', 'Kondensasi pada lensa menutupi tanda cetak dari sensor.', 'Kondensation auf der Linse verdeckt die Druckmarke für die Lichtschranke.'),
    ),
    q(
      l('What is checked on the sensor cable?', 'Apa yang diperiksa pada kabel sensor?', 'Was wird am Sensorkabel geprüft?'),
      [
        l('Whether it can be pulled out with force', 'Apakah kabel bisa ditarik dengan kuat', 'Ob es sich mit Kraft herausziehen lässt'),
        l('Kinks, cracks and a firm, dry plug', 'Tekukan, retakan, serta konektor yang kuat dan kering', 'Knicke, Risse und ein fester, trockener Stecker'),
        l('Only the colour of the cable', 'Hanya warna kabel', 'Nur die Farbe des Kabels'),
      ],
      1,
      l('The cable is never pulled, a visual check is enough.', 'Kabel tidak boleh ditarik, pemeriksaan visual sudah cukup.', 'Am Kabel wird nicht gezogen, eine Sichtprüfung reicht.'),
    ),
    q(
      l('A step does not work. What is the next thing to do?', 'Sebuah langkah tidak berhasil. Apa yang dilakukan berikutnya?', 'Ein Schritt funktioniert nicht. Was ist als Nächstes zu tun?'),
      [
        l('Continue without this step', 'Lanjut tanpa langkah ini', 'Ohne diesen Schritt weitermachen'),
        l('Bypass the safety switch', 'Melewati sakelar pengaman', 'Den Sicherheitsschalter überbrücken'),
        l('Report the step and ask the local partner', 'Melaporkan langkah itu dan bertanya kepada mitra lokal', 'Den Schritt melden und den lokalen Partner fragen'),
      ],
      2,
      l('A report describes the machine and the step, never the person.', 'Laporan menjelaskan mesin dan langkah, bukan orangnya.', 'Eine Meldung beschreibt Maschine und Schritt, nie die Person.'),
    ),
  ]),
  module_('knife', 2, 'vm-200-knife', l('Replace the cutting knife', 'Mengganti pisau potong', 'Schneidmesser wechseln'), [
    q(
      l('When is the knife cover removed?', 'Kapan penutup pisau dilepas?', 'Wann wird die Messerabdeckung abgenommen?'),
      [
        l('While the machine runs slowly', 'Saat mesin berjalan pelan', 'Während die Maschine langsam läuft'),
        l('Only after the lockout', 'Hanya setelah lockout', 'Erst nach dem Lockout'),
        l('During the test cycle', 'Saat siklus uji', 'Beim Testzyklus'),
      ],
      1,
      l('The knife can only be touched when the machine is switched off and locked.', 'Pisau hanya boleh disentuh saat mesin mati dan terkunci.', 'Das Messer darf nur bei ausgeschalteter und gesicherter Maschine berührt werden.'),
    ),
    q(
      l('What protects your hands when you take out the old knife?', 'Apa yang melindungi tangan saat mengeluarkan pisau lama?', 'Was schützt die Hände beim Herausnehmen des alten Messers?'),
      [
        l('Cut-resistant gloves', 'Sarung tangan anti potong', 'Schnittfeste Handschuhe'),
        l('A paper towel', 'Tisu kertas', 'Ein Papiertuch'),
        l('Working quickly', 'Bekerja dengan cepat', 'Schnelles Arbeiten'),
      ],
      0,
      l('The blade is sharp even when it is worn.', 'Pisau tetap tajam walaupun sudah aus.', 'Die Klinge ist auch verschlissen noch scharf.'),
    ),
    q(
      l('Which knife is installed?', 'Pisau mana yang dipasang?', 'Welches Messer wird eingebaut?'),
      [
        l('Any knife of a similar size', 'Pisau apa saja dengan ukuran mirip', 'Irgendein Messer ähnlicher Größe'),
        l('The old knife after sharpening', 'Pisau lama setelah diasah', 'Das alte Messer nach dem Schärfen'),
        l('The knife with the part number from the app', 'Pisau dengan nomor part dari aplikasi', 'Das Messer mit der Teilenummer aus der App'),
      ],
      2,
      l('The part number in the app belongs to this machine.', 'Nomor part di aplikasi sesuai dengan mesin ini.', 'Die Teilenummer in der App gehört zu dieser Maschine.'),
    ),
  ]),
  module_('heating', 3, EXAM_GUIDE_ID, l('Replace the heating element (category C)', 'Mengganti elemen pemanas (kategori C)', 'Heizelement tauschen (Kategorie C)'), [
    q(
      l('Who may replace the heating element?', 'Siapa yang boleh mengganti elemen pemanas?', 'Wer darf das Heizelement tauschen?'),
      [
        l('Level 3 with a K3 licence, followed by an inspection by a master', 'Tingkat 3 dengan lisensi K3, lalu pemeriksaan oleh Meister', 'Stufe 3 mit K3-Lizenz, danach mit Kontrolle durch einen Meister'),
        l('Every technician after the lockout', 'Setiap teknisi setelah lockout', 'Jeder Techniker nach dem Lockout'),
        l('Level 2 without a licence', 'Tingkat 2 tanpa lisensi', 'Stufe 2 ohne Lizenz'),
      ],
      0,
      l('The task is category C with a red line.', 'Tugas ini kategori C dengan garis merah.', 'Die Aufgabe ist Kategorie C mit roter Linie.'),
    ),
    q(
      l('What is checked before you touch the heating element?', 'Apa yang diperiksa sebelum menyentuh elemen pemanas?', 'Was wird vor dem Berühren des Heizelements geprüft?'),
      [
        l('Only the film roll', 'Hanya gulungan film', 'Nur die Folienrolle'),
        l('Whether the conveyor runs', 'Apakah konveyor berjalan', 'Ob das Förderband läuft'),
        l('The jaws are cold and there is no voltage', 'Rahang sudah dingin dan tidak ada tegangan', 'Die Backen sind kalt und es liegt keine Spannung an'),
      ],
      2,
      l('Heat and voltage are the two dangers of this task.', 'Panas dan tegangan adalah dua bahaya dalam tugas ini.', 'Hitze und Spannung sind die beiden Gefahren dieser Aufgabe.'),
    ),
    q(
      l('When may production start again?', 'Kapan produksi boleh dimulai lagi?', 'Wann darf die Produktion wieder starten?'),
      [
        l('Right after the hood is closed', 'Segera setelah tutup ditutup', 'Direkt nach dem Schließen der Haube'),
        l('After a master has checked the work', 'Setelah Meister memeriksa pekerjaan', 'Nachdem ein Meister die Arbeit kontrolliert hat'),
        l('After the next shift', 'Setelah shift berikutnya', 'Nach der nächsten Schicht'),
      ],
      1,
      l('Red-line work counts only after the remote inspection.', 'Pekerjaan garis merah baru sah setelah pemeriksaan jarak jauh.', 'Arbeiten mit roter Linie zählen erst nach der Fernkontrolle.'),
    ),
  ]),
  module_(REFRESHER_ID, undefined, EXAM_GUIDE_ID, l('Refresher for service partners', 'Penyegaran untuk mitra servis', 'Auffrischung für Service-Partner'), [
    q(
      l('What does the partner add to an inspection request?', 'Apa yang ditambahkan mitra pada permintaan pemeriksaan?', 'Was ergänzt der Partner in der Anfrage zur Kontrolle?'),
      [
        l('Only a photo of the plant', 'Hanya foto pabrik', 'Nur ein Foto des Werks'),
        l('Measured values, part numbers and the K3 licence number', 'Nilai ukur, nomor suku cadang, dan nomor lisensi K3', 'Messwerte, Teilenummern und die K3-Lizenznummer'),
        l('The name of the technician who asked for help', 'Nama teknisi yang meminta bantuan', 'Den Namen des Technikers, der um Hilfe gebeten hat'),
      ],
      1,
      l('The proofs of the repair are attached automatically.', 'Bukti perbaikan dilampirkan otomatis.', 'Die Nachweise der Reparatur hängen automatisch an.'),
    ),
    q(
      l('The master requests a correction. What happens next?', 'Meister meminta koreksi. Apa langkah berikutnya?', 'Der Meister fordert eine Korrektur an. Wie geht es weiter?'),
      [
        l('The partner adds what is missing and sends the request again', 'Mitra melengkapi yang kurang dan mengirim permintaan lagi', 'Der Partner ergänzt, was fehlt, und sendet die Anfrage erneut'),
        l('The seal is withdrawn', 'Segel dicabut', 'Das Siegel wird entzogen'),
        l('The repair counts as accepted', 'Perbaikan dianggap disetujui', 'Die Reparatur gilt als abgenommen'),
      ],
      0,
      l('A correction is open work and does not count against the seal.', 'Koreksi adalah pekerjaan yang masih terbuka dan tidak dihitung untuk segel.', 'Eine Korrektur ist offene Arbeit und zählt nicht gegen das Siegel.'),
    ),
    q(
      l('What comes first in every repair, also for experienced partners?', 'Apa yang pertama dalam setiap perbaikan, juga bagi mitra berpengalaman?', 'Was steht bei jeder Reparatur am Anfang, auch für erfahrene Partner?'),
      [
        l('The order of spare parts', 'Pemesanan suku cadang', 'Die Bestellung der Ersatzteile'),
        l('The call with the master', 'Panggilan dengan Meister', 'Der Call mit dem Meister'),
        l('The lockout with a photo', 'Lockout dengan foto', 'Der Lockout mit Foto'),
      ],
      2,
      l('The lockout photo is always required.', 'Foto lockout selalu wajib.', 'Das Lockout-Foto ist immer Pflicht.'),
    ),
  ]),
];

export const moduleById = (id: string): LearnModule | undefined => MODULES.find((m) => m.id === id);
