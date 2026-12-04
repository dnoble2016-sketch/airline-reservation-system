const crypto = require('crypto');
// 8-character booking reference. Letters/digits that are easy to read aloud (no 0/O, 1/I).
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function generateReference() {
  let ref = '';
  for (let i = 0; i < 8; i += 1) ref += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return ref;
}
module.exports = { generateReference };
