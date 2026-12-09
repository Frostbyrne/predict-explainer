# Prediction is compression

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25011754.svg)](https://doi.org/10.5281/zenodo.25011754)

An interactive, in-browser explainer of how modern lossless compressors work. A real
context-mixing compressor (the same family as PAQ, cmix and the Hutter Prize entries)
reads your text one bit at a time. Every character is shaded by how many bits it cost,
and you can click any character to see:

- what the model expected to come next (its top guesses),
- what probability each context model (order 0–6, word) gave the real character,
- how the mixer and SSE stage combined them,
- the eight arithmetic-coding interval splits that turned those probabilities into bits.

Every run is decompressed and checked byte for byte in the page.

A **Repeat-finding** view shades the same text by where a gzip-style LZ77 parse spends its
bits (`lz.js`: 32 KB window, lazy matching, ideal entropy coding; within ~9% of real `gzip -9`
on test files), so you can compare the two strategies character by character.

**Embed the demo in a lesson:**
`<iframe src="https://frostbyrne.github.io/predict-explainer/#embed" width="100%" height="720" style="border:0"></iframe>`

**Live page:** https://frostbyrne.github.io/predict-explainer/

## Hands-on widgets (all embeddable with `#embed`)

| Page | What it teaches |
|---|---|
| [Explainer](https://frostbyrne.github.io/predict-explainer/) | Live compressor, per-character bit heatmap, model inspector, gzip-style LZ77 comparison |
| [Build a compressor](https://frostbyrne.github.io/predict-explainer/lab.html) | Toggle each model, mixing and SSE; measured ladder on 1 MB of Wikipedia |
| [Arithmetic coding](https://frostbyrne.github.io/predict-explainer/arith.html) | Step-through symbol-level coding with exact fractions, then exact decoding |
| [Shannon's guessing game](https://frostbyrne.github.io/predict-explainer/guess.html) | Shannon's 1951 experiment: measure your own entropy bounds and race the machine |
| [For teachers](https://frostbyrne.github.io/predict-explainer/lessons.html) | Three 45-minute lesson plans with worksheets, answer keys and embed codes |

### What each component is worth (1 MB of enwik8, measured by `ladder.js`)

| Model | Bytes | Bits/char |
|---|---:|---:|
| order-0 only | 609,554 | 4.876 |
| + order 1 | 476,361 | 3.811 |
| + order 2 | 393,473 | 3.148 |
| + order 3 | 339,124 | 2.713 |
| + order 4 | 312,604 | 2.501 |
| + order 6 (plain averaging, which gets worse) | 314,319 | 2.515 |
| + word model | 306,249 | 2.450 |
| learned mixer instead of averaging | 265,433 | 2.123 |
| + SSE (full model) | 264,366 | 2.115 |

## Results

On the first 1,000,000 bytes of `enwik8` (English Wikipedia):

| Compressor | Bytes | Bits/char |
|---|---:|---:|
| gzip -9 | 355,354 | 2.843 |
| zstd --ultra -22 | 300,114 | 2.401 |
| xz -9e | 290,740 | 2.326 |
| bzip2 -9 | 281,323 | 2.251 |
| **cm.js (this repo, ~150 lines)** | **264,366** | **2.115** |

Reproduce: `node test.js path/to/enwik8-first-1MB` (also runs round-trip and edge-case checks).

## Files

- `cm.js` — the compressor: hashed order-0/1/2/3/4/6 + word context models, a logistic
  mixer selected by partial-byte state, an SSE/APM stage, and a 32-bit binary arithmetic
  coder. Written to be read.
- `page.html` — the explainer; `node build.js` inlines `cm.js` and writes `docs/index.html`.
- `test.js` — round-trip, ratio and edge-case tests. `browsertest.js` — headless Chromium check.

## Notes

The model uses floating-point `Math.exp`/`Math.log`. Output always round-trips within one
JavaScript engine, but bit-exact output across different engines isn't guaranteed, so this
is a teaching tool, not an archive format.

Sample text: the opening of *Alice's Adventures in Wonderland* (Lewis Carroll, 1865, public domain).

MIT licensed.
