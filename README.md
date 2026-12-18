# Gesture Tracking Light

Gesture Tracking Light turns held gestures, spoken phrases and the distance between two hands into lighting commands for an ETC Eos console. This program is developed for *How to Make the Air Obey*, a residency project by Liz Magic Laser and Ruth Estévez at Barnard's Movement Lab.

[![Gesture Tracking Light running in the Movement Lab](docs/media/hero-lab.gif)](docs/media/hero-lab.mp4)

▶ Click any preview to watch the full video.

| | |
| --- | --- |
| **Year** | Fall 2026 |
| **Context** | Barnard Movement Lab residency of Liz Magic Laser and Ruth Estévez |
| **Role** | Lighting designer in the collaboration; I proposed and built the interactive lighting system |
| **Tools** | MediaPipe · Vosk · Python · OSC · ETC Eos |

## Overview

I joined Liz Magic Laser and Ruth Estévez as a collaborator on *How to Make the Air Obey*. We study how politicians' hand gestures work like spells that can calm or stir a crowd.

This program lets a performer or visitor do the same with light. A held gesture or a spoken incantation calls a lighting look. Moving the hands apart fills the room with light, step by step, from the back wall toward the performer.

## Demos

| Gestures | Hands apart |
| --- | --- |
| [![Gesture recognition demo](docs/media/gestures.gif)](docs/media/gestures.mp4) | [![Hands apart demo](docs/media/hands-apart.gif)](docs/media/hands-apart.mp4) |
| ▶ Fire gesture, open palm, fist and ankh each call a look. | ▶ The distance between two hands sets how many of five light steps are on. |

Demoed in the lab with Liz Magic Laser, Ruth Estévez, Cori Kresge, Carisa Bledsoe, Sheyda Azar and Rachel Griesinger.

## System architecture

The browser page tracks held gestures and the distance between two hands with MediaPipe, and captures microphone audio. A Python bridge on the same laptop recognizes speech offline with Vosk. A held gesture or a spoken phrase calls a look, and hand spacing sets how many of five light steps are on. A safety layer can pause the output. The bridge sends each change as an OSC command over TCP to ETC Eos, which drives the Movement Lab's 18 lights.

![System diagram](docs/diagram/system-diagram.png)

[Diagram as PDF](docs/diagram/system-diagram.pdf)

## What triggers what

| Input | Look |
| --- | --- |
| Open palm | The performer turns red; one blue pool opens behind them |
| Fist | Everything goes out; the performer light dims |
| Fire gesture | The far end of the room burns red and cools to gold |
| Ankh pose | One bright column behind the performer |
| "Let there be light" | The whole depth of the room switches to daylight |
| "Abracadabra" | A zigzag of silver pools into the distance |
| "They shall not pass" | A hard red line behind the performer |
| "At my command" | A single file of cold columns |
| "Stand down" | One low amber pool is left |
| Two hands, moving apart | Five steps of light fill from the back wall toward the performer |

Channels, levels and colors for each look are in [docs/movement-lab-channel-looks.md](docs/movement-lab-channel-looks.md).

## Try it without a lighting console

[![Rehearsal mode screen recording](docs/media/rehearsal.gif)](docs/media/rehearsal.mp4)

▶ Rehearsal mode runs on any laptop with a camera and shows the lights in a 3D stage preview. Nothing is sent to a console.

1. Install 64-bit [Python 3.12](https://www.python.org/downloads/release/python-31210/).
2. Download this repository and extract it.
3. Double-click **Set up Gesture Tracking Light.bat** (Windows) or **Set up Gesture Tracking Light.command** (macOS). Stay online; it installs the speech packages and starts the program.
4. Open `http://127.0.0.1:8765/#session` in Chrome or Edge and choose **Start rehearsal**.
5. On the **Cue sheet** tab, load *How to Make the Air Obey*, then choose **Use these looks**.

After the first setup, use **Start Gesture Tracking Light**.

## Run it with ETC Eos

1. Connect the laptop to the console's network and open the show on the desk. Enable OSC receive and transmit over TCP port 3032, OSC 1.0 packet length.
2. On the **Console** tab, enter the console's IP address and choose **Test connection**.
3. On the **Session** tab, choose **Start console session** and confirm the console and show.
4. Run or skip the look checks, then choose **Go live**.

**Esc** or **Pause output** stops automatic output at any time. Keep the page visible; hiding it pauses output. If the console link drops, the program reconnects and waits for you to choose **Go live** again.

## Adapting it to another show

Each artist can choose the movements and phrases that belong in their piece, map them to lighting actions, and rehearse those mappings before running them on the console.

- **Cue sheet** assigns each gesture or phrase to an existing Eos cue, one channel, or a look of several channels.
- **Performer stands under light** moves every look with the performer.
- The looks are composed in `stage_looks.py`; the rig layout is in `web/assets/movement-lab-fixtures.json`.

For several operators sharing one bridge computer, see [shared live control](docs/shared-live-control.md).

## Development

```text
python -m unittest discover -s tests
node --test tests/*.mjs
```

Tests use simulated consoles and do not establish how the fixtures look. Camera models come from MediaPipe and speech models from Vosk; their sources and licenses are listed in `web/assets/` and the `speech-model.json` files.

## Credits

*How to Make the Air Obey* is a project by Liz Magic Laser and Ruth Estévez at the Barnard Movement Lab. Interactive lighting system and lighting design by Yueyi Lulu Wang.
