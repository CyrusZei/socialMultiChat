import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compileRules, parseRules, watchWordFilter } from '../src/word-filter.js';

describe('parseRules', () => {
  it('reads rules and skips comments, blank lines and broken lines', () => {
    const { rules, skipped } = parseRules('# comment\n\nfuck=sweet\nbad=\nno equals sign\n=nothing\n');
    assert.deepEqual(rules, [
      { from: 'fuck', to: 'sweet' },
      { from: 'bad', to: '' },
    ]);
    assert.deepEqual(skipped, [
      { line: 5, text: 'no equals sign' },
      { line: 6, text: '=nothing' },
    ]);
  });

  it('keeps everything after the first = as the replacement', () => {
    assert.deepEqual(parseRules('a=b=c').rules, [{ from: 'a', to: 'b=c' }]);
  });
});

describe('compileRules', () => {
  const apply = compileRules(
    parseRules(
      [
        'fuck=sweet',
        'shit*=stuff',
        'son of a bitch=bunny',
        'bitch=pup',
        'hej=Hallå',
        'bad=',
        'sweet=NOPE',
      ].join('\n'),
    ).rules,
  );

  const cases = [
    ['fuck', 'sweet', 'replaces a whole word'],
    ['Fuck yeah', 'Sweet yeah', 'keeps a capital first letter'],
    ['FUCK THIS', 'SWEET THIS', 'keeps shouting'],
    ['what the fuck!', 'what the sweet!', 'stops at punctuation'],
    ['fucking', 'fucking', 'leaves longer words alone without *'],
    ['shitty shit shitstorm', 'stuff stuff stuff', 'replaces longer words with *'],
    ['you son of a bitch', 'you bunny', 'prefers the longest phrase'],
    ['you  son   of a bitch', 'you  bunny', 'allows extra spaces inside a phrase'],
    ['bitch please', 'pup please', 'still applies the shorter rule alone'],
    ['hej på dig', 'Hallå på dig', 'uses a capitalized replacement as written'],
    ['ändå fuck', 'ändå sweet', 'handles Swedish letters around a word'],
    ['åfuck', 'åfuck', 'treats Swedish letters as part of a word'],
    ['so bad lol', 'so  lol', 'removes a word with an empty replacement'],
    ['fuck fuck', 'sweet sweet', 'replaces every match'],
    ['sweet', 'NOPE', 'applies a rule for the replacement word itself'],
  ];

  for (const [input, expected, description] of cases) {
    it(description, () => assert.equal(apply(input), expected));
  }

  it('does nothing without rules', () => {
    assert.equal(compileRules([])('fuck'), 'fuck');
  });
});

describe('watchWordFilter', () => {
  it('loads the file and picks up changes without a restart', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'word-filter-'));
    const file = path.join(dir, 'replacements.txt');
    fs.writeFileSync(file, 'fuck=sweet\n');

    const filter = watchWordFilter(file, () => {});
    try {
      assert.equal(filter.apply('fuck'), 'sweet');
      fs.writeFileSync(file, 'fuck=lovely\n');
      await new Promise((resolve) => setTimeout(resolve, 700));
      assert.equal(filter.apply('fuck'), 'lovely');
    } finally {
      filter.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('replaces nothing when the file is missing', () => {
    const filter = watchWordFilter(path.join(os.tmpdir(), 'does-not-exist-12345.txt'), () => {});
    assert.equal(filter.apply('fuck'), 'fuck');
    filter.close();
  });
});
