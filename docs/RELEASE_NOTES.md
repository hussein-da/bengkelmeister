# BengkelMeister 13.2

First public release, 20 December 2026.

## Features

- **3D guides** for five machines with a lockout photo as the first step. The next step stays locked until the proof is there.
- **Help in three tiers:** guide, local partner workshop, German service master.
- **Certificates in three levels** with a check page behind a QR code. The practical exam for level 3 is a passed VR training.
- **VR training** in the browser of the Meta Quest 3, also playable with a mouse or a finger.
- **Four roles:** technician, partner workshop, master and manufacturer.
- **Guide recorder** in VR for masters, and a live view that connects stage, phone and headset over a relay.
- **Field knowledge:** reports from repairs flow back to the manufacturer portal.
- **Three languages:** English, Indonesian and German, including prerecorded voice announcements.
- **Offline use:** the app and downloaded machines work without a network.

## Known limits

This is a working prototype, not a product.

- There is no login and no shared backend for the roles. All roles share the data of one device. The server holds only the relay, the certificate register and test results.
- The partner answers in the chat are prepared messages, and the video in the master call is a placeholder. Live voice exists only in the live view.
- Synchronization of offline data is simulated.
- The upload of a 3D model in the portal is simulated. Models are prepared with the scripts in `app/scripts/`.
- Translation and review of guides happened outside the app.
- Open Badges, export of the service log, ordering of parts and a separate distributor role are not built.
- Performance on entry-level phones has not been measured.
