const VERSION = "editor-2617-r2-8ec8a1b0a08d06e8";
const FILES = [
  {
    "path": "ai/ask.js",
    "bytes": 3276,
    "sha256": "74abd11dfe7a860c9ef2326a10c5cfd5031e0535b5ed35ed15b06f35bf89487a"
  },
  {
    "path": "ai/assistant.js",
    "bytes": 16053,
    "sha256": "04cfc0cc01d8efb9420e6548210b8c3fe21fe24a670c04c05aa4c4472a115ce5"
  },
  {
    "path": "ai/changes.js",
    "bytes": 22973,
    "sha256": "4d53d0167a053f612f6fc0750dfdf3ada454de42d3b6fcc07cb624fc54eae6e2"
  },
  {
    "path": "ai/chat.css",
    "bytes": 10708,
    "sha256": "5092e2e4e2c8f69809ee53857fa8f48070c30ec469e4cc40e2a71236ac9f8891"
  },
  {
    "path": "ai/chat.js",
    "bytes": 18138,
    "sha256": "25a092fc0a8f5fe705800cdcc9f21c551604698d847c6a6d53bc340727dfdd7b"
  },
  {
    "path": "ai/checked.js",
    "bytes": 7981,
    "sha256": "e0f11b0144cef13b20643c389e18d283b2a4fc81704f503210376ab712fd7e43"
  },
  {
    "path": "ai/direct.js",
    "bytes": 8063,
    "sha256": "164cd867a41718dde39b432448f69bf799266b4ac1365ca7959d741272508818"
  },
  {
    "path": "ai/exchange.js",
    "bytes": 17005,
    "sha256": "94fd3f8650c09a61fc721dd383e4c66f1de7dd1812a5c786c56a1fc7d34716de"
  },
  {
    "path": "ai/face.js",
    "bytes": 3136,
    "sha256": "a0c7ca5dc16645f35140623ab7a8778422236bbfaa163652c1805fca9c9bb5fb"
  },
  {
    "path": "ai/picks.js",
    "bytes": 1554,
    "sha256": "ea4de6e1b85cc40a4184a2f661a94e1387903534ef79e9c92687b9fe3fe30374"
  },
  {
    "path": "ai/ready.js",
    "bytes": 1746,
    "sha256": "c9c66031531c8236460a9fe3d522eaef44c002d29ca1cab1c843319a43dbe1fd"
  },
  {
    "path": "ai/run.js",
    "bytes": 12530,
    "sha256": "61b664b83bcd522171438895d609a41b57b751d98e0b9db924e5c7ebc66faf47"
  },
  {
    "path": "ai/understand.js",
    "bytes": 37303,
    "sha256": "8b313f9d74884f50f9089d9de1c7daf4a71e7250cd4dcaa1b73afcaaaa306179"
  },
  {
    "path": "ai/whole.js",
    "bytes": 18308,
    "sha256": "5f435422e1c5533c328d756ceeb7efae65f57149e7943d2e139c6c446eddb0ef"
  },
  {
    "path": "app/Apache-2.0.txt",
    "bytes": 11358,
    "sha256": "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30"
  },
  {
    "path": "app/index.js",
    "bytes": 6322,
    "sha256": "98a54c45398e372bce665a3b15ae2b7f3781302f9753d87e957f84a2f9c1704e"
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
    "path": "app.js",
    "bytes": 2244,
    "sha256": "a0fe51c8884602bb3a2c2cc6a74ea3fab517da946b5ef43580aac3245b00f361"
  },
  {
    "path": "core/audio.js",
    "bytes": 23189,
    "sha256": "a2ef67480819e6bf18bc78efea23d09bcb4eb03b146dc404e1807616e0c28c47"
  },
  {
    "path": "core/comp.js",
    "bytes": 31225,
    "sha256": "f65b3e0bca6a6ab77553e7cf08c88648cc2e728bf891581313800a63c0477883"
  },
  {
    "path": "core/draw.js",
    "bytes": 15815,
    "sha256": "6f2a231f519e535e921ab4126a4bf6d3682e5fdfdb66b5ec7cf505297c173839"
  },
  {
    "path": "core/ease.js",
    "bytes": 5069,
    "sha256": "f05cfc173d4811579634d79c25f84a501a10519f8208a85196602b02d0b70a4c"
  },
  {
    "path": "core/edit.js",
    "bytes": 30010,
    "sha256": "feb90bfefe25bbaf367eed0326adb9a0a8cfc236a303e365ac73393c636f9467"
  },
  {
    "path": "core/follow.js",
    "bytes": 8511,
    "sha256": "64d59b42e36177b7b8460775995794631bf003ddd48f2fe4d779830e79451346"
  },
  {
    "path": "core/fx.js",
    "bytes": 12650,
    "sha256": "26bf68b6da93eca9934958c86f7af8a55f8c1deebe27e2a591da9bbffd6a5f62"
  },
  {
    "path": "core/loudness.js",
    "bytes": 3820,
    "sha256": "3761d4b7326ed21dd4a57bc8903f3219873300246346a5d6a6a9cc73e2b03ca4"
  },
  {
    "path": "core/media.js",
    "bytes": 3264,
    "sha256": "c25b2b43608662049486bf6442c931f21aef6594a06b1045c3cbb8ea1ecd19cd"
  },
  {
    "path": "core/more-ops.js",
    "bytes": 52099,
    "sha256": "3d4de3eb07ffaa31fd643b652396edc1e280180be9d75c39347fa411d9b4cec2"
  },
  {
    "path": "core/ops.js",
    "bytes": 16419,
    "sha256": "5905f078118005dc133e06701c42044f651634c6345a33ad38dd820543609230"
  },
  {
    "path": "core/player.js",
    "bytes": 25962,
    "sha256": "242dc30d8b176c0f3a1c10847359556b77dbabfea2b254ba0af4503c4b49a9b2"
  },
  {
    "path": "core/preview-worker.js",
    "bytes": 4368,
    "sha256": "1264f9235c24627405f8ed1444cafbf5abf35fceb6508adddcf576e54dbd2f90"
  },
  {
    "path": "core/safe-project.js",
    "bytes": 5763,
    "sha256": "d6db151c2637578d797f1cf894683d3e83ec26b91ead79a6f4035e7054782d13"
  },
  {
    "path": "core/text.js",
    "bytes": 21282,
    "sha256": "52b79d6cf08469cc7c5920840d37c1cd31f6f6888dfdf06abe8c6a3a753fd2e0"
  },
  {
    "path": "core/worker.js",
    "bytes": 259,
    "sha256": "0fae6cd796b7f5051bbafe403780c2d6d9fceb111f2c43d93428bc09ac669394"
  },
  {
    "path": "counts.js",
    "bytes": 1299,
    "sha256": "d848eec098082fd65d2d714d25353d562024935eff9298c730155d6758369ee6"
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
    "bytes": 1017107,
    "sha256": "e66eff5cfc8d1bf5326e880114565ec5e1dde382075fe90df89d880a0462fd34"
  },
  {
    "path": "LICENSE",
    "bytes": 1083,
    "sha256": "c2b0df91b019f862a54d3023d9c0601a35929f4118b2c30663887c927f6fa6fa"
  },
  {
    "path": "local/api.js",
    "bytes": 29310,
    "sha256": "4a7f5e0304228945bae70f39c4374e2bcbafdd32fe8e65ca0e9556f447a0bf20"
  },
  {
    "path": "local/clip-store.js",
    "bytes": 220,
    "sha256": "4d9ddfe30d652bd0478ff3bff60c6ea67261a6b49bbf4136921aa1e17e22f945"
  },
  {
    "path": "local/files.js",
    "bytes": 17526,
    "sha256": "30e48587e632916dff0b0608184a080e29bfd48c901df946d3c4de031ce35531"
  },
  {
    "path": "local/from-link.js",
    "bytes": 4129,
    "sha256": "605411648ce1b4f489a057fea463779d67540dbdff4cbf70b01ee643156bea77"
  },
  {
    "path": "local/optional.js",
    "bytes": 654,
    "sha256": "323398ec41768d6985d41e98be05216d41b88bd1f192b2d2ac33176fbd991706"
  },
  {
    "path": "local/own-copy.js",
    "bytes": 2623,
    "sha256": "1e9983d692dccbefcfdd6654bf15b98935f8289d996322f1607d89fda28e2278"
  },
  {
    "path": "local/parts.js",
    "bytes": 98,
    "sha256": "943096484e288fac4f6da5333e1c9afe205371ae4241042023c71287b159b532"
  },
  {
    "path": "local/render.js",
    "bytes": 15266,
    "sha256": "0f12875193326e9a7467b6c2602e8f08f1d2e6481af07e7137d90f4b09e9ca6c"
  },
  {
    "path": "local/video-file.js",
    "bytes": 38098,
    "sha256": "713295dc7c8aa889dafbce61a0d98f48c54f24653240cd2f7d93240a327f2661"
  },
  {
    "path": "local/write-mp4.js",
    "bytes": 9032,
    "sha256": "4db7dfba31ce41903100067875642e6f4c62379f6b2644068610ff1af8c81920"
  },
  {
    "path": "look/boot.js",
    "bytes": 1188,
    "sha256": "2752180eaf4f5ae5ef893d479a49d2ce9db6c3ed71f17068337abe1c23fc3cff"
  },
  {
    "path": "look/colors.css",
    "bytes": 8419,
    "sha256": "e4b358dbd254a75ab9425c1d46ed26b05737a0abe4287cb45d5ceae3f1a201b5"
  },
  {
    "path": "look/page.css",
    "bytes": 18033,
    "sha256": "598d250bad766f726f2b2bd96eaec22286a8ac5d447a87ad4342615deb43342c"
  },
  {
    "path": "look/theme.css",
    "bytes": 6291,
    "sha256": "f5dca0f6dd507b3d872e90b722689da43904de7c8e02f1b3b737544b92cc3656"
  },
  {
    "path": "look/timeline.css",
    "bytes": 7424,
    "sha256": "dad46ce20ffbc3de7f8ecc29d8786edb12b33fb0ede4910f2a853134d5356868"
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
    "bytes": 2607,
    "sha256": "8ae68ff0ee08cc7ccfafa121ee879a0b58843360b9b0595358a3985266cd4317"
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
    "bytes": 11994,
    "sha256": "95a026b1d11aa7a71827d150dbe482b9bdf6fa2a031e9f4fc824af2fad9dc9d0"
  },
  {
    "path": "smart/audio.js",
    "bytes": 6076,
    "sha256": "d4280b6541f3234f2a717cfb31a772587748addc5f198979f233c37a27620159"
  },
  {
    "path": "smart/formats.js",
    "bytes": 6994,
    "sha256": "1ad0cb288e44560c1becef3905effcbc1d001ea49a34b2b65348f785c7647512"
  },
  {
    "path": "smart/formats3.js",
    "bytes": 16368,
    "sha256": "eccb5261e7f4e015841a7ff9e5926a29b1e4624e1dd283d849e58909cd95d87c"
  },
  {
    "path": "smart/index.js",
    "bytes": 629,
    "sha256": "fd4725423b8c7f90cbc2c1c19a5231d4242bd71e126ad70e26977e10107d20a9"
  },
  {
    "path": "smart/local-speech.js",
    "bytes": 5742,
    "sha256": "0afdf322efdf3b08d1a0b67079705f8405be15f8cd0363733136e9c2162f2d60"
  },
  {
    "path": "smart/meter.js",
    "bytes": 4883,
    "sha256": "57f1c5a798e9b28b7b154e310374e41e2e23f9bab61d39f0c19bbfffd2ab22a5"
  },
  {
    "path": "smart/moving-line.json",
    "bytes": 633,
    "sha256": "ffd7d8b55aaf36588c7b5d97d72ab97983b7ad43d0195ac939143af6e3b30618"
  },
  {
    "path": "smart/panel.js",
    "bytes": 5803,
    "sha256": "eb1f38de70e19697707b0be6b3e86e28c79e74c04cdbb91b894ac41d496e05e4"
  },
  {
    "path": "smart/proposals.js",
    "bytes": 6402,
    "sha256": "41eff4ad20af85f07c49996192187c2e97229520c612dcdcbb4785d3d6ff2298"
  },
  {
    "path": "smart/quiet.js",
    "bytes": 7793,
    "sha256": "906e61aa1966e33d32def5d2c4030f8e318851144d0ca1c24575360688f84a3f"
  },
  {
    "path": "smart/smart.css",
    "bytes": 424,
    "sha256": "6587c6ff5129e6db6aaf0760292ba56e1b3dc042098ae7123b2eddb4db8fff8d"
  },
  {
    "path": "smart/tidy.js",
    "bytes": 8691,
    "sha256": "decbd2fa233b3d94d51e67651af11e9c4b485c4a34fba974b854baf6b3701bd9"
  },
  {
    "path": "smart/timeline-sound.js",
    "bytes": 712,
    "sha256": "a6c6922d3faf8c4159641e40e3924b24c71bc3f19f11c089f5248d236c6bcbce"
  },
  {
    "path": "smart/timing.js",
    "bytes": 4360,
    "sha256": "c8b1e86eeac7cd3d2224ab1d05179efa449f67729bac51ff36ed963a8e1d86ab"
  },
  {
    "path": "smart/white-bar.json",
    "bytes": 626,
    "sha256": "f9fd47fb19792f94b407048faf0e856b48defbf004aeed6eb9a607d493198085"
  },
  {
    "path": "speech/engine.js",
    "bytes": 13828,
    "sha256": "5ca852abee748f751e867f6d4e248e5338e07d2a946d92284427d406d8cdc1a3"
  },
  {
    "path": "speech/files.js",
    "bytes": 732,
    "sha256": "0f41aecad8317ef37f18bd1fd8d97aab502820d6e4f225c534758648ed7d6ec3"
  },
  {
    "path": "speech/files.json",
    "bytes": 878,
    "sha256": "eee36b120122e190271ea8837e24327ef43935a252a346e00255fa076103b72b"
  },
  {
    "path": "speech/index.js",
    "bytes": 9700,
    "sha256": "55693f2d9238fc89263d4b5540c6f8e5fff8413775cf3c6a69e3f9aa98ed7b95"
  },
  {
    "path": "speech/kept.js",
    "bytes": 3887,
    "sha256": "812c075c5231ae8886fd4d1159a7a52e4b47dbe9281c67472023ba6e629e8f70"
  },
  {
    "path": "speech/list.js",
    "bytes": 774,
    "sha256": "75023dd7c586c944e765fdf2652eb7acffb92ea9dec494db8f86cd7f2611daab"
  },
  {
    "path": "speech/names.js",
    "bytes": 3223,
    "sha256": "7436761577a8e91a95a9d4b4793b43be3e902d6d3b13c0e78ef7d81662933bd5"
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
    "bytes": 1901,
    "sha256": "a36c9bde346734c3f2a7c59e7c01a9a6e916491542671558a9cdb42d1921381c"
  },
  {
    "path": "speech/worker.js",
    "bytes": 4447,
    "sha256": "b14bf76ad64503cf54caa1219c377d535a4e6becbf440b421862fada23fe545c"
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
    "bytes": 1501,
    "sha256": "20242457fe836887f83100b51bd3d3f25165081302e060ce11fc4bbf0ad4afa3"
  },
  {
    "path": "view/camera.js",
    "bytes": 15671,
    "sha256": "53d68f7b41706bc7c953de391738b2ec489fecf3c548917d623b6ba4165b55ea"
  },
  {
    "path": "view/caption-looks.js",
    "bytes": 6592,
    "sha256": "8a64093ce642d6bc76096da36d0e6b56ddf903a270eeb45f6c2d1d5e6a28f0b0"
  },
  {
    "path": "view/captions.css",
    "bytes": 10991,
    "sha256": "6c88956ea22f8e717ec5ff7e725d39c8545d21b9d600220199319a9d96e5a0c5"
  },
  {
    "path": "view/captions.js",
    "bytes": 26978,
    "sha256": "f33a9b3472a3abd490b99c4207e423f13ffaee0aa210c8963c0b6f3efca10d42"
  },
  {
    "path": "view/changes.js",
    "bytes": 2645,
    "sha256": "8e09735b1e77272862be96bf9ca0fc2730c4b0bfa44e327289b773ba016301d4"
  },
  {
    "path": "view/edit-view.js",
    "bytes": 31024,
    "sha256": "6a032af39bca390d1b285dc218e65356bb1d31f39cc96e24e88699f1edd46d0b"
  },
  {
    "path": "view/film-strip.js",
    "bytes": 4342,
    "sha256": "99e057cacffe51cfd84b9304fd0f3db8806f9c15a7b58cfb3cbf1c34d667919b"
  },
  {
    "path": "view/find-camera.js",
    "bytes": 7861,
    "sha256": "7e1bd8583fba8c5566551f76fcf7d13c32584dcd86b63d52cfc7e29686eb7439"
  },
  {
    "path": "view/first-cut.js",
    "bytes": 17704,
    "sha256": "6999cbff6d526ebc997fc4af3b23c87969cf65feae53b71b9d35d236330153ce"
  },
  {
    "path": "view/inspector.js",
    "bytes": 14049,
    "sha256": "3de4f83c595926d497a988185b6954da9748e013f6502ec07e042562eb90725d"
  },
  {
    "path": "view/levels.js",
    "bytes": 3636,
    "sha256": "232c4e3126321f987332ad2280312cd49b4d36afdfd7586bc2bec23932ca8cda"
  },
  {
    "path": "view/many.js",
    "bytes": 17297,
    "sha256": "d08d622f900728c1aaf4f54bba0ffc245a090b6cfdd7743045def6232acf4faf"
  },
  {
    "path": "view/pictures.js",
    "bytes": 1493,
    "sha256": "22c9295aaee935538e74a676a817258f6f025fad74288cab35c02dc2467f9a4a"
  },
  {
    "path": "view/render-box.js",
    "bytes": 11114,
    "sha256": "c5496fd5a62e0aae91595b4ee45c169272d09cd29ed8d89b66cab879e455e2f8"
  },
  {
    "path": "view/scene-guard.js",
    "bytes": 2824,
    "sha256": "21a43edd64580670b7952f64d6c38542a477797880b0096f38654a803ce0d935"
  },
  {
    "path": "view/shuttle.js",
    "bytes": 2457,
    "sha256": "fa3c00adda39f7b5fc91aa6a438234b7d30e02541979c45980ab1431ab224c7e"
  },
  {
    "path": "view/start-view.js",
    "bytes": 13687,
    "sha256": "4bff92f5da6275f3fbbbbbfbf68414677f18ca0cf1b21d94b70d998673f8e885"
  },
  {
    "path": "view/studio.css",
    "bytes": 15372,
    "sha256": "55f7e63fbfb753d68f11de915be5b01c9c74a557245e4215114553fe423fc5b5"
  },
  {
    "path": "view/studio.js",
    "bytes": 60204,
    "sha256": "93312d95e4cdf7c11c29fa5ea96c3549f8fd7f308dacebdd9adf5805cfafe48d"
  },
  {
    "path": "view/timeline.js",
    "bytes": 50172,
    "sha256": "aea8be19fdcbc81bbfff4e463b5c3faa00e7ca6d2a2f9663c7eccaa20db0e82f"
  },
  {
    "path": "view/tools.js",
    "bytes": 14328,
    "sha256": "272658fe22eaf2eb6555f9a6e8fa432aafe506ee4a6d970529d55d2a24bd4be4"
  },
  {
    "path": "view/ui.js",
    "bytes": 10411,
    "sha256": "2c64c686bf6353675c4860411bb16414a0df6302fbd1f612a63933bfab2df670"
  },
  {
    "path": "view/words-text.js",
    "bytes": 20651,
    "sha256": "d26d0f381441363929f0cd81bd9ede9003177d664c077e2c81c334cd94fa6734"
  },
  {
    "path": "view/words.js",
    "bytes": 11571,
    "sha256": "7c3a43a299b90e1163f0b02f020f0308a72465b1eeee54dd923e20951e120f0b"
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
