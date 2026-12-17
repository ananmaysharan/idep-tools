# Local speech recognition

## What changed

Live Sketch warms the Mac speech reader when you enable Local voice. Each utterance gets a fresh analyzer in the same process. The helper prepares the next analyzer between requests and exits after five minutes without work. If a reader stalls or exits unexpectedly, the server retries once. Canceling active speech discards that reader, so its answer cannot land on the next request.

The helper only receives a temporary WAV file that the browser has already finished capturing. The server removes the file after each request. The worker never opens the microphone. These checks used local files and loopback HTTP, with no external speech service.

## Recording replay

On this Mac running macOS 27.2.1, six of thirteen development recordings included microphone audio. The last recording was kept separate. The replay decoded 189 speech windows as 16 kHz mono PCM. Each window started 400 ms before its recorded onset and ended 120 ms after the recorded end, bounded by the available audio. These approximate clips include some background voices. Short windows can omit words or contain no audible request.

Each clip ran twice, alternating which reader went first. The original single-use Swift executable opened the existing WAV directly. The warm reader ran through the app's HTTP endpoint, including the request and temporary file write. Warm-up was separate. One cold startup took 232 ms.

| Reader | Median | 95th percentile | Slowest |
| --- | ---: | ---: | ---: |
| Original single-use executable | 166 ms | 280 ms | 387 ms |
| Warm worker via HTTP | 75 ms | 146 ms | 286 ms |

All 189 transcript pairs matched exactly, including any mistakes. The warm worker finished first on all 189 clips. The median difference within a pair was 87 ms. Timings vary with other workloads.

This measures the time to transcribe a completed utterance. It excludes waiting for the speaker to stop, queuing behind previous edits, reading handwriting, applying a command and painting it on screen. Replaying these windows tests recognition independently of the live microphone and speech detector.

## Choosing the reader

The command comparison used the same Local parser on each set of transcripts. It scored the requested action and target, including specified numbers and directions. Of 189 windows, 107 were labeled requests and 66 were nonrequests. The 16 windows with no original transcript had no reference label. Seven requests outside the grammar stayed in the denominator.

| Local recognizer | Requests matched | Unwanted edits proposed |
| --- | ---: | ---: |
| SpeechTranscriber, US English, standard transcription | 91/107 | 0/66 |
| Standard with more vocabulary hints | 91/107 | 0/66 |
| Standard with more hints, India English | 91/107 | 0/66 |
| SpeechTranscriber, fast results | 84/107 | 0/66 |
| DictationTranscriber, phrase | 72/107 | 0/66 |
| DictationTranscriber, short dictation | 72/107 | 0/66 |

Extra hints changed none of the 189 standard US English transcripts. The fast preset changed 68. The shipping configuration keeps standard transcription and the original hints. The remaining misses included misheard font names, clipped speech and unsupported edits. These are development scores from the parser during this pass. They do not measure first-attempt success on stage. A historical turn can be a retry or a fragment, and the checks do not inspect the slide.

## Synthetic speech

The test rendered 15 requests and 3 remarks with each of three Mac voices. Samantha spoke at 175 words per minute, Rishi at 195 and Daniel at 210. The speech reader took a median 75 ms and 93 ms at the 95th percentile across the first 54 clips. The initial parser matched the clean-text interpretation on 40 of 45 requests. After tuning, it matched 45 of 45 and proposed no edits on the 9 remarks. This checks whether the speech path preserves the parsed request. It does not evaluate the correctness of the clean-text interpretation. These examples informed tuning.

## Reproduce

From the project root, start `node live/server.mjs` in one terminal. The checks below require macOS, English speech assets, Xcode command-line tools and ffmpeg. Replace the example paths with the development recordings. Keep the newest test session separate until tuning is complete.

```sh
set -- /path/to/development/idep-pen-*.json
privateDir=$(mktemp -d)
node live/check-local-speech.mjs --compare "$@" > "$privateDir/asr.jsonl"
node live/check-local-intent.mjs --asr "$privateDir/asr.jsonl" "$@"
node live/check-local-speech.mjs --synthetic > "$privateDir/synthetic.jsonl"
node --test tests/local-speech.mjs
```

The comparison launches a fresh copy of the current Swift helper for each clip and alternates it with the running server. This reproduces the cost of starting a process for every utterance. Omit `--compare` for a single pass through the warm server. The JSONL files contain transcripts. Keep them private and remove them after testing.
