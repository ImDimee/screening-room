// Only data crosses the boundary. Word and range numbers start at 1.
const ok = test => { if (!test) throw Error('Check the word numbers, their order and the corrections. Nothing was changed.') }
export const exact = (x, keys) => x && typeof x === 'object' && !Array.isArray(x) &&
  Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x,k))
export const safe = (s,n) => typeof s === 'string' && s.length <= n && !!s.trim() &&
  !/[\x00-\x1f\x7f<>\\/\u202a-\u202e\u2066-\u2069]|(?:https?|file|javascript|data):|[\w-]+\.(?:exe|mov|mp4|json|cmd|ps1|mkv|com|org|net)\b/i.test(s)
export function checkPicks(picks,words) {
  ok(exact(picks,['keep','order','title','captionFixes']))
  const {keep,order,title,captionFixes}=picks
  ok(Array.isArray(keep)&&keep.length<=60&&Array.isArray(order)&&order.length===keep.length)
  ok(title===''||safe(title,90))
  const index=n=>Number.isSafeInteger(n)&&n>=1&&n<=words.length
  let last=0
  for(const r of keep){
    ok(exact(r,['from','to'])&&index(r.from)&&index(r.to)&&r.from>last&&r.to>=r.from)
    last=r.to
  }
  ok(new Set(order).size===order.length&&order.every(i=>Number.isInteger(i)&&i>0&&i<=keep.length))
  ok(Array.isArray(captionFixes)&&captionFixes.length<=100)
  const fixed=new Set()
  for(const f of captionFixes){
    ok(exact(f,['word','text'])&&index(f.word)&&!fixed.has(f.word)&&safe(f.text,60)&&!/\s/.test(f.text))
    ok(!keep.length||keep.some(r=>r.from<=f.word&&r.to>=f.word))
    fixed.add(f.word)
  }
  return {keep,order,title,captionFixes}
}
