'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('Suno examples cover every non-config node without starting automatically', () => {
  const root = path.join(__dirname, '..', 'suno');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const examples = fs.readdirSync(path.join(root, 'examples')).filter(name => name.endsWith('.json'));
  const nodes = examples.flatMap(name => JSON.parse(fs.readFileSync(path.join(root, 'examples', name), 'utf8')));
  const types = new Set(nodes.map(node => node.type));
  const missing = Object.keys(pkg['node-red'].nodes).filter(type => type !== 'acedatacloud-suno-account' && !types.has(type));
  assert.deepEqual(missing, []);
  for (const inject of nodes.filter(node => node.type === 'inject')) {
    assert.equal(inject.once, false);
    assert.ok(!inject.repeat && !inject.crontab);
  }
});

test('song example submits once and retains the original task ID', () => {
  const flow = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'suno', 'examples', 'Generate a song.json'), 'utf8'));
  const inject = flow.find(node => node.type === 'inject');
  const generate = flow.find(node => node.type === 'acedatacloud-suno-generate');
  const lookup = flow.find(node => node.type === 'acedatacloud-suno-task');
  const saved = flow.find(node => node.type === 'debug' && node.name === 'Save original task ID');
  assert.equal(inject.once, false);
  assert.deepEqual(inject.wires, [[generate.id]]);
  assert.ok(generate.wires[0].includes(saved.id));
  assert.ok(flow.some(node => node.type === 'delay' && node.wires[0].includes(lookup.id)));
  assert.equal(JSON.parse(inject.payload).action, 'generate');
  assert.ok(!inject.payload.includes('callback_url'));
});
