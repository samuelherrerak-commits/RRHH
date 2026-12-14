const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { construir } = require('../scripts/build-costo.js');

test('costo/costo-laboral.html está al día (npm run build:costo)', () => {
  const actual = fs.readFileSync(path.join(__dirname, '../costo/costo-laboral.html'), 'utf8');
  assert.equal(actual, construir());
});
