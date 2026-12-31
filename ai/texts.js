// The same texts as the .txt files beside this one, for the version that is one single file. The .txt files are the ones to change:
// a test stops the build when the two are not alike.
// tested: true only after the format passed its own test on clips it had not seen (stage/own-editor-v2/brain/PROOF.md).

/** Untested formats are shown, with "not tested yet" beside them. Has to be false in a version for other people. */
export const SHOW_UNTESTED = false;

export const GUIDE = `ABOUT THIS REQUEST

This is about one video that I want to make shorter.`;

export const FORMAT_TEXTS = [
  { id: 'white-bar', tested: false, text: `Name: White bar
About: Face on top, game below, one line between them
Layout: white-bar

The face camera is at the top, the game is below it, and a white bar with one line of text lies between the two.` },
  { id: 'camera-on-top', tested: false, text: `Name: Camera on top
About: Face camera above, the game below, words where they meet
Layout: moving-line

The face camera is at the top, the game is below it, and the captions stand where the two pictures meet.` },
  { id: 'question-on-top', tested: false, text: `Name: Question on top
About: One question at the top of the screen
Layout: none

The video fills the screen and one question stands at the top of it in white text.` },
  { id: 'story-cut', tested: false, text: `Name: Story cut
About: The spoken words on the screen
Layout: none

The video fills the screen and the spoken words stand in the lower middle of it in white text.` },
  { id: 'fast-montage', tested: false, text: `Name: Fast montage
About: Several short pieces, one after another
Layout: none

The video fills the screen and shows several short pieces, one after another.` },
];
