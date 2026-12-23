'use strict';
// Pure tokenization shared by the API thread and CPU workers; no DB or secrets.
const WORD_MAX = 64;
function wordsOf(text) {
  const out = new Set();
  const raw = String(text || '').toLowerCase();
  const parts = raw.split(/[^\p{L}\p{N}_'’-]+/u);
  for (const part of parts) {
    const word = part.replace(/^['’-]+|['’-]+$/g, '');
    if (word.length < 2) continue;
    out.add(word.slice(0, WORD_MAX));
  }
  return [...out];
}
module.exports = { wordsOf };
