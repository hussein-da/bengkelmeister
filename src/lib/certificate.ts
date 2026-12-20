// inhalt des qr-codes der demo-karte, nur ein text und keine prüf-url
export const certificatePayload = (level: number, date: Date): string =>
  `bengkelmeister-demo:cert:demo:vm-200:L${level}:${date.toISOString().slice(0, 10)}`;
