# Live Sketch

Open [Live Sketch](https://tools.idep.workers.dev/live/) in Helium or Chrome. Allow local network and microphone access when prompted. Local voice starts automatically. The [offline version](http://127.0.0.1:8766/) works without Internet in Local mode. Each address has separate browser permissions, saved sketches and undo history. Use the same address throughout a take.

## Mac companion

Run `./live/install-mac.sh` from `idep-tools` once on each Mac. The installer needs the sibling `../wireframe` checkout with its dependencies installed (`npm ci` there), Node, macOS 27, Xcode and English speech recognition. It compiles the readers and installs a private copy of the app under `~/Library/Application Support/IDEP Live Sketch`. The per-user LaunchAgent `work.idep.live-sketch` starts at login and serves only `127.0.0.1:8766`. Stop any previous development server on that port first. To update the offline copy or native code, run the installer again. To remove it, run `./live/install-mac.sh --uninstall`.

Cloudflare serves the interface built by `node live/build-site.mjs` on deploy. The SDK, models, finished cover image and native helpers stay on your Mac. Local voice requires no API key. Only the production site and the local app can make browser requests to the readers. Realtime still sends audio and slide information to OpenAI when enabled and reads the key from the original checkout. The optional comparison readers also use the checkout.

If the connection fails, check site permissions, open the [companion status](http://127.0.0.1:8766/health), and retry. Check `~/Library/Application Support/IDEP Live Sketch/companion.log` for launch errors. For development alongside the installed copy, run `PORT=8767 node live/server.mjs` and open http://127.0.0.1:8767/. Use `node live/check-hosted.mjs` to test production, `--local` for the offline version, or `--preview` after building the static site. Add `--speech` to draw a circle and convert it with a synthesized voice command through a virtual microphone.

## Rehearsal

1. Disconnect the Neo pen from Paper Notes, Wireframe and Neo Studio. Choose **Connect pen** and select the pen. Write on Ncode paper, or draw directly on the preview with a pointer.
2. **Sketch** opens on blank paper the first time. Write and draw in any order. Pausing or lifting the pen leaves everything in ink. The pen uses one scale for the page, even when you pause. To set the writing area, start with a wide rectangle on blank paper.
3. Say **“Let’s make these into circles like our stickers”** or click **Make stickers** to convert separate loops into 86 px stickers where you drew them. Say **“Add a bunch more”** to scatter extra stickers around the originals. The two commands are independent.
4. Say **“Use Helvetica”**, choose a font, or press Enter to typeset handwriting. Sketch reads physical lines separately and keeps likely wraps in a single editable block. Separate circles stay in ink until you request stickers. Open **Edit** to correct text. For IDEP, say **“Use the full form”** after typesetting.
5. **Present → Audience window** opens a clean second window. Double-click it for full screen. **Undo** (⌘Z) restores ink after a conversion or removes the most recent batch of extra stickers. Reset keeps the font. The cover and its undo history are stored in IndexedDB in this browser. Refresh restores the cover and starts Local voice. **Present** reopens the audience view. Reset is undoable. Clearing site data for this local origin erases saved work.

In **Settings → Writing mode**, **Free text** aligns the typeset lines to a left margin. **Guided cover** follows the opening slide. Write **Mark-making for creative thinking**, **Neha + Ananmay**, then **IDEP**, requesting a font after each phrase. Choosing a font transcribes the actual ink. Press Enter in this mode to insert the prepared cue manually.

## Present the cover

For a handoff to Figma, put Live Sketch in the first browser tab and the Figma presentation on slide 2 in the second. Make the browser window full screen and share that window. Choose **Present → Fill tab** in Live Sketch. Press **⌘2** to switch to Figma. Press **⌘1** to return and **Esc** to edit. For a standalone presentation, choose **Present → Full screen**.

Switching away from the Live Sketch tab or minimizing its window stops voice, cancels pending requests and releases the microphone. Returning to the tab resumes the previous voice mode if it was listening, including a fresh paid connection if you selected Realtime. An explicit **Mute** or **Stop listening** stays in effect across tab changes. Pen recording continues until you stop and save.

**Show finished cover** switches both windows to the saved [Figma cover](https://www.figma.com/slides/BUGv6JtGfqxt2iQaqpK3Xf). **Back to sketch** restores the live drawing. Press **M** to mute before moving on to the rest of the deck in Figma.

For a rehearsal, draw a frame or choose **Skip frame** before writing. Ask for a font. To transcribe the last line yourself, choose **Enter text**. Draw several loops and say “Make these stickers”, “Add twelve on the right”, then “Half as many, and make those blue”. Draw a new loop and say “Undo that”. The twelve come back and the new ink stays.

**Edit** opens text and sticker controls once the cover has text or stickers. Choose **New batch** to add stickers manually. These controls work offline.

## Arrange text

In Sketch, write several lines and press **Enter** or ask for a font once. Text starts at 72 px. Writing near the left edge snaps to the 120 px margin. Further across the slide, nearby left edges form their own column. Close lines get a 16 px gap that survives font changes and corrections. Large blank areas stay open. Short labels remain independently editable. Use **Free** to release a column. Open **Edit** and check the lines you want to change. These controls stay in the presenter window.

- **Left**, **Center** and **Right** line up the selected blocks while preserving their vertical positions. **Center on slide** moves the whole selection as a unit.
- **Column** and **Row** keep the blocks independently editable in a CSS flex layout. Gap and size use slide pixels. The initial gap is 16 px. Long rows scale down together to fit the slide. **Free** releases the blocks where they are.
- In Realtime try “Stack the last two lines with a 24 pixel gap”, “Right align them”, “Make that a row” and “Center that group on the slide”. A group keeps its spacing through text and font changes. Moving one member separately releases the group.
- For a rehearsal without voice, select two text blocks, choose **Column**, set the gap and edit either block. Press Shift+Enter to add a line. The other block should move with it. Use ⌘Z to undo.

The slide uses a 1920 × 1080 HTML text layer inside the SVG. Strokes, stickers and the Realtime preview use the same slide coordinates. The browser measures draft edits using the same layout it renders in the presenter and audience windows.

## Voice

Live Sketch opens in **Local** and requests the microphone when the tab becomes visible. Wait for **Listening…** before speaking. Local uses the browser’s bundled speech detector, Mac transcription, PencilKit and browser OCR. It works without an API key. Commands run silently. Live Sketch keeps handwriting and circles as ink until you request a conversion.

| Try saying | Result |
| --- | --- |
| “Use ABC Areal” or “Typeset this” | Convert the current writing. Separate circles stay in ink. |
| “Make these stickers” | Turn the loops into stickers where you drew them. |
| “Add twelve on the right” then “Half as many” | Create a batch, then reduce that batch to six. |
| “Make those blue” then “Undo that” | Recolor the selected batch, then restore it. |
| “Make the title bigger” then “A little bit more” | Grow the top line, then nudge its size again. The second phrase expires after 6.5 seconds or an intervening stroke or manual edit. |
| “Move the names up a little” | Move the byline up 16 pixels. |
| “Use the full form” | Expand IDEP, keeping every sticker in place. |

Local recognizes common editing phrases. It doesn't infer arbitrary instructions. For a correction, name the target and say the whole replacement, such as “The title should read Thinking with tools.” Local counts text blocks from top to bottom. A new pen stroke during recognition stays separate from the earlier request.

In **Fill tab**, **Full screen** or the audience window, **T** typesets ink, **S** makes stickers, **+** adds more and **E** expands IDEP. **M** mutes or resumes the microphone. The shortcuts target the existing controls. The Add more button scatters up to 72. The spoken “add a bunch more” adds up to 28. Exact spoken quantities are all or nothing.

### Optional Realtime mode

**Realtime** sends microphone audio, typeset text, measured bounds, shape groups and recent edits to OpenAI while listening. **Settings → Share slide previews with Realtime** is on by default. Realtime receives provisional handwriting readings on each turn. The app adds a slide image only for new or changed handwriting, including a revised reading, or a new or changed circle with a confidence score below 0.70 or no score. The comparison starts over on a new connection, a page change or a manual edit. Turning it off keeps unconverted handwriting images and readings local. This setting persists in the browser. Raw pen samples always stay local. GPT-Realtime-2.1 proposes edits. You see listening and working status only. Unclear requests, cancellations and narration leave the slide alone. Record saves the transcript and outcomes for review.

Realtime sends up to two recent operations with the properties that changed. It keeps the current drawing, checked text blocks and prior edits separate. Earlier spoken requests stay out of the next prompt. One model chooses whether to wait or propose edits, and the editor checks and applies each turn in order. With no boxes checked, the manual layout controls apply to all text. After changing a block’s size, try “Match it to the heading”. Say “Move it to the top” to place it against the slide edge. Try “Use Georgia”, “Make it twice as big”, then “Actually, just the first block”. “Line up their left edges” keeps vertical spacing. “Center everything” moves the composition together. “Put that on one line” reflows an existing block. Use Shift+Enter for a manual line break. A correction updates only its target. For example, “make just the title smaller” or “move the names up a bit” changes a single line. Spoken undo reverses the most recent spoken edit on this page, preserving later ink. If undo conflicts with a later manual change, the app keeps that change and skips the spoken undo. The Undo button and ⌘Z work in chronological order.

**M** outside a text field stops listening and cancels pending speech. Press it again to reconnect. A network drop triggers up to three reconnect attempts. The page and manual controls remain usable. Switching to Local gives access to the built-in commands. After a dropped request, check the page before trying it again.

For Realtime, put `OPENAI_API_KEY=your-key` in `idep-tools/.env.local`. The server reads the key when connecting. Choose **Realtime** to switch an active microphone to Realtime. If voice is off, choose **Enable voice**. Wait for “Listening…” before speaking. Switch between commands to keep listening with the other engine. Switching drops pending speech and starts a fresh conversation.

The dollar amount beneath the preview estimates Realtime usage since the page opened. It uses token counts from completed responses and the model’s [published prices](https://developers.openai.com/api/docs/models/gpt-realtime-2.1). Reloading resets the estimate.

**Settings** shows examples and optional spelling hints. To correct a typeset line, say “Change the title to Creative Thinking” or “Line two should say Alex plus Sam”. If “it should say…” could refer to multiple lines, specify a line number. In Local, line numbers follow the visual order on the slide. You can undo a correction.

Ananmay, Neha and IDEP are always included. Add comma-separated spellings in **Settings** before typesetting. The hint list stays in this browser. Corrected text is part of the page Realtime sees. Hints can fix capitalization, a letter in a name, or an accidental space. For longer names, the app compares both local readings against the supplied spellings. Clearing the field keeps the three built-in spellings.

After a pause, the Mac and browser read settled ink in the background. A background reading can improve until conversion. A fresh request waits up to one extra second after a reader has usable text. Late readings never replace committed text. The handwriting stays visible until you ask to typeset it. In recordings, `preparedMs` measures background work and `durationMs` measures how long the command waited for that line.

## Framing the slide

On a blank Sketch slide, draw a landscape rectangle with the pen. Aim for about 16∶9 and at least 3 × 2 cm. One continuous outline or four sides works. The first pen stroke waits until lift so a setup outline stays off both screens. When **Frame set** appears, the page is ready. Write inside it. The four edges map to the full slide. Sketch estimates each side away from corners so a stray overshoot has little effect. A frame that is much squarer than the slide stretches the preview horizontally. Recognition always uses the original proportions. Strokes starting outside the frame are ignored. **Reset** clears the frame and slide. Choose **Skip frame** to show the first pen stroke immediately and let the view grow with the page. Pointer input always maps directly to the slide.

Draw each circle in one stroke, roughly 3 mm or larger, with a little space between it and nearby words. Small gaps, elongated ovals and a little overdraw at the join are fine. You can also ask Realtime to turn a specific missed single stroke into a sticker, or remove a stray mark. An isolated O can still look like a circle. New stickers scatter around existing text. Once placed, stickers stay above the text and keep their positions when you edit a line or expand IDEP.

## Recording a pen test

Choose **Record** before drawing the frame or writing. It starts the microphone for transcription unless you have muted it. You can select **Stop listening** at any time and keep recording pen input. If microphone permission is denied, pen recording still works. **Stop and save** closes the microphone it opened, leaves a previously active voice session on, and downloads a local JSON file. It waits for any final speech clip to finish processing.

- The pen streams include coordinates, pressure, page information and tilt when available, before and after the SDK filter. An existing frame is included.
- The transcript includes what the selected engine heard, unmatched speech, commands, outcomes and timings for each detected utterance. This may include unrelated conversation. Realtime includes estimated cost, token usage and response time. Each new turn records the slide when speech detection ends, the layout just before applying an edit and the result when available. Realtime also records the page data and optional preview sent with that turn, plus the original tool arguments, even for rejected edits.
- Diagnostics include changes to slide text and positions, sticker counts, controls, microphone events, both handwriting readers’ results and elapsed times, and drawing performance. Render summaries measure time spent updating the page and waiting for animation callbacks, not GPU display time. The transcript's total time includes speaking time. Use silence, queue, transcription and application times to isolate delays after speech.

**Settings → Include microphone audio** is off by default. Check it before recording to include microphone audio in the local file. This includes room sound between turns. Muting, stopping voice or switching engines ends the current audio segment. Saving audio does not change where speech is processed. Realtime still sends speech to OpenAI while listening. Treat the recording like a copy of the conversation and notes.

## Building a voice benchmark

1. Press **F** during a recording to flag the most recent turn. Include successes and ordinary remarks as well as errors.
2. After **Stop and save**, open **Settings → Review voice** and drop in one or more recordings. Compare the recorded proposal, edits passed to the app and reconstructed slide views. The request details include the actual preview when one was sent. Older files only show what they captured.
3. Play the clip and trim its boundaries if needed. The suggested times use browser events and can include nearby speech. Correct the transcript and choose **Edit**, **No change** or **Ask a question**. For an edit, describe the intended change, supply an expected list of edits or explicitly accept recorded edits. Leave unreviewed turns on **Skip**.
4. Choose **Export cases** before closing the tab. Labels live in memory. Review and export run locally without model calls. The export contains all labeled turns across the open files, including any hidden by the flag filter.

Each JSONL row uses `idep-turn-v1`. The `input` holds the available scene, slide and optional trimmed clip (base64 mono 24 kHz PCM16 little-endian). Uncheck **Include this clip** to omit audio from a case. The full microphone track stays in the original recording. Keep `expected` labels separate from `observed` results when evaluating another model. Source times are milliseconds from the start of the take, except for Realtime’s own `audioStartMs` and `audioEndMs` on its session clock. Pen sample indices refer to the original recording. Each case carries its own referenced strokes and any handwriting reads started while applying the command.

Choose **Settings → Replay file** and open the file to restore the pen strokes as ink in one step. Try **Make stickers** or a font again. **Undo** restores your previous sketch after undoing any intervening changes. Replay restores pen input only. Voice commands, resets, edits, pointer strokes and generated stickers are not replayed.

Sketch uses the same grouping and placement on every page. A frame sets the coordinate system. The original ink determines position and approximate size. The separate Guided cover mode still has prepared cues.

PencilKit reads strokes while PaddleOCR reads an image of the same line locally in parallel. If PencilKit returns no text, Sketch uses the PaddleOCR result. The Mac helper runs without a Dock icon or visible controls. On macOS 27.2, a fully windowless process returned empty PencilKit readings, so the helper keeps a transparent, nonactivating one-point panel that ignores clicks. For possible names that differ by one letter, Sketch checks the isolated word as well. Recognition has no list of expected words. The recording keeps both sample streams. The app restores a missing first contact only if the raw sample and the SDK data agree on the page, stroke, time and proximity. It skips duplicate positions. The preview smooths the outline of each stroke and varies its width with pressure. PencilKit gets the original point geometry with timing and pressure when available. The optical reader gets a separate copy. While either reader is warming up, the first conversion may use the faster result. An agreeing pair of cached local readings takes precedence over a conflicting slide preview. With Local voice enabled, the browser sends short audio clips to the local Mac speech reader. The server deletes each temporary clip when the request finishes.

## Local checks

Run `node --test tests/live.mjs tests/realtime.mjs tests/ink.mjs tests/local*.mjs` from `idep-tools`. These checks use no paid endpoints. For the following commands, run the companion server in another terminal. Replace the sample paths with local pen recordings.

```sh
node live/check-ink.mjs /path/to/idep-pen-*.json
node live/check-local-intent.mjs /path/to/idep-pen-*.json
node live/replay-local.mjs /path/to/idep-pen-*.json
node live/check-local-stage.mjs /path/to/take-with-audio.json
node live/check-local-controls.mjs /path/to/framed-cover.json
node live/check-local-noise.mjs /path/to/idep-pen-2026-12-15T20-04-16.258Z.json
```

The transcript score uses hand-labeled turns from the December 15 development set. The ink check prints recognized writing. Replay runs whole audio tracks through the local detector and interpreter with the corresponding pen data. Stage plays them at their original pace in a temporary browser profile using a virtual microphone. Both skip recordings without audio. Add `--offsets` to `replay-local.mjs` to vary the microphone start across eight positions within a 32 ms window. Use `--trace` only in private because it includes transcripts and edits. The controls check requires a framed cover with three text blocks, IDEP and circles. The noise check needs ffmpeg and the installed Samantha, Rishi and Daniel Mac voices. It compresses pen timestamps and injects synthetic speech with seeded noise. No audio plays through the speakers.

Local starts recognition immediately and aims to show edits one second after you finish speaking. If recognition takes longer, the edit appears as soon as it’s ready. Recordings log any intentional delay separately from detection, transcription, queue and apply times. The estimate to screen ends at the next animation frame. In **Settings → Review voice**, check the transcript against the operation, target and result. A gap in the room recording or a false speech endpoint can affect that estimate.

See [Mac speech results](local-speech-results.md) and [pen results](local-ink-results.md) for paired checks and limitations.

For Realtime recordings, `estimatedVisibleMs` approximates the time from the last audible sample to the next animation frame after a change. It includes the speech detector, queued requests, unfinished pen strokes, model response and application. Ambient sound can affect this estimate.

## Realtime checks

**Settings → Faster replies in Realtime** starts interpreting a request after 350 ms of silence. The browser remembers this choice for the next voice connection. If speech resumes before the editor starts applying an edit, the app discards the pending response and sends both parts together with the latest slide state. A long pause can still split a request, and two quick requests can merge. The default stays on semantic detection. The separate async transcription experiment uses semantic detection even when faster replies are enabled.

**Settings → Review voice** shows the estimated delay from the end of speech to detection, then the time for the model to reply and the estimated total time to the slide. A local browser worker runs Silero VAD 6.3 on the same microphone stream. The timer has no say in when an edit runs. If the detector is unavailable or cannot identify speech, the recording omits the estimate. The 16 kHz model and its MIT license come from the `silero-vad` 6.3 package in `vendor/silero`.

The local server defaults to semantic turn detection with high eagerness and noise reduction for a laptop microphone. To compare settings, restart the server with `IDEP_VAD=medium` or `IDEP_VAD=server` for the previous 330 ms silence detector. `IDEP_NOISE=near_field` suits a headset. `IDEP_NOISE=off` disables the server filter. Browser noise suppression remains enabled.

The default tool call includes the transcript. For a paid comparison, `IDEP_TRANSCRIPTION=async` enables a second transcription pass on OpenAI using gpt-4o-mini-transcribe. Only Realtime proposes edits. The editor waits up to 1.5 seconds after the response for a transcript to check cancellations and typesetting. A missing transcript prevents the edit. The response cost estimate excludes this separate transcription charge.

Run `node live/replay-voice.mjs --live /path/to/recording.json 3:5 9` to send the selected audio and recorded slide context to OpenAI through the running local server. Ranges use zero-based inclusive turn numbers. Include pauses between turns to test speech detection. The browser plays audio into WebRTC without opening a microphone or changing the slide. For each detected turn it supplies the nearest recorded scene, so each window tests interpretation against saved state. Use the browser stage checks for the resulting layout and undo behavior.

The replay prints the proposed edits after validation, queue time and response time in milliseconds. `relativeToRecordedEnd` measures from the nearest original end event, which can differ from the actual end of speech when turns split or merge. `tool` is the time until the model finishes sending arguments. The editor waits for the completed response before acting.

## Rehearsal checks

Run `node live/check-typesetting.mjs /path/to/recordings/*.json` with the local server running. The check uses the first recorded typeset request where available, otherwise all the pen input. It runs the local readers, measures the browser layout in two fonts, edits a line and undoes the change. Set `SPELLINGS` to a comma-separated list to include extra hints alongside the defaults. To save the final images, set `PREVIEW` to an existing directory. No voice connection is opened.

With the local server running, `node live/check-stage.mjs` exercises the browser with simulated voice events, including queued turns, late replies, mute, refresh, preview sharing, alignment, placement and reflow. It uses a temporary browser profile.

`node live/check-voice.mjs --live` runs 41 synthetic phrases three times each through the paid API. Add `--speed` for one pass over 12 examples. The reported median covers the response request through completion, excluding speech detection and painting. `--focus` limits it to five cases. It uses macOS speech synthesis and ffmpeg, with synthetic slide data and no microphone. This checks intent and selected fields. A live run on the actual presentation setup is still needed to assess recognition in the room.

## Inspect ink

Open **Settings → Inspect ink** alongside the slide and drop in one or more saved JSON recordings. The notebook shows the original pen path and frame. Compare the mapped slide at any point in time using raw samples, the SDK filter or the restored stream. Blue outlines show words, lines or blocks. Green rings show detected circles. **Read lines** compares the visible rows locally. Changing the stream or time clears the results. No voice command or live slide is affected.

To install the two extra readers, run `sh live/setup-readers.sh` once with Python 3.10 or newer. The setup downloads PP-OCRv6 Medium and quantized TrOCR Base Handwritten to `live/.readers/`. The comparison process loads them on demand and closes after two minutes idle. Live Sketch continues to use the native reader and PP-OCRv6 Small. Wait for the startup message to clear before the first conversion.

With the companion running, `node live/benchmark.mjs /path/to/recording.json` prints one result per file, including the individual local readings and times. Multiple paths work. To run the **paid** comparison separately, use `node --env-file=.env.local live/benchmark.mjs --vision /path/to/recording.json` with Node 26. This sends a single image of the grouped ink lines to GPT-Realtime-2.1 and GPT-6 Luna per recording with writing. It omits file names, audio, transcript, reference answers and other slide content. Each test uses a fresh connection and times the complete request. Live voice sessions reuse an existing connection.
