// O front (modo offline) traz uma cópia do engine.js dentro do HTML.
// Este teste garante que as duas não divergem.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const norm = s => s.split('\n').map(l => l.replace(/\s+$/, '')).filter(Boolean);

test('engine embutido no HTML é idêntico ao engine.js', () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/Campeonato_Basquete_Elencos_Atualizados.html'), 'utf8');
  const a = html.indexOf('// Motor do campeonato');
  const b = html.indexOf('return module.exports})();');
  assert.ok(a > 0 && b > a, 'trecho do motor não encontrado no HTML');
  const inline = norm(html.slice(a, b));
  const file = norm(fs.readFileSync(path.join(__dirname, '../engine.js'), 'utf8'));
  assert.deepEqual(inline, file);
});
