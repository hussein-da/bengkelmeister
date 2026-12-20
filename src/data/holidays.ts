// feiertage, an denen es keine meister-slots gibt

// feste feiertage als monat-tag, deutschland nur bundesweite
export const FIXED_HOLIDAYS = {
  // neujahr, tag der arbeit, tag der deutschen einheit, weihnachten
  de: ['01-01', '05-01', '10-03', '12-25', '12-26'],
  // neujahr, tag der arbeit, pancasila, unabhängigkeit, weihnachten
  id: ['01-01', '05-01', '06-01', '08-17', '12-25'],
} as const;

// abstand zum ostersonntag in tagen
export const EASTER_HOLIDAYS = {
  // karfreitag, ostermontag, christi himmelfahrt, pfingstmontag
  de: [-2, 1, 39, 50],
  // karfreitag, christi himmelfahrt
  id: [-2, 39],
} as const;

// islamische, chinesische, hinduistische und buddhistische feiertage indonesiens und cuti bersama als jahr-monat-tag.
// quelle: SKB 3 Menteri zu hari libur nasional und cuti bersama, 2026 (nr. 1497/2/5 von 2025) und 2027 (nr. 1205/3/2 von 2026),
// veröffentlicht von setneg.go.id. nicht enthalten sind die tage, die schon über FIXED_HOLIDAYS und EASTER_HOLIDAYS laufen.
// idulfitri und iduladha 2027 legt das religionsministerium noch per beschluss fest, die tage stehen so im SKB.
// für 2028 und später fehlt der SKB, dann nachtragen
export const MOVABLE_HOLIDAYS_ID: string[] = [
  // 2026
  '2026-01-16', // isra mikraj
  '2026-02-16', // cuti bersama imlek
  '2026-02-17', // imlek
  '2026-03-18', // cuti bersama nyepi
  '2026-03-19', // nyepi
  '2026-03-20', // cuti bersama idulfitri
  '2026-03-21', // idulfitri
  '2026-03-22', // idulfitri
  '2026-03-23', // cuti bersama idulfitri
  '2026-03-24', // cuti bersama idulfitri
  '2026-05-15', // cuti bersama kenaikan yesus kristus
  '2026-05-27', // iduladha
  '2026-05-28', // cuti bersama iduladha
  '2026-05-31', // waisak
  '2026-06-16', // tahun baru islam
  '2026-08-25', // maulid nabi
  '2026-12-24', // cuti bersama natal
  // 2027
  '2027-01-05', // isra mikraj
  '2027-02-05', // cuti bersama imlek
  '2027-02-06', // imlek
  '2027-03-08', // nyepi
  '2027-03-09', // cuti bersama idulfitri
  '2027-03-10', // idulfitri
  '2027-03-11', // idulfitri
  '2027-03-12', // cuti bersama idulfitri
  '2027-03-15', // cuti bersama idulfitri
  '2027-03-25', // cuti bersama wafat yesus kristus
  '2027-05-17', // iduladha
  '2027-05-18', // cuti bersama iduladha
  '2027-05-19', // cuti bersama waisak
  '2027-05-20', // waisak
  '2027-06-06', // tahun baru islam
  '2027-08-15', // maulid nabi
  '2027-12-24', // cuti bersama natal
  '2027-12-26', // isra mikraj
];
