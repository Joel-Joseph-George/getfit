/**
 * Malayalam dish names have no fixed spelling in English letters: puttu, putt and
 * pootu are one dish, and so are meen curry and meen kari. This turns a word into
 * a rough key of how it sounds, so spellings of the same word get the same key.
 * Keys are only compared with each other and never shown.
 */

/** Applied in order to a lower-case word. */
const SOUNDS: readonly (readonly [RegExp, string])[] = [
  // "puttum kadalayum" (puttu and kadala): the ending means "and".
  [/(?<=.{3})y?um$/, ""],
  // "Cemmeen": before e and i, people leave the h out of ch.
  [/c(?=[ei])/g, "ch"],
  // Pairs of letters for one sound, before the single letters in them.
  [/zh?/g, "l"],
  [/sh/g, "s"],
  [/ch|j/g, "1"], // A digit for now, so the next rule leaves it alone.
  [/[ckgq]h?/g, "k"],
  [/1/g, "c"],
  [/[td]h?/g, "t"],
  [/ph|f|bh?/g, "p"],
  [/w/g, "v"],
  // Long and short vowels, and the y that glides between them.
  [/[eiy]+/g, "i"],
  [/[ou]+/g, "u"],
  [/(?<=.)h/g, ""],
  [/(.)\1+/g, "$1"],
  // The short u that many words end in is often left out.
  [/(?<=..)u$/, ""],
];

/** How a word sounds. Words in Malayalam letters come back unchanged. */
export function soundKey(word: string): string {
  return SOUNDS.reduce((key, [from, to]) => key.replace(from, to), word.toLowerCase());
}

/** The everyday Malayalam and English words for the same thing, as in dish names. */
const SAME: readonly (readonly string[])[] = [
  ["curry", "kari"],
  ["fish", "meen"],
  ["chicken", "kozhi"],
  ["egg", "mutta"],
  ["prawn", "prawns", "chemmeen", "konju"],
  ["squid", "koonthal", "kanava"],
  ["cabbage", "muttakoose", "muttakos"],
  ["duck", "tharavu"],
  ["stew", "ishtu"],
  ["pathiri", "pathil", "pathal"],
  ["porotta", "parotta", "paratha", "prata"],
];
const FIRST_OF = new Map(
  SAME.flatMap((words) => words.map((w) => [soundKey(w), soundKey(words[0]!)])),
);
/** Whether a word is one of those: then what it means is known, however it's spelled. */
export const hasOtherNames = (word: string): boolean => FIRST_OF.has(soundKey(word));

const CURRY = soundKey("curry");
/** "Meencurry" and "kadalakari" are two words written as one. */
const ENDS_IN_CURRY = /^(.{3,})(?:curry|kar[iy])$/;

/** The key or keys to look a word up by. None when too little is left to tell words apart ("zzz"). */
export function soundKeys(word: string): string[] {
  const [, before] = ENDS_IN_CURRY.exec(word.toLowerCase()) ?? [];
  if (before) return [...soundKeys(before), CURRY];
  const key = soundKey(word);
  return key.length > 1 ? [FIRST_OF.get(key) ?? key] : [];
}
