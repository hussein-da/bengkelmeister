<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.png">
    <img src=".github/assets/banner-light.png" width="100%" alt="BengkelMeister. Maintenance know-how from Germany, in the hands of technicians in Indonesia">
  </picture>
</p>

<p align="center">
  BengkelMeister turns the know-how of German service masters into step-by-step 3D and VR guides that technicians in Indonesia can follow offline, in their own language.
</p>

<p align="center">
  <a href="https://github.com/hussein-da/bengkelmeister/actions/workflows/ci.yml"><img src="https://github.com/hussein-da/bengkelmeister/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-1f4fd1?style=flat" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/React-19-1f4fd1?style=flat&logo=react&logoColor=white" alt="React 19">
  <img src="https://img.shields.io/badge/Three.js-3D-1f4fd1?style=flat&logo=threedotjs&logoColor=white" alt="Three.js">
  <img src="https://img.shields.io/badge/WebXR-Quest_3-1f4fd1?style=flat&logo=webxr&logoColor=white" alt="WebXR on Meta Quest 3">
  <img src="https://img.shields.io/badge/PWA-offline-1f4fd1?style=flat&logo=pwa&logoColor=white" alt="Progressive web app, works offline">
  <img src="https://img.shields.io/badge/TypeScript-strict-1f4fd1?style=flat&logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/tests-1202_passing-1f4fd1?style=flat" alt="1202 tests passing">
  <img src="https://img.shields.io/badge/version-13.2-1f4fd1?style=flat" alt="App version 13.2">
</p>

<p align="center">
  <a href="#why">Why</a> ·
  <a href="#features">Features</a> ·
  <a href="#roles">Roles</a> ·
  <a href="#vr-training">VR training</a> ·
  <a href="#tech-stack">Tech stack</a> ·
  <a href="#getting-started">Getting started</a> ·
  <a href="#team">Team</a>
</p>

<p align="center">
  <img src=".github/assets/screenshots/technician-home.webp" width="255" alt="Start page of the technician with the button Scan machine">
  <img src=".github/assets/demo.gif" width="255" alt="A technician scans the nameplate of a machine, secures the mains plug in the 3D guide, completes the step and opens the certificate">
  <img src=".github/assets/screenshots/master-overview.webp" width="255" alt="Overview of the master with inspections, calls and recordings">
</p>

## Why

When a German machine stops in an Indonesian plant, the plant waits for the distributor in Jakarta and often for a technician who has to fly in from Singapore or Germany. Few local experts know these machines, and many of the German service masters who do are close to retirement. The EU–Indonesia trade agreement (IEU-CEPA), to be applied provisionally from the start of 2027, removes most tariffs on German machines, but it does not close this service gap.

## Features

<table>
  <tr>
    <td width="33%" valign="top"><kbd>GUIDE</kbd><br><br><b>3D guides with safety lock</b><br>Every repair starts with a lockout photo, and the next step stays locked until the proof is there.</td>
    <td width="33%" valign="top"><kbd>HELP</kbd><br><br><b>Help in three tiers</b><br>The guide comes first, then a certified local workshop, then the master in Germany.</td>
    <td width="33%" valign="top"><kbd>CERTIFY</kbd><br><br><b>Certificates in three levels</b><br>Technicians earn levels that decide which repairs they may do, and a QR code leads to the check page.</td>
  </tr>
  <tr>
    <td width="33%" valign="top"><kbd>TRAIN</kbd><br><br><b>VR training on Meta Quest 3</b><br>Technicians practice the repair on a machine in real size, directly in the headset browser.</td>
    <td width="33%" valign="top"><kbd>OFFLINE</kbd><br><br><b>Offline-first PWA</b><br>The app and downloaded machines, including 3D models and voice, work without a network.</td>
    <td width="33%" valign="top"><kbd>LANGUAGE</kbd><br><br><b>English, Bahasa Indonesia, German</b><br>Every text and voice announcement exists in all three languages.</td>
  </tr>
</table>

### How it works

```mermaid
flowchart LR
  A["Master<br>records the repair"] --> B["Manufacturer<br>publishes the guide"]
  B --> C["Technician<br>repairs with the 3D guide"]
  C -->|stuck| D["Help<br>local partner, then master"]
  D --> C
  C --> E["Inspection<br>master checks critical work"]
  E --> F["Certificate<br>level 1 to 3"]
  C -->|field knowledge| B
```

## Roles

<table>
  <tr>
    <th width="25%">Technician</th>
    <th width="25%">Master</th>
    <th width="25%">Partner workshop</th>
    <th width="25%">Manufacturer</th>
  </tr>
  <tr>
    <td valign="top">Scans the machine, follows the guide, proves each critical step and earns certificates.</td>
    <td valign="top">Records guides in VR, helps in booked calls and inspects critical repairs from Germany.</td>
    <td valign="top">Supports plants nearby in Bahasa Indonesia and carries out authorized repairs.</td>
    <td valign="top">Manages machines, partners and certificates and learns from field reports.</td>
  </tr>
  <tr>
    <td align="center"><img src=".github/assets/screenshots/technician-home.webp" width="170" alt="Start page of the technician with the button Scan machine"></td>
    <td align="center"><img src=".github/assets/screenshots/master-overview.webp" width="170" alt="Overview of the master with inspections, calls and recordings"></td>
    <td align="center"><img src=".github/assets/screenshots/partner-overview.webp" width="170" alt="Overview of the partner workshop with new requests and seals"></td>
    <td align="center"><img src=".github/assets/screenshots/manufacturer-overview.webp" width="170" alt="Overview of the manufacturer with machines, workshops and certified technicians"></td>
  </tr>
