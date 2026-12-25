import { readFileSync } from "node:fs";
import { join } from "node:path";

let dict: Set<string> | null = null;

/** Server-side dictionary check – loaded once per server instance from public/words.txt. */
export function serverIsWord(word: string) {
  dict ??= new Set(readFileSync(join(process.cwd(), "public", "words.txt"), "utf8").toUpperCase().split(/\r?\n/).filter(Boolean));
  return dict.has(word);
}
