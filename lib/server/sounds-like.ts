/**
 * Compare names by sound. Sofia and Sophia, or Maier, Meyer and Mayr, sound the same on the phone, so
 * spelling alone would miss them. Uses Kölner Phonetik (Cologne phonetics), made for German names.
 * https://de.wikipedia.org/wiki/K%C3%B6lner_Phonetik
 */
export function soundCode(word: string): string {
  const w = word
    .toUpperCase()
    .replace(/Ä/g, "A")
    .replace(/Ö/g, "O")
    .replace(/Ü/g, "U")
    .replace(/ß|ẞ/g, "S")
    .normalize("NFD")
    .replace(/[^A-Z]/g, "");
  let code = "";
  for (let i = 0; i < w.length; i++) {
    const [c, prev, next] = [w[i], w[i - 1] ?? "", w[i + 1] ?? ""];
    const oneOf = (s: string, x: string) => x !== "" && s.includes(x);
    if ("AEIJOUY".includes(c)) code += "0";
    else if (c === "B") code += "1";
    else if (c === "P") code += next === "H" ? "3" : "1";
    else if ("DT".includes(c)) code += oneOf("CSZ", next) ? "8" : "2";
    else if ("FVW".includes(c)) code += "3";
    else if ("GKQ".includes(c)) code += "4";
    else if (c === "C") {
      if (i === 0) code += oneOf("AHKLOQRUX", next) ? "4" : "8";
      else code += !oneOf("SZ", prev) && oneOf("AHKOQUX", next) ? "4" : "8";
    } else if (c === "X") code += oneOf("CKQ", prev) ? "8" : "48";
    else if (c === "L") code += "5";
    else if ("MN".includes(c)) code += "6";
    else if (c === "R") code += "7";
    else if ("SZ".includes(c)) code += "8";
  }
  const single = code.replace(/(.)\1+/g, "$1");
  return single.slice(0, 1) + single.slice(1).replace(/0/g, "");
}

const words = (s: string) => s.split(/[\s-]+/).filter((w) => w.length > 1);

/** Every name the caller gave must sound like one on the booking. "Klein" matches "Sofia Klein". */
export function soundsLike(heard: string, onFile: string): boolean {
  const file = words(onFile).map(soundCode);
  const said = words(heard).map(soundCode);
  return said.length > 0 && said.every((c) => file.includes(c));
}

/** How many letters differ. Used to forgive one or two misheard letters in a booking reference. */
export function letterDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
