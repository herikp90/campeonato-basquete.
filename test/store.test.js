const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createJsonStore } = require('../store');

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bb-')), 'db.json');
const quiet = { error() {} };

test('persiste e recarrega', async () => {
  const file = tmp();
  const s1 = createJsonStore({ file });
  await s1.create({ id: 'a', mode: 'copa' });
  const s2 = createJsonStore({ file });
  assert.equal((await s2.get('a')).mode, 'copa');
  assert.ok((await s2.get('a')).updatedAt);
});

test('arquivo corrompido NÃO é sobrescrito: vira backup', async () => {
  const file = tmp();
  fs.writeFileSync(file, '{"tournaments":[{"id":"abc"');
  const s = createJsonStore({ file, log: quiet });
  assert.deepEqual(await s.list(), []);
  await s.create({ id: 'novo', mode: 'br' });
  const backups = fs.readdirSync(path.dirname(file)).filter(f => f.includes('.corrupt-'));
  assert.equal(backups.length, 1);
  assert.match(fs.readFileSync(path.join(path.dirname(file), backups[0]), 'utf8'), /"abc"/);
});

test('limite de torneios remove os mais antigos', async () => {
  const s = createJsonStore({ file: tmp(), max: 3 });
  for (const id of ['1', '2', '3', '4', '5']) await s.create({ id, mode: 'copa' });
  assert.deepEqual((await s.list()).map(t => t.id), ['5', '4', '3']);
});

test('latest / remove', async () => {
  const s = createJsonStore({ file: tmp() });
  await s.create({ id: 'a', mode: 'copa' }); await s.create({ id: 'b', mode: 'br' }); await s.create({ id: 'c', mode: 'copa' });
  assert.equal((await s.latest('copa')).id, 'c');
  assert.equal(await s.remove('c'), true);
  assert.equal(await s.remove('c'), false);
  assert.equal((await s.latest('copa')).id, 'a');
  assert.equal(await s.latest('x'), null);
});