</table>

## VR training

<p align="center">
  <img src=".github/assets/screenshots/vr-training.webp" width="820" alt="VR training on the BS-1: the task panel asks the trainee to pull the mains plug and put it on the red ring, with the open control cabinet behind it">
</p>

- **Seated mode:** every part comes within reach, so the training works from a chair.
- **Grab and place:** a part counts as placed within 10 cm and 20° of its target.
- **Lockout before work, with a hazard zone alarm:** the machine runs until it is locked out, and reaching into the hazard zone too early triggers an alarm.
- **Scoring:** trainees pass with at least 80% of the steps and a correct lockout.

No headset at hand? The same training runs with a mouse or a finger.

## Screenshots

<table>
  <tr>
    <td align="center" width="33%"><img src=".github/assets/screenshots/guide-lockout.webp" width="230" alt="3D guide for the drive belt of the BS-1 at the lockout step, with a warning and the button Take lockout photo"><br><sub>3D guide, lockout step</sub></td>
    <td align="center" width="33%"><img src=".github/assets/screenshots/help-tiers.webp" width="230" alt="Help page with three tiers: guides, local partner, master in Germany"><br><sub>Help in three tiers</sub></td>
    <td align="center" width="33%"><img src=".github/assets/screenshots/certificate.webp" width="230" alt="Personal certificate of level 2 with a silver medal"><br><sub>Certificate, level 2</sub></td>
  </tr>
</table>

<p align="center">
  <img src=".github/assets/screenshots/manufacturer-portal.webp" width="820" alt="Manufacturer dashboard with pilot targets, reported causes and field knowledge by machine, region and condition"><br>
  <sub>Manufacturer portal, field knowledge</sub>
</p>

## Tech stack

| Choice | Reason |
| --- | --- |
| React 19, TypeScript | One typed code base for four roles, from phone to headset |
| Three.js, React Three Fiber | 3D scenes built from the same components as the interface |
| WebXR with `@react-three/xr` | VR in the headset browser, without an app store |
| Vite, Workbox | Fast builds and a service worker for offline use |
| Tailwind CSS 4 | Design tokens for light mode, dark mode and manufacturer colors |
| i18next | Three languages, with tests for missing keys |
| IndexedDB | Photos and repairs stay on the device |
| Node.js, `ws` | Small server for the live relay and the certificate register |
| Vitest | Tests for safety rules, scoring, texts and color contrast |

## Getting started

You need Node.js 26 (see [app/.nvmrc](app/.nvmrc)).

```bash
git clone https://github.com/hussein-da/bengkelmeister.git
cd bengkelmeister/app
npm ci
npm run dev
```

Open https://localhost:5173 and accept the self-signed certificate. WebXR needs HTTPS, so a headset in the same network can use the network address that the server prints.

Run these commands in `app/` as well:

```bash
npm test         # run all tests
npm run build    # type check, app and server build
npm start        # serve the build on http://localhost:3000
```

No environment variables are needed for local use. Options for the server are listed in [app/.env.example](app/.env.example).

### Project structure

```text
├── app/
│   ├── src/
│   │   ├── screens/      pages of the four roles
│   │   ├── components/   shared interface parts
│   │   ├── scene/        3D machines, guides and VR training
│   │   ├── lib/          rules and logic, with tests
│   │   ├── data/         machines, guides and learning modules
│   │   ├── state/        settings, sessions, offline storage
│   │   └── i18n/         texts in English, Indonesian and German
│   ├── server/           production server and live relay
│   ├── content/          source texts and model recipes per machine
│   ├── public/           3D models, voice files and icons
│   └── scripts/          content pipeline and checks
├── docs/                 credits and release notes
└── .github/              CI, contribution guide, security policy, images
```

### Live demo

A hosted version is available for reviewers on request.

## Team

| Name | Role | University |
| --- | --- | --- |
| Rukiye Sentürk | Project lead, Germany | Hochschule Ruhr West |
| Yudhi Nugroho Adi | Project co-lead, Indonesia | Telkom University |
| Hussein Daoud | Budget, risk and safety, VR recorder | Hochschule Ruhr West |
| Muhammad Farrell Alaric Zada | Requirements and design | Telkom University |
| Bako Yassin | Development and testing | Hochschule Ruhr West |

Supervised by Prof. Dr. Jan M. Pawlowski. Created in the course Global Information and Knowledge Management (GIKM), a Collaborative Online International Learning (COIL) project of Hochschule Ruhr West and Telkom University, winter semester 2026/27.

> [!NOTE]
> Student project. Manufacturers, machines and serial numbers are invented; no real brands are shown. The [release notes](docs/RELEASE_NOTES.md) list the known limits of the prototype.

## Credits

The 3D models, the font, the map data and the voice announcements come from third parties. Authors, links, licenses and changes are listed in [CREDITS.md](docs/CREDITS.md).

## License

The source code is released under the [MIT License](LICENSE). Third-party assets keep the licenses named in [CREDITS.md](docs/CREDITS.md).
