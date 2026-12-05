# UxPlay Control

A local Next.js and Tailwind CSS control panel for [UxPlay](https://github.com/antimof/UxPlay).

## Requirements

- macOS
- Python 3
- Node.js 20.9 or later and pnpm
- UxPlay installed at `~/.local/bin/uxplay`

## Develop

Install the JavaScript dependencies once:

```sh
pnpm install
```

Start the UxPlay API in one terminal and the Next.js development server in another:

```sh
python3 server.py
pnpm dev
```

Open `http://127.0.0.1:3000` while developing.

## Build and run

Build the static Next.js app and start the local Python server:

```sh
pnpm build
python3 server.py
```

The server opens `http://127.0.0.1:8765`. After building once, `Start UxPlay.command` also starts it for you. The app in `/Applications` serves its bundled static export.

## Features

- Start and stop the UxPlay receiver
- Configure connection, video, audio, HLS, behavior, and diagnostics options
- Set UxPlay's initial AirPlay volume from 0–100%; adjust active playback on the sending device
- Show inline errors for invalid values and options that do not work on macOS
- Show UxPlay startup and GStreamer pipeline errors, with related settings highlighted when identifiable
- Choose picture presets for balanced 1080p60, 4K/H.265 clarity, or lighter 720p60 playback
- Save custom presets in this browser

Presets do not save PINs or passwords. Resolution and frame rate are requests; the source device and network determine the actual stream.

The Python controller binds to `127.0.0.1`. Development requests are accepted only from the local Next.js origins on port 3000.
