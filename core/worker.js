// Work beside the page, so the page never stands still. The words of the program come from the page itself, never from outside.
export function makeWorker(code) {
  return new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
}
