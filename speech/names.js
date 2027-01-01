// Minecraft words, so the speech part writes them the way the game does. It reads HINT before it listens; HINT is never part of the answer.
// "Uh" and "um" stand in it on purpose: without them the speech part leaves them out, and then they cannot be cut.
export const HINT = ' Um, so, uh, we are playing Minecraft. Uh, the iron golem hit me, so, um, I threw an ender pearl, uh, ate a golden apple and, uh, took my netherite sword, bow, shield, totem and depth strider boots.';
/** Below this a word is shown as "check this one". Nothing is changed by itself. */
export const UNSURE = 0.5;
// Small everyday words are nearly always right, also when the speech part is not sure of them. They get a mark only far below that.
const EVERYDAY = new Set("a an and are at be but do for get go got had have he her him how i if in is it just like me my no not of oh ok okay on or she so still that thats the them then there they this to up us was we what when who why with yeah yes yo you your".split(' '));
export const isUnsure = w => { const s = String(w?.word ?? w?.text ?? '').toLowerCase().replace(/[^a-z]/g, ''); return !/^(?:u+h*m*|e+r+m*|h+m+|m{2,})$/.test(s) && w?.sure < (EVERYDAY.has(s) ? 0.25 : UNSURE); };
export const NAMES = ['iron golem', 'golem', 'creeper', 'enderman', 'ender pearl', 'ender dragon', 'netherite', 'nether', 'elytra', 'totem', 'shulker', 'warden', 'wither', 'skeleton', 'zombie', 'piglin', 'villager', 'pillager', 'ravager', 'blaze', 'ghast', 'slime', 'phantom', 'axolotl', 'golden apple', 'crossbow', 'trident', 'mace', 'wind charge', 'shield', 'sword', 'pickaxe', 'axe', 'bow', 'arrow', 'potion', 'obsidian', 'bedrock', 'diamond', 'emerald', 'redstone', 'lava', 'cobweb', 'pumpkin', 'crafting table', 'furnace', 'chest', 'anvil', 'beacon', 'spawner', 'portal', 'stronghold', 'bastion', 'fortress', 'chestplate', 'helmet', 'leggings', 'boots', 'enchantment', 'sharpness', 'protection', 'hotbar', 'inventory', 'hearts', 'TNT', 'end crystal', 'respawn anchor'];

/** Text as word pieces of the model: always the longest piece that fits. */
export function hintPieces(text, words) {
  const ids = new Map(words.map((w, i) => [w, i])), s = text.replace(/ /g, '\u0120'), out = [];
  for (let i = 0; i < s.length;) {
    let n = Math.min(16, s.length - i); while (n > 1 && !ids.has(s.slice(i, i + n))) n--;
    if (ids.has(s.slice(i, i + n))) out.push(ids.get(s.slice(i, i + n)));
    i += n;
  }
  return out;
}
const bare = s => String(s).toLowerCase().replace(/[^a-z]/g, '');
function apart(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return row[b.length];
}
/** Up to three Minecraft words that look like this one. Only offered, never put in by itself. */
export function namesLike(word) {
  const w = bare(word); if (w.length < 3) return [];
  return NAMES.map(n => ({ n, far: apart(w, bare(n)) / Math.max(w.length, bare(n).length) })).filter(x => x.far > 0 && x.far <= 0.5).sort((a, b) => a.far - b.far).slice(0, 3).map(x => x.n);
}
