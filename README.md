# ObjectBuilder Studio — Open Tibia DAT/SPR Asset Editor

A modern desktop successor to [Object Builder](https://github.com/punkice3407/ObjectBuilder), focused on Open Tibia, OTServ, OTCv8, PXG, and PokeTibia DAT and SPR assets.

This repository is a new implementation. The original Object Builder project remains the behavioral reference and is licensed under the MIT License.

## Preview

![ObjectBuilder Studio editing Open Tibia, OTCv8, PXG, and PokeTibia DAT/SPR assets](./previewimage.gif)

## Download and quick start

Download the latest Windows x64 build from [GitHub Releases](https://github.com/NesDevr/objectbuilder-studio/releases/latest):

- **Setup** installs ObjectBuilder Studio and creates optional shortcuts.
- **Portable** runs without installation.

The binaries are currently unsigned, so Windows may display a Microsoft Defender SmartScreen warning. Verify the SHA-256 checksums published with the release before running a download.

1. Back up the client assets you intend to edit.
2. Start ObjectBuilder Studio and choose a folder containing exactly one `.dat` and one `.spr` file.
3. Select the format options appropriate for the client and review the detected headers.
4. Browse or edit objects and sprites.
5. Use **Save As** to export into a separate directory. Source assets are never overwritten directly.

## Supported formats

- Open Tibia, OTServ, OTCv8, PXG, and PokeTibia DAT/SPR assets
- standard or 32-bit DAT category counts
- standard or 32-bit sprite IDs
- RGB or transparency-enabled sprite payloads
- optional improved-animation records and frame groups
- items, outfits, effects, and missiles using the implemented 10.10–10.56 property model

Format options are explicit because signatures alone do not identify every custom client layout.

## Known limitations

- prebuilt releases currently target Windows x64 only
- binaries are not yet code-signed
- OTB editing and some original Object Builder subsystems are not implemented
- custom or unsupported DAT properties fail with a detailed parser error instead of being skipped
- real-client coverage is strongest for the verified large OTCv8/PXG format; keep backups when testing other variants

## Implemented application

- secure Electron main/preload/renderer boundary
- native client-folder picker
- real DAT and SPR header inspection
- independent toggles for 32-bit DAT counts and 32-bit sprite IDs
- PXG-ready defaults
- responsive sprite-workbench interface
- complete read-only DAT parsing for items, outfits, effects, and missiles
- paged real-object browsing and composed spatial previews
- an original Object Builder-inspired desktop editor layout
- canonical property editing plus object add, duplicate, remove, and undo/redo
- deterministic DAT writing with semantic round-trip verification
- append-only SPR replacement writing with 32×32 PNG import/export
- versioned object bundle import/export and ID/property/sprite-reference search
- safe paired DAT/SPR export to an explicit directory with backups and rollback
- offline UI resources and Windows unpacked, NSIS installer, and portable packaging
- 100-object pages with first/previous/page/next/last navigation and list/grid modes
- timed animation playback, speed controls, film roll, working zoom, and pixel grid
- boundary-protected pixel shifting and validated object sprite-sheet cutting/import/export
- Quick Save, shared-workspace windows, bulk sprite replacement, and explicit Export All operations

## Build from source

```powershell
npm install
npm run dev
npm run test
npm run build
npm run package:dir
npm run smoke:packaged
npm run dist
```

Use a current Node.js 22 or 24 release. `npm run dist` creates the NSIS installer and portable executable in `release/`.

The application parses the verified PXG DAT incrementally to its exact boundary and browses the 1.80 GB SPR through an on-demand decoder, a 1 MiB LRU cache, and a virtualized list/grid interface. Layer/pattern/frame and outfit-color previews are implemented. Source assets are read-only; saved output is written to a separate directory and verified before installation.

Portable object files follow [OBJECT_BUNDLE_SCHEMA.md](./OBJECT_BUNDLE_SCHEMA.md). Generated Windows artifacts are placed in `release/`.

The independent implementation is not yet a complete clone of every original subsystem. OTB and additional client-version support remain future work.
