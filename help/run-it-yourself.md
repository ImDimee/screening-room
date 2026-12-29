# Run a downloaded copy

**Most people don't need this.** Just [open the editor](https://imdimee.github.io/screening-room/).

This page is for people who want their own copy on their computer. Only use a copy from the official GitHub page.

## You need

- Windows with Edge or Chrome, or Linux with a new Chrome
- [Python 3](https://www.python.org/downloads/)

## Windows

1. Download the copy. If it is a ZIP file, right-click it and choose **Extract All**.
2. Open the folder that has `index.html` and `app.js` in it.
3. Click the address bar of that folder window, type `cmd` and press **Enter**. A black window opens.
4. Type this and press **Enter**:

```
python -m http.server 8080 --bind 127.0.0.1 --directory .
```

5. Open http://127.0.0.1:8080/ in Edge or Chrome.
6. Keep the black window open while you edit. When you are done, save your work, click the black window and press **Ctrl+C**.

Don't open `index.html` with a double-click. That does not work.

## Linux

1. Name the folder with `index.html` in it `screening-room`.
2. Open a terminal in the folder **above** it.
3. Run this:

```
python3 -m http.server 8080 --bind 127.0.0.1 --directory .
```

4. Open http://127.0.0.1:8080/screening-room/ in Chrome.
5. Keep the terminal open while you edit. Press **Ctrl+C** in it when you are done.

Some versions of Chrome on Linux can't make every kind of sound or picture. Play your saved video to check it.

## Good to know

- If it says that 8080 is in use, take another number, like 8090, in the command and in the address. Keep using the same number, or you won't see your projects.
- Your own copy and the public page don't share projects. To move them, read [Keeping a copy of your work](keep-a-copy.md).

[Back to all help pages](README.md)
