// Word replacements from a text file, one rule per line:
//
//   fuck=sweet        whole word, any case: "fuck", "Fuck", "FUCK"
//   fuck*=sweet       * matches the rest of a word: "fucking", "fucked"
//   son of a=bunny    phrases work too
//   badword=          an empty replacement removes the word
//   # comment         lines starting with # are ignored
//
// The file is watched, so edits apply to new messages without a restart.

import fs from 'node:fs';
import path from 'node:path';

const WORD_CHAR = '[\\p{L}\\p{N}_]';

/**
 * @typedef {{ from: string, to: string }} Rule
 */

/**
 * @param {string} text  Contents of the rules file.
 * @returns {{ rules: Rule[], skipped: { line: number, text: string }[] }}
 */
export function parseRules(text) {
  const rules = [];
  const skipped = [];

  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;

    const separator = line.indexOf('=');
    const from = separator > 0 ? line.slice(0, separator).trim() : '';
    if (!from.replace(/\*/g, '')) {
      skipped.push({ line: index + 1, text: line });
      return;
    }
    rules.push({ from, to: line.slice(separator + 1).trim() });
  });

  return { rules, skipped };
}

/**
 * Builds a function that applies all rules to a piece of text.
 * All rules are combined into one regular expression, longest first, so
 * "son of a bitch" wins over "bitch" and nothing is ever replaced twice.
 * @param {Rule[]} rules
 * @returns {(text: string) => string}
 */
export function compileRules(rules) {
  if (rules.length === 0) return (text) => text;

  const sorted = [...rules].sort((a, b) => b.from.length - a.from.length);
  const alternatives = sorted.map((rule) => `(${toPattern(rule.from)})`).join('|');
  const regex = new RegExp(`(?<!${WORD_CHAR})(?:${alternatives})(?!${WORD_CHAR})`, 'giu');

  return (text) =>
    text.replace(regex, (match, ...groups) => {
      const ruleIndex = groups.findIndex((group) => group !== undefined);
      return matchCase(match, sorted[ruleIndex].to);
    });
}

/**
 * Loads the rules file and reloads it whenever it changes.
 * @param {string} file
 * @param {(...args: unknown[]) => void} log
 */
export function watchWordFilter(file, log) {
  const fileName = path.basename(file);
  let apply = compileRules([]);
  let reloadTimer = null;

  function load() {
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch (err) {
      apply = compileRules([]);
      log(err.code === 'ENOENT' ? `${fileName} not found, no words are replaced` : `can't read ${fileName}: ${err.message}`);
      return;
    }

    const { rules, skipped } = parseRules(text);
    for (const { line, text: content } of skipped) {
      log(`${fileName} line ${line} skipped, expected word=replacement: "${content}"`);
    }
    apply = compileRules(rules);
    log(`loaded ${rules.length} word replacement${rules.length === 1 ? '' : 's'} from ${fileName}`);
  }

  load();

  // Watch the folder, not the file: many editors save by replacing the file.
  let watcher = null;
  try {
    watcher = fs.watch(path.dirname(file), (_event, changed) => {
      if (changed && changed !== fileName) return;
      clearTimeout(reloadTimer);
      reloadTimer = setTimeout(load, 200);
    });
  } catch (err) {
    log(`not watching ${fileName} for changes: ${err.message}`);
  }

  return {
    /** @param {string} text */
    apply: (text) => (text ? apply(text) : text),
    close() {
      clearTimeout(reloadTimer);
      watcher?.close();
    },
  };
}

/** Escapes a rule for use in a regex; `*` becomes "any word characters". */
function toPattern(word) {
  return word
    .split('*')
    .map((piece) => piece.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'))
    .join(`${WORD_CHAR}*`);
}

/**
 * Keeps the shouting level of the original: "FUCK" → "SWEET", "Fuck" → "Sweet".
 * A replacement written with its own capitals is used exactly as written.
 */
function matchCase(original, replacement) {
  if (!replacement || replacement !== replacement.toLowerCase()) return replacement;

  const letters = original.replace(/[^\p{L}]/gu, '');
  const isUpper = (s) => s === s.toUpperCase() && s !== s.toLowerCase();

  if (letters.length > 1 && isUpper(letters)) return replacement.toUpperCase();
  if (letters && isUpper(letters[0])) return replacement[0].toUpperCase() + replacement.slice(1);
  return replacement;
}
