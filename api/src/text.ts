// Turns any word into a "search key" so that users can type with or without
// Turkish letters: "Soğan", "SOGAN" and "sogan" all become "sogan".
export function normalize(input: string): string {
  return input
    .trim()
    .toLocaleLowerCase('tr-TR') // Turkish rules: "I" -> "ı", "İ" -> "i"
    .replace(/ı/g, 'i') // dotless ı has no base letter, so map it by hand
    .normalize('NFD') // split letters from accents: "ş" -> "s" + cedilla
    .replace(/\p{M}/gu, ''); // drop the accent marks (ç ğ ö ş ü â î û)
}

// In SQL LIKE, % _ and [ are wildcards. Escape them so a user typing "%"
// searches for a literal percent sign instead of "match everything".
export function escapeLike(input: string): string {
  return input.replace(/[%_[]/g, '[$&]');
}
