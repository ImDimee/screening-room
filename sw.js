const VERSION = "one-13-9c094173ae542822";
const FILES = [
  {
    "path": "ai/ask.js",
    "bytes": 8873,
    "sha256": "383ca96532a75e212031150b26e921c487c82932a1a3bf5e404fb6977a9e84ff"
  },
  {
    "path": "ai/assistant.js",
    "bytes": 7472,
    "sha256": "b8254cfce8bb7e30ce060f702aa967c4e3fec76434d57dda38704edac2b5d8b4"
  },
  {
    "path": "ai/changes.js",
    "bytes": 22300,
    "sha256": "aa1fcc2693fc50d483ecf5e3a98d2f318978ab766cfa792eca3254139fae66ec"
  },
  {
    "path": "ai/chat.css",
    "bytes": 10224,
    "sha256": "07b55cd72c1df7289aa0a5623e87f4dfc491084fb8b3d3de023d3feb1781fa62"
  },
  {
    "path": "ai/chat.js",
    "bytes": 17945,
    "sha256": "13acd0c4358ef8499700c27d8ca1cc350bab997d3ac523f97ba4cc3379c167bf"
  },
  {
    "path": "ai/checked.js",
    "bytes": 6768,
    "sha256": "51b82427f0ccbc41ec0b16243c49b83f95b0dabef4c899e764069f98190d461c"
  },
  {
    "path": "ai/direct.js",
    "bytes": 5678,
    "sha256": "c8bf9c1888ca8d138e7534561586df95b036790328f75293e69d5f7413963d00"
  },
  {
    "path": "ai/exchange.js",
    "bytes": 10115,
    "sha256": "1f0f4c71a47021adde0765c5a64954cc5db582404a52227f08fca41e2fe543d9"
  },
  {
    "path": "ai/face.js",
    "bytes": 3099,
    "sha256": "4767222194a0cf500910df076266dbc32a4ef77952a5668c0ebc636c04596874"
  },
  {
    "path": "ai/formats/camera-on-top.txt",
    "bytes": 1589,
    "sha256": "12486a1c1eb6be3784d8daee72e20fefc753d974b67d864cd273284cca354163"
  },
  {
    "path": "ai/formats/fast-montage.txt",
    "bytes": 1562,
    "sha256": "51c4ba7f6d88c35677840c899733d6d34e67fa74f577fc58a098c1a3e240cd13"
  },
  {
    "path": "ai/formats/question-on-top.txt",
    "bytes": 1595,
    "sha256": "1a24e7d0bb54595babd460b10c7cab87e8ef55511a8747af5a16c1b54a8f2e9c"
  },
  {
    "path": "ai/formats/story-cut.txt",
    "bytes": 1709,
    "sha256": "0a8d198eb0f5010025542cdefbe20ce10ea5f867763623cda69754280afdbe21"
  },
  {
    "path": "ai/formats/white-bar.txt",
    "bytes": 1633,
    "sha256": "b7ba8aa9a85df80c9724705b01dc002bcfa2f234ae81f60813086abd17ca0256"
  },
  {
    "path": "ai/judge-view.js",
    "bytes": 13564,
    "sha256": "7910a19ff987940749f108ba5ede087897fd00d26782d2d3f989b7bee12cf75e"
  },
  {
    "path": "ai/judge.js",
    "bytes": 11731,
    "sha256": "464c8d3fc24c24e7a185f4f23d3614e57131aed10ba36eb28c48205fbfef7290"
  },
  {
    "path": "ai/picks.js",
    "bytes": 1527,
    "sha256": "ad8bb9574e8a8502c35f3e3b02d26f397fd4ae769e53129730ec74ae0448b257"
  },
  {
    "path": "ai/run.js",
    "bytes": 12497,
    "sha256": "dde90098b27dd660b96ee13e2011b13afd8d6ef18190bd900129180176f06c06"
  },
  {
    "path": "ai/sheet.js",
    "bytes": 4152,
    "sha256": "ff5eae68cc6492b885dc9ca6db92065716b7781f07ff12ff7e85c3eab73bc65b"
  },
  {
    "path": "ai/texts.js",
    "bytes": 11565,
    "sha256": "f3e7f374a3eb8765e2bcbce0e780a9155e59663026372c2ff1d4547dac223b3b"
  },
  {
    "path": "ai/understand.js",
    "bytes": 36983,
    "sha256": "9ca81bfcce071af7a04e8f53a0bbf4e3914003498b7af00453c320fc595ac8dc"
  },
  {
    "path": "ai/what-makes-a-clip-work.txt",
    "bytes": 2708,
    "sha256": "3d85aaf958e11b69ce7176fe60f2b580755914d8775ab11e62d50ccf543d8fdf"
  },
  {
    "path": "app.js",
    "bytes": 1572,
    "sha256": "beb9191278d5a65f3dbcfbc2784e505992603c0ee4f0f62c565921a31c123481"
  },
  {
    "path": "app/Apache-2.0.txt",
    "bytes": 11358,
    "sha256": "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30"
  },
  {
    "path": "app/index.js",
    "bytes": 6183,
    "sha256": "da2a4b0b5fbeeab5d71c7a62b63382483ce4cdf875a34993cce8c089cbe8dea7"
  },
  {
    "path": "app/ONNX-LICENSE.txt",
    "bytes": 1073,
    "sha256": "2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c"
  },
  {
    "path": "app/ONNX-ThirdPartyNotices.txt",
    "bytes": 338088,
    "sha256": "143764b952fdb1a7c69ce653bfba74a7744d6a8a573bfb73e235fba356c83de3"
  },
  {
    "path": "app/Whisper-README.txt",
    "bytes": 14846,
    "sha256": "767c687e78cb62c9607ce6ff077ab3368dae8072cee8cab6aeaa1246fc6a021c"
  },
  {
    "path": "core/audio.js",
    "bytes": 22751,
    "sha256": "468f0d3db5a479bb51f62d6adba44932a1131cf5148e6e7c959473ffd8734a79"
  },
  {
    "path": "core/comp.js",
    "bytes": 30593,
    "sha256": "bc7250e71f14dfc44e1d2eff805467ffbd20e55c6c80c99f73e91599360f054e"
  },
  {
    "path": "core/draw.js",
    "bytes": 15435,
    "sha256": "c5b7611c38cf3ce12e27203035cd4ebb4117f560f50cb8f6894c8626c98e0a58"
  },
  {
    "path": "core/ease.js",
    "bytes": 4949,
    "sha256": "b60e628520362ba4058e07e7e1f0475a456538e5e27c519df5ead25f8b7ca211"
  },
  {
    "path": "core/edit.js",
    "bytes": 27746,
    "sha256": "f6301b6074fcdc76758a6a877e7108b429e7286df80594420e899a929cb713d3"
  },
  {
    "path": "core/follow.js",
    "bytes": 8402,
    "sha256": "c50b2b4b4f10229befea70fa35c8cb6c06789c19c474890a6f3455b957cd523e"
  },
  {
    "path": "core/fx.js",
    "bytes": 12362,
    "sha256": "6689c425baccccd37a024440901b835b11f176bb8e4b0d25695a88b46a4a7ee8"
  },
  {
    "path": "core/loudness.js",
    "bytes": 3644,
    "sha256": "c50f24256715216ff82ee944748a19c64b09ab12b1fe486aea9438ecc7528365"
  },
  {
    "path": "core/media.js",
    "bytes": 3191,
    "sha256": "66768e01d33a01c12bcd3cff694fe6edfeedb363d676d64ba5d47573e5e261c4"
  },
  {
    "path": "core/more-ops.js",
    "bytes": 50092,
    "sha256": "69d2662bb581b3d19166ac890709c368c4d4494b876d4d29de0bd9847c42a2c7"
  },
  {
    "path": "core/ops.js",
    "bytes": 15526,
    "sha256": "cd51e4d47d1a85a776b2769ff2f82f768f0f6c3ed005d4920d602881a44560e7"
  },
  {
    "path": "core/player.js",
    "bytes": 17190,
    "sha256": "292f2a978c32427f805d3b815a4c4d60e504f836ca888074561e4afaf6c83256"
  },
  {
    "path": "core/safe-project.js",
    "bytes": 5670,
    "sha256": "450025c76d87a88e7929754dcfc903ea23b1a169d83fb14a89230fa0ade35db6"
  },
  {
    "path": "core/text.js",
    "bytes": 20855,
    "sha256": "f34b1c924a0c258ab8459f0dc8b2f46a9f4687439b8be2de0d685f1c434ce7cc"
  },
  {
    "path": "core/worker.js",
    "bytes": 255,
    "sha256": "d2d181b308cf44d3f9ead68630312112b4a949f6372ac824e3287f04a1219295"
  },
  {
    "path": "font-licences/Arimo.txt",
    "bytes": 4384,
    "sha256": "11cce536cd2f3864d767003af5dcd739e2e15818cf2279b6175edeadd3960992"
  },
  {
    "path": "font-licences/Montserrat.txt",
    "bytes": 4400,
    "sha256": "8b7141c03fa4f8d44e6345d5d4931709290f0f67875e452e95ac1fd3a027802e"
  },
  {
    "path": "font-licences/Nunito.txt",
    "bytes": 4385,
    "sha256": "580df76c95a1ec5ab878ceb25bb3d85c6a076804e9c970c8c6972aea775fdf65"
  },
  {
    "path": "fonts/Arimo-Variable.ttf",
    "bytes": 496268,
    "sha256": "e43898b143ec826ac8cb4034816458a7047fbe0836558de2a1f8c6223ae3e0ca"
  },
  {
    "path": "fonts/Montserrat-Variable.ttf",
    "bytes": 744936,
    "sha256": "0f7b311b2f3279e4eef9b2f968bcdbab6e28f4daeb1f049f4f278a902bcd82f7"
  },
  {
    "path": "fonts/Nunito-Variable.ttf",
    "bytes": 276932,
    "sha256": "bb55a5ca5c2042335b3991af27c4d0705d0ef41cac6164ac737fd8f2a1e85207"
  },
  {
    "path": "icon-192.png",
    "bytes": 1922,
    "sha256": "f8e4cd16b4f4c9f43608f532356dc95352eab81410d58a2730e83598b3aa1426"
  },
  {
    "path": "icon-512.png",
    "bytes": 6369,
    "sha256": "2f06cc3e77190955c771275aead870ebba441550a9071a931065f7e4df0c0624"
  },
  {
    "path": "index.html",
    "bytes": 1016986,
    "sha256": "53e936b061a9192e1e4c632cabe7124bb7b36eff0043438da2bcf4b9f5713bf5"
  },
  {
    "path": "LICENSE",
    "bytes": 1083,
    "sha256": "c2b0df91b019f862a54d3023d9c0601a35929f4118b2c30663887c927f6fa6fa"
  },
  {
    "path": "local/api.js",
    "bytes": 26212,
    "sha256": "c9c6079a730aa9ad4ab90fce245c524223179dd24ca0a809e12c3b7f49228944"
  },
  {
    "path": "local/files.js",
    "bytes": 11673,
    "sha256": "836e43897de78d8b1645d60bf11ee7660c9ef1d89f00dff0de867e80643566ab"
  },
  {
    "path": "local/optional.js",
    "bytes": 593,
    "sha256": "6eb3e2c86ecebb903a9c254a8fa4adba81666fddcdbc9177574ea940a7e20f11"
  },
  {
    "path": "local/parts.js",
    "bytes": 96,
    "sha256": "0d81b174b562373d59d822e88111db36a7865e316981fa039933be05b67e0fc2"
  },
  {
    "path": "local/render.js",
    "bytes": 14975,
    "sha256": "ac7e8c5c31ceabea3cbb3722aa1fc73fade9f1830e534d51aa96369fea52d0b6"
  },
  {
    "path": "local/video-file.js",
    "bytes": 29234,
    "sha256": "03c0b0a369005b0e49ccac3432f6802a6992efdd80f1e3a6f9e9627a9bbf95f9"
  },
  {
    "path": "local/write-mp4.js",
    "bytes": 8929,
    "sha256": "0ac1e24da3a9eb1092cb8286c2f56cf69eab70a2c6ddf28ae52cde41b702e1aa"
  },
  {
    "path": "look/boot.js",
    "bytes": 1175,
    "sha256": "43c3a2e2ba0a6c40c064f6a8001c4c256f37eadc0956bf4e520369a5ea861ee6"
  },
  {
    "path": "look/colors.css",
    "bytes": 8307,
    "sha256": "9d047194d94340d259797a7c19e5e134b853b21b805c515d08adb3d92652c1bf"
  },
  {
    "path": "look/page.css",
    "bytes": 17823,
    "sha256": "b323bac2fc81cc6b0d58d9591ba8e9a400f3fc04e4ca8b1434f3e43ce7d4c419"
  },
  {
    "path": "look/theme.css",
    "bytes": 6217,
    "sha256": "e0af94df6191391e45df49b4ea1f4d06f50200b01aef779c51618015704b22f7"
  },
  {
    "path": "look/timeline.css",
    "bytes": 7361,
    "sha256": "6451130c1615e4989191eae66a71fdab07fe5436a89b996a90d8ece428fcc66a"
  },
  {
    "path": "manifest.webmanifest",
    "bytes": 768,
    "sha256": "0fdff2b2a67bd04ceda6b723c3fdf11d9e86759e3c607931b1a8a76ebf6b740a"
  },
  {
    "path": "maskable.png",
    "bytes": 4367,
    "sha256": "bf6d987c6cdec7448361444a1ef1f92e77b5e66f201232c2741a141a8f529847"
  },
  {
    "path": "README.md",
    "bytes": 2505,
    "sha256": "10b2e4fca23abadb362edb9dd881058d3fc9076967d10bd1df4f1bba4530e376"
  },
  {
    "path": "settings/command-box.js",
    "bytes": 4362,
    "sha256": "dc439dd664932269e9de1c8634ee8dbdb88b1c9d4278f432aa1783f7e95dd026"
  },
  {
    "path": "settings/commands.js",
    "bytes": 6531,
    "sha256": "008a9d274c93cb515ed92b7db71d1cb5601adf2677b644c1b1eeba242f4fcd89"
  },
  {
    "path": "settings/dom.js",
    "bytes": 3126,
    "sha256": "a9ccbe3a418ceb9c73946646185122f4d5fe152cbfa40caeaca0593163ff2f36"
  },
  {
    "path": "settings/layout.js",
    "bytes": 21532,
    "sha256": "14e3797d48d23b3d7e421a5a89bb7135897e2ed361e47ab472271a621ed23fee"
  },
  {
    "path": "settings/panels.js",
    "bytes": 15944,
    "sha256": "90e14669e045e37938ddc4331ce733e453a913ddf180bd2ee294d461f12e5d1e"
  },
  {
    "path": "settings/settings-page.js",
    "bytes": 32776,
    "sha256": "cb04e34b2538d7de3cf279cd3340095506b1b660fb8e473546f2207b4ad9058d"
  },
  {
    "path": "settings/settings.css",
    "bytes": 13982,
    "sha256": "0f0012467eac3871ac45cbc647fa9a498da66f706eb99ef9621c68ad9e3f99fe"
  },
  {
    "path": "settings/settings.js",
    "bytes": 4506,
    "sha256": "957bd40e49e5e3a1396dd3b0b456de44172aaf9c7c5636c95be9b84144e1d56d"
  },
  {
    "path": "settings/store.js",
    "bytes": 10630,
    "sha256": "7e3cadf8c09b1fe1ad611f65e4912ca6f52aeb949d269521fff472597a4285dc"
  },
  {
    "path": "smart/actions.js",
    "bytes": 11835,
    "sha256": "8b8b535f006da1a62c93a2760d97cad25627e800aadcd19599e4d99a212fbc54"
  },
  {
    "path": "smart/audio.js",
    "bytes": 5957,
    "sha256": "c4ed2ca8b2cec08a101dd38e1dc72bed105387b3e41e3700a0c0e3486ad70e39"
  },
  {
    "path": "smart/formats.js",
    "bytes": 7431,
    "sha256": "c99453b359f822a164bf6552367506e8db6e96498c16150769fd50918472696c"
  },
  {
    "path": "smart/formats3.js",
    "bytes": 5280,
    "sha256": "24f055715cf5f41c0646be2e563e55b8d498b28ebf67a994b878d4a393166086"
  },
  {
    "path": "smart/index.js",
    "bytes": 621,
    "sha256": "b7225e8fb398e1995fa9ad3019b182d5a1056d502beb736f33d8084bd3065f91"
  },
  {
    "path": "smart/local-speech.js",
    "bytes": 5618,
    "sha256": "e5499148df2834842ec5ebcb9612781464cd126323ab4d82b63d7cc619272ea6"
  },
  {
    "path": "smart/meter.js",
    "bytes": 4761,
    "sha256": "bbab80ca3244c69323914b6888df4da1918328c5f476acd03482e0e67a076a5c"
  },
  {
    "path": "smart/moving-line.json",
    "bytes": 681,
    "sha256": "adfb7a089a75a6874e0f17204fe331826521d02053b6a7dc0be0ae69cb21c085"
  },
  {
    "path": "smart/panel.js",
    "bytes": 5692,
    "sha256": "15a6cd82539d7914034bece59a99d2a1339439c9aa2ef6c91d9dfa033af6f590"
  },
  {
    "path": "smart/proposals.js",
    "bytes": 6266,
    "sha256": "b6ca1e3d2865c399c46ae9d65d11e3298264d639b53056f4062dfe65a730c34e"
  },
  {
    "path": "smart/quiet.js",
    "bytes": 6790,
    "sha256": "2e59f035d54001fdbdfbeb5504d23b7dad026ecb3c606993dbd438604ec75450"
  },
  {
    "path": "smart/smart.css",
    "bytes": 419,
    "sha256": "27d7d099658fa5bf1b7f07d347e7f261532477f906d28854f143f03a48da3291"
  },
  {
    "path": "smart/timing.js",
    "bytes": 4136,
    "sha256": "ac679e57a4498f80a1975e12e644fc4468a922bae7a28e4cd54df8fcb7b7a559"
  },
  {
    "path": "smart/white-bar.json",
    "bytes": 673,
    "sha256": "8784bc8dee58581e3d5328a6917be412346745d60950efd4b819e3fb27ad89b2"
  },
  {
    "path": "speech/engine.js",
    "bytes": 10978,
    "sha256": "853e18932d30333ef68bdb73d7c624be62d8921dc3a1ac65599d9a5abd31d868"
  },
  {
    "path": "speech/files.js",
    "bytes": 720,
    "sha256": "219abdc7d2770fa98309c3fc2c994ba57ba7601be541e64aae1e8c4e47d4cb90"
  },
  {
    "path": "speech/files.json",
    "bytes": 847,
    "sha256": "faff6d951378823ad7d1c8a52084f2cbce720135007819cf4f1d05b176cd87c0"
  },
  {
    "path": "speech/index.js",
    "bytes": 7862,
    "sha256": "a24cf4c18dcd73a2508b456513472c15b9ae2f51bfdc2c6e6b621812cfe17240"
  },
  {
    "path": "speech/kept.js",
    "bytes": 3698,
    "sha256": "f7837e7f4dae177f96f786a3030020b6183a4be527da690e90c7c2ea7141dcd9"
  },
  {
    "path": "speech/list.js",
    "bytes": 766,
    "sha256": "2df330eaba651e670cc11e25c860f0972669cf04c390f0d363926e40f4b4ec4c"
  },
  {
    "path": "speech/runtime/ort.wasm.bundle.min.mjs",
    "bytes": 76975,
    "sha256": "559822fa5b39375700ecf8014314c9d7cee64380a35b9ee80384a51a6f870ae0"
  },
  {
    "path": "speech/runtime/package.json",
    "bytes": 4594,
    "sha256": "81fa53b6bf23c91d6fdd37dac97ebec558048bbd14ccbcc02e54fb47d3c1c699"
  },
  {
    "path": "speech/sound.js",
    "bytes": 1874,
    "sha256": "55f37a3f85cb71552e95d85216989a34e9270e7c69a09a433122f2d2aeb47878"
  },
  {
    "path": "speech/worker.js",
    "bytes": 4249,
    "sha256": "2c22dde2c20d556d72c9350a52dc62dee4abce923083143157c46d0822a4767d"
  },
  {
    "path": "THIRD-PARTY.md",
    "bytes": 5139,
    "sha256": "83f9fd461f5c3eb004654297f90d38b37696cfa6d3bbdd682356082c4360f6f6"
  },
  {
    "path": "view/api.js",
    "bytes": 33,
    "sha256": "07f6fab41afe247ce6db43f93617843fa7a130963166bbf337c8411b39210454"
  },
  {
    "path": "view/camera.css",
    "bytes": 1484,
    "sha256": "8e66d916a71aa90e559fca448b565748c4fedc713f2f1cf0036ba511c37132c0"
  },
  {
    "path": "view/camera.js",
    "bytes": 15292,
    "sha256": "ca3383624dfc8edcfda14726c4d6a1577d270d83b1cf59449972ab01cf757e72"
  },
  {
    "path": "view/caption-looks.js",
    "bytes": 6351,
    "sha256": "1a849d3f2a076bb14327d98a43d96475d847d61ad61e6ef8c9df438c8d3b4467"
  },
  {
    "path": "view/captions.css",
    "bytes": 9439,
    "sha256": "6f697d5f8b9a3f349d5ba9780462a7dcb84cb0cdc16c5bacc098549af8127300"
  },
  {
    "path": "view/captions.js",
    "bytes": 26706,
    "sha256": "5e4759d29d10428e073dac7242a65acaf8901866d193f2dea203858592f95268"
  },
  {
    "path": "view/changes.js",
    "bytes": 2610,
    "sha256": "fc20123d569a74f0e04e1bf642e299dd66e9806a4f077db05cf497dcd8d230ad"
  },
  {
    "path": "view/edit-view.js",
    "bytes": 30630,
    "sha256": "12f9e79e56d2d75c165890a106610ba55be0250c3ccde1808a7a6e2cfd5fb369"
  },
  {
    "path": "view/film-strip.js",
    "bytes": 4275,
    "sha256": "fe1b5b79c75688e3d245120efb17c1700c9a3a3bdf1e1701b4ac528b4b86dbb0"
  },
  {
    "path": "view/find-camera.js",
    "bytes": 6019,
    "sha256": "b08364a46013ace71b1ecb82c6fc80fc849d18331be0b1efd8d41f4479b166d7"
  },
  {
    "path": "view/first-cut.js",
    "bytes": 10275,
    "sha256": "6d915181c742ba72265ced9ded0a1d31627bbce2996af3571bade2d531ee7747"
  },
  {
    "path": "view/inspector.js",
    "bytes": 13944,
    "sha256": "8603d1a9788fdc11776f5ae53e1184b2db321c6d285d4d4f776cd04d86d7d18f"
  },
  {
    "path": "view/levels.js",
    "bytes": 3585,
    "sha256": "83fd4e5d67f86aeb0a81f9093695270a15de042e709c0cd0e913e89bdf17980a"
  },
  {
    "path": "view/pictures.js",
    "bytes": 1474,
    "sha256": "2204167b4b4b5146236b38cf39c54903577c82906f9cb8d2cfe39ea1dd072403"
  },
  {
    "path": "view/render-box.js",
    "bytes": 10860,
    "sha256": "bb1173ff29bd28dc5f9b43b9795b5ceeeb7e639b447a9a54a0187b48c88bcca4"
  },
  {
    "path": "view/shuttle.js",
    "bytes": 2412,
    "sha256": "6d872bda6c40b74c8055a8c62974cc6c08c720b68d7a76a75e2cbe09c5e4b1f8"
  },
  {
    "path": "view/start-view.js",
    "bytes": 11320,
    "sha256": "f805780be61428961bd089b28321902ee9bc293d0e2fc61dda93b85189a67ce2"
  },
  {
    "path": "view/studio.css",
    "bytes": 15199,
    "sha256": "d69050a85f1d98b5e86f1a86cb20967668c1a173c0f88f37761cf111aca9ac46"
  },
  {
    "path": "view/studio.js",
    "bytes": 57098,
    "sha256": "c569e0ed10e157516da04ffaab22cc3feec96c496c52183e52e576495b1ef0ca"
  },
  {
    "path": "view/timeline.js",
    "bytes": 49430,
    "sha256": "c43ee0ceb27e21055acd6f6b1b9ff9c053d0ae58de247469c3184e887f3ef422"
  },
  {
    "path": "view/tools.js",
    "bytes": 14218,
    "sha256": "b6e0d2f4d18da7ae4cc251ae510c642adbca6871aaae7ac76bb25279304c37ed"
  },
  {
    "path": "view/ui.js",
    "bytes": 10064,
    "sha256": "b531e33d0878d5571c5ef28990a2b4059d1c09e763bdf4023bad308f04865d6d"
  },
  {
    "path": "view/words-text.js",
    "bytes": 18820,
    "sha256": "0245a3d1f1e20da7d25aaed1f4cac4cb3a09f7079eee427044343747106399ee"
  },
  {
    "path": "view/words.js",
    "bytes": 11441,
    "sha256": "ebb20475a6c07817fdcf16bab3397de6f73ba6988124a4d53500fa35fb7d0f17"
  }
];
// The builder puts the version and verified file list above this line.
const scope = self.registration.scope;
const prefix = 'editor:' + scope + ':';
const current = prefix + VERSION;
const urls = new Map(FILES.map(f => [new URL(f.path, scope).href, f]));
async function verified(url, entry) {
  const response = await fetch(url, { cache: 'no-store', redirect: 'error', credentials: 'omit' });
  if (!response.ok) throw Error('Unavailable: ' + entry.path);
  const bytes = await response.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (Array.from(digest, x => x.toString(16).padStart(2, '0')).join('') !== entry.sha256)
    throw Error('Incomplete release: ' + entry.path);
  const headers = new Headers(response.headers);
  headers.delete('content-encoding');
  headers.delete('content-length');
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  if (entry.path === 'index.html') headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  return new Response(bytes, { headers });
}
// One retry per failed install operation. Never retry normal page requests.
async function saveOffline(save) {
  try { return await save(); }
  catch (error) {
    if (!self.navigator.onLine) throw error;
    await new Promise(resolve => setTimeout(resolve, 600));
    if (!self.navigator.onLine) throw error;
    return save();
  }
}
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await saveOffline(() => caches.open(current));
  const pending = Array.from(urls);
  await Promise.all(Array.from({ length: 5 }, async () => {
    while (pending.length) {
      const [url, file] = pending.shift();
      await saveOffline(async () => cache.put(url, await verified(url, file)));
    }
  }));
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith(prefix) && key !== current) await caches.delete(key);
  }
  await clients.claim();
})()));
self.addEventListener('message', event => {
  if (event.data !== 'update' || !event.source) return;
  event.waitUntil((async () => {
    const windows = (await clients.matchAll({ type: 'window', includeUncontrolled: true }))
      .filter(client => client.url.startsWith(scope));
    if (windows.length === 1 && windows[0].id === event.source.id) await self.skipWaiting();
    else event.ports[0]?.postMessage('busy');
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (!url.href.startsWith(scope)) return;
  url.search = '';
  if (url.href === scope) url.pathname += 'index.html';
  const file = urls.get(url.href);
  // Speech downloads and verifies its own large files only when requested.
  if (!file) return;
  event.respondWith((async () => {
    const cache = await caches.open(current);
    return await cache.match(url.href) || verified(url.href, file);
  })());
});
