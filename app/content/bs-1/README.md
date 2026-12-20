# BS-1 (Workshop Bandung): where the files go

This folder holds the material for the real machine from the workshop in Bandung. The app shows it as **BS-1 (Werkstatt Bandung)**, serial number **BS1-0001**. Until the files are here, the app shows a simple placeholder.

**Before you start**

- Written OK from the workshop owner.
- **No brand names, logos or type plates** in scans, photos or videos. Cover them with tape or a sheet of paper.
- **No recognisable faces.** Hands are fine.
- Mechanics who appear in the video sign the consent form.
- The machine is **switched off and unplugged** while you scan and take photos.

## Folders and file names

Lowercase, no spaces, hyphen inside a name, underscore between parts. Put the files exactly here:

```
content/bs-1/
  scan/
    scan_full_raw.glb        whole machine, covers closed
    scan_open_raw.glb        same, with the maintenance cover open (optional)
    part_<name>_raw.glb      each part that is taken out or moved, scanned alone
  photos/
    overview_front.jpg  overview_left.jpg  overview_right.jpg  overview_back.jpg  overview_top.jpg
    s01_before.jpg  s01_after.jpg     one or two photos per step (01, 02, …)
    s01_plug.jpg    s01_lock.jpg      the lockout
    part_<name>.jpg                   each part, same name as in the scan
    qr_place.jpg                      where the QR code will go
  video/
    maintenance_full.mp4     the whole maintenance once, without cuts
    s03.mp4                  optional: one short clip per step, at most 20 seconds
  texts/
    steps.csv                one row per step (see below)
    faults.csv               typical faults (see below)
    glossary.csv             words the mechanics really use
    machine.txt              type of machine, power supply, lockout today, how often the maintenance is done
```

**Part names** must be one of these (Bahasa or English): `plug` / `steker`, `cover` / `penutup`, `ptfe-belt` / `teflon`, `heater` / `pemanas`, `cooler` / `pendingin`, `conveyor`, `controller`. If the machine has other parts, write them in `machine.txt`, the HRW team adds them.

## 3D scan (Polycam or RealityScan)

- Export **GLB** in full quality. We make it smaller.
- Walk around the machine slowly twice, once low and once high. Even light, no direct sun.
- Put a ruler or an A4 sheet next to the machine in one scan, so we know the scale. Also write width, depth and height of the machine in cm and the height of the table into `machine.txt`.
- Parts: scan each part alone on a table, `part_cover_raw.glb`, `part_ptfe-belt_raw.glb` and so on.

## Photos and video

- Photos: phone camera, JPG, landscape, sharp, no flash on metal, the part in the middle. The app makes them smaller and removes all metadata (also the GPS position).
- A photo belongs to a step when its name starts with `s` and the step number: `s03_before.jpg`, `s03_after.jpg`. Other photos are kept for us, but not shown in the app.
- Video: MP4, 1080p, phone held horizontally. Clips per step at most 15 MB.

## steps.csv

Save from Excel or Google Sheets as **CSV UTF-8**. Comma or semicolon both work. Template: [`texts/steps.example.csv`](texts/steps.example.csv).

| Column | Content |
| --- | --- |
| `step` | 1, 2, 3 … (5–8 steps). Step 1 is always the lockout |
| `title_id`, `text_id`, `safety_id` | Bahasa Indonesia, as the mechanic says it, at most two short sentences, with "Anda" |
| `title_en`, `text_en`, `safety_en` | the same in simple English |
| `title_de`, `text_de`, `safety_de` | optional, the HRW team adds German |
| `part` | part name, see above |
| `tool` | type of tool, no sizes |
| `proof` | photo needed? `yes` / `ya` / `no` |
| `minutes` | typical time for this step |
| `common_mistake` | what goes wrong at this step |

## faults.csv

Template: [`texts/faults.example.csv`](texts/faults.example.csv). Columns: `symptom_id`, `symptom_en`, `cause`, `what_the_mechanic_does`, `step`.

## For the HRW team: import

Scans, photos and videos stay on your computer (git ignores `scan/`, `photos/` and `video/`). Only the smaller results go into the repo.

1. Copy the shared folder into `prototype/content/bs-1/` (same subfolders).
2. Check `config.json`: part names, position of each part on the scan (metres, y up, front is +z), camera per part, which parts move in which step (`moves`), where the plug goes for the lockout (`lockout.plugTarget`), the tool per step (`tools`) and the scan position (`backdrop`).
3. Run:

   ```bash
   cd prototype
   node scripts/import-content.mjs bs-1
   npm test
   npm run build
   ```

   The import makes the scan smaller (`scripts/prepare-model.mjs`: at most 100,000 triangles, textures at most 2048 px as WebP, quantised, no Draco or Meshopt), converts the photos (1280 px, WebP, no metadata) and writes `src/data/content/bs-1.json`. `npm test` checks the guide with the same rules as the app and that every file exists.
4. Read the hints of the import (missing German texts, photos without a step, parts not back in place at the end).
5. Commit `src/data/content/bs-1.json`, `public/machines/bs-1/` and `public/models/bs-1*.glb`, then push.

Only the scan: `node scripts/prepare-model.mjs content/bs-1/scan/scan_full_raw.glb bs-1`. Without the scan, for text changes only: `node scripts/import-content.mjs bs-1 --skip-model`.
