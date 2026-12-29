# Other people's work

The editor source, original icons and example video are ours under the MIT license in `LICENSE`. A small script of ours drew the example video and made its tones. It has no recording, voice or song in it. The following parts have their own terms.

## Fonts inside the page

| Font | Made by | License | Where it comes from |
|---|---|---|---|
| Nunito 3.602 | The Nunito Project Authors | SIL Open Font License 1.1, text in `font-licences/Nunito.txt` | [Google Fonts](https://github.com/google/fonts/tree/main/ofl/nunito) |
| Arimo 1.341 | The Arimo Project Authors | SIL Open Font License 1.1, text in `font-licences/Arimo.txt` | [Google Fonts](https://github.com/google/fonts/tree/main/ofl/arimo) |
| Montserrat 9.000 | The Montserrat.Git Project Authors | SIL Open Font License 1.1, text in `font-licences/Montserrat.txt` | [Google Fonts](https://github.com/google/fonts/tree/main/ofl/montserrat) |

The font files are unchanged. You may use them in your videos.

Two font files name an earlier year than their license text. Inside the files it says "Copyright 2020 The Arimo Project Authors" and "Copyright 2011 The Montserrat Project Authors".

## Speech captions

Microsoft ONNX Runtime Web 1.31.1 (MIT) supplies `ort-wasm-simd-threaded.wasm`, unchanged, and `ort.wasm.bundle.min.mjs`, from which we took out only the last comment line on 2026-12-28 (it named a file for programmers that is not in this folder). Both come from the [onnxruntime-web package](https://www.npmjs.com/package/onnxruntime-web/v/1.31.1). Microsoft's third-party notices below cover the components it includes. These are the browser runtime files only. We do not distribute Transformers.js, the Python packages used in tests or OpenAI's Python code.

OpenAI Whisper base.en, revision `911407f4214e0e1d82085af863093ec0b66f9cd6`, is listed as Apache-2.0 in its model card. We converted the weights to two ONNX files with 8-bit numbers and took the word list from tokenizer.json. The original model card is included for attribution and limitations. What we changed also stands next to these files, in [NOTICE.txt](speech/model/NOTICE.txt).

These four texts were checked on 2026-12-26. SHA-256 is a fingerprint of each file.

| Included text | Official source | SHA-256 |
|---|---|---|
| [ONNX-LICENSE.txt](app/ONNX-LICENSE.txt) | [Source](https://raw.githubusercontent.com/microsoft/onnxruntime/v1.31.1/LICENSE) | 2F07C72751AED99790B8A4869CF2311DF85A860B22DED05FA22803587A48922C |
| [ONNX-ThirdPartyNotices.txt](app/ONNX-ThirdPartyNotices.txt) | [Source](https://raw.githubusercontent.com/microsoft/onnxruntime/v1.31.1/ThirdPartyNotices.txt) | 143764B952FDB1A7C69CE653BFBA74A7744D6A8A573BFB73E235FBA356C83DE3 |
| [Apache-2.0.txt](app/Apache-2.0.txt) | [Source](https://www.apache.org/licenses/LICENSE-2.0.txt) | CFC7749B96F63BD31C3C42B5C471BF756814053E847C10F3EB003417BC523D30 |
| [Whisper-README.txt](app/Whisper-README.txt) | [Source](https://huggingface.co/openai/whisper-base.en/raw/911407f4214e0e1d82085af863093ec0b66f9cd6/README.md) | 767C687E78CB62C9607CE6FF077AB3368DAE8072CEE8CAB6AEAA1246FC6A021C |

## Programs already on your PC

| Program | What it does here | Made by | Terms |
|---|---|---|---|
| Microsoft Edge or Google Chrome | shows the page, reads your videos and makes the finished one | Microsoft, Google | the ones you use it under already ([Chrome](https://www.google.com/chrome/terms/), [Microsoft](https://www.microsoft.com/en-us/servicesagreement)) |
| Segoe UI and other fonts of Windows | the letters of the page | Microsoft | part of Windows, not in this folder |

Your browser can write H.264 video and AAC sound. Patents may apply to these formats in some countries, mostly for businesses that sell products or services with them. This is not legal advice.

## AI assistants

ChatGPT, Claude and Gemini are not in this folder and not made by us, and their makers have nothing to do with this project. Each has its own terms, age limits and prices. What you paste into one of them is sent to its maker.

## Known methods used in our code

Some small formulas in our code are published ones that many programs use. We name the sources we know:

- **Movement curves** (`core/ease.js`): our own writing of the easing equations by Robert Penner, copyright 2001 Robert Penner, [open source under the MIT and the 3-Clause BSD license](http://robertpenner.com/easing_terms_of_use.html). The MIT license has the same text as our `LICENSE`.
- **Repeatable random numbers** (`core/ease.js`): [mulberry32](https://gist.github.com/tommyettinger/46a874533244883189143505d203312c) by Tommy Ettinger, [FNV-1a](http://www.isthe.com/chongo/tech/comp/fnv/) by Fowler, Noll and Vo, and two numbers from [MurmurHash3](https://github.com/aappleby/smhasher) by Austin Appleby. Their authors have put all three into the public domain.
- **Blur** (`core/fx.js`): the usual weights of a small Gaussian blur, as [described by Daniel Rákos](https://www.rastergrid.com/blog/2010/09/efficient-gaussian-blur-with-linear-sampling/).

If something of yours is in here and not named, please tell us under **Issues** on the project's page.
