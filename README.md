# UxPlay Control

A small local web interface for starting and configuring [UxPlay](https://github.com/antimof/UxPlay).

## Requirements

- macOS
- Python 3
- UxPlay installed at `~/.local/bin/uxplay`

## Start

Open `Start UxPlay.command`. It starts the local controller and opens it in your browser at `http://127.0.0.1:8765`.

You can also run `python3 server.py` from this folder.

## Features

- Start and stop the UxPlay receiver
- Configure connection, video, audio, HLS, behavior, and diagnostics options
- Show inline errors for invalid values and options that do not work on macOS
- Show UxPlay startup and GStreamer pipeline errors, with related settings highlighted when identifiable
- Choose picture presets for balanced 1080p60, 4K/H.265 clarity, or lighter 720p60 playback
- Save custom presets in this browser

Presets do not save PINs or passwords. Resolution and frame rate are requests; the source device and network determine the actual stream.

The controller binds to `127.0.0.1` and is intended for use on the Mac running UxPlay.
