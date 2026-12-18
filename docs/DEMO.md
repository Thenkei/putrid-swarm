# Putrid Swarm · Windows demo

The demo lasts two nights and the following orchard chapter. A death can end it earlier. Continue on Tuesday returns to a newspaper with the run's totals. Replaying a chapter uses a separate copy. The normal web build keeps the seven-night campaign.

## Local build

Use Windows x64, PowerShell 7, Node and the project's pnpm dependencies. The build uses the .NET Framework compiler installed under the Windows directory. The first build fetches a pinned Microsoft WebView2 SDK from NuGet and checks its SHA-256. The player needs .NET Framework 4.8 and the Microsoft Edge WebView2 Runtime on their machine.

```powershell
pnpm install --frozen-lockfile
pnpm test
./tools/build-demo.ps1 -Smoke
```

The build prints the path and hash of a ZIP in a new timestamped folder under `release`. Extract the archive and run `PutridSwarmDemo.exe`. The launcher serves the packaged game through a private virtual host. No local server is required. The demo profile, settings, automatic saves and newspaper live under `%LOCALAPPDATA%\PutridSwarm\Demo`. They are independent of browser saves. F11 toggles fullscreen. Alt + F4 quits.

## Verification

The smoke check starts a game, closes it and resumes it in a second process. It compares campaign seeds and leaves two screenshots in a new temporary profile. To check a copy extracted elsewhere, run the following from the project root, pointing `$folder` at the directory containing the executable.

```powershell
./tools/check-demo.ps1 -Executable "$folder\PutridSwarmDemo.exe"
node --import tsx tools/demo-check.mjs "$folder/game" node_modules/demoQA
node --import tsx tools/orchard-play-check.mjs "$folder/game" node_modules/orchardQA spared,maimed,throat,turned,bled,replay --demo
```

The second check opens two post-orchard saves in Chrome, one in each language. It checks the end card, replay exit, newspaper count and persistence.

The orchard check starts from Tuesday morning and plays all five outcomes through the controls. It checks the two clues, the countdown, the return after each failure, the newspaper and replay save isolation. It runs in a separate Chrome profile using a keyboard and mouse at 1280 × 720, 1366 × 768 and 1920 × 1080. For the full campaign, replace the game directory with the preview URL and omit `--demo`.

To exercise the working yard on a local development server, run these checks with the server URL.

```powershell
node tools/yard-light-check.mjs http://127.0.0.1:5173/ node_modules/yardQA
node tools/week-check.mjs http://127.0.0.1:5173/ node_modules/weekQA
node tools/yard-controls-check.mjs http://127.0.0.1:5173/
```

## Before a Steam playtest

- Run an uninterrupted game through both nights on a second Windows PC. Try 1280 × 720, a scaled desktop, both languages, muted audio, fullscreen, focus loss and a restart mid-outing.
- Verify controls on the desk, the orchard's fatal and surviving outcomes, replay exit and a fresh start after completion. Check the existing profile again after installing an updated build.
- The demo boundary is part of scene navigation. Later artwork and code still ship in the package. Review asset rights, spoilers, third-party notices, executable signing and runtime installation before public distribution.
- Use only the contents of the game folder containing the EXE, DLLs, notices, README and `game` subdirectory as the Windows payload. Keep the unpacked SDK and QA profiles out of it. Set the launch target to `PutridSwarmDemo.exe`. Choose actual app and depot IDs in the release account and test the installed copy on a private branch.

This repository contains no publishing credentials, Steamworks integration or upload step.
