// github pages kennt keine spa-routen, deshalb dient die startseite auch als 404-seite
import { copyFileSync } from 'node:fs';

copyFileSync('dist/index.html', 'dist/404.html');
console.log('dist/404.html geschrieben');
