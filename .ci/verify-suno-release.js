'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const expectedSha256 = '7ece1aa5b608999317b1506a4d2356cafa871f995bae4df76ea1907c32b2114f';
const expectedIntegrity = 'sha512-OnP4Wuq3xd0qGymteBdh5+NumSvd0LR4GTzwdWgUQe4EaRMp2bsoYiPf2YX4BPIeMLkDn02o9avZgiW8uIDvkw==';
const expectedHead = '0ca7b77c93d81ef138c1cec1806febde1c43c198';
const metadataUrl = 'https://registry.npmjs.org/@acedatacloud%2fnode-red-suno/1.5.0';
const digest = (algorithm, bytes, encoding) => crypto.createHash(algorithm).update(bytes).digest(encoding);

(async () => {
  let metadata;
  for (let attempt = 0; attempt < 36; attempt++) {
    const response = await fetch(metadataUrl, { signal: AbortSignal.timeout(10000) });
    if (response.ok) { metadata = await response.json(); break; }
    if (response.status !== 404 || attempt === 35) throw new Error(`npm metadata HTTP ${response.status}`);
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
  assert.equal(metadata.name, '@acedatacloud/node-red-suno');
  assert.equal(metadata.version, '1.5.0');
  assert.equal(metadata.gitHead, expectedHead);
  assert.equal(metadata.dist.integrity, expectedIntegrity);
  const response = await fetch(metadata.dist.tarball, { signal: AbortSignal.timeout(15000) });
  assert.ok(response.ok, `npm tarball HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(digest('sha256', bytes, 'hex'), expectedSha256);
  assert.equal('sha512-' + digest('sha512', bytes, 'base64'), expectedIntegrity);
  assert.equal(digest('sha1', bytes, 'hex'), metadata.dist.shasum);
  const indexResponse = await fetch('https://registry.npmjs.org/@acedatacloud%2fnode-red-suno', { signal: AbortSignal.timeout(10000) });
  assert.ok(indexResponse.ok, `npm index HTTP ${indexResponse.status}`);
  const index = await indexResponse.json();
  assert.equal(index['dist-tags'].latest, '1.5.0');
  assert.ok(index.time['1.5.0']);
  const proof = { name: metadata.name, version: metadata.version, gitHead: metadata.gitHead,
    tarball: metadata.dist.tarball, sha256: expectedSha256, integrity: expectedIntegrity,
    shasum: metadata.dist.shasum, latest: index['dist-tags'].latest, published_at: index.time['1.5.0'] };
  fs.writeFileSync(path.join(process.env.RUNNER_TEMP, 'suno-npm-1.5.0.tgz'), bytes);
  fs.writeFileSync(path.join(process.env.RUNNER_TEMP, 'suno-npm-proof.json'), JSON.stringify(proof, null, 2));
  console.log(JSON.stringify(proof));
})().catch(error => { console.error(error); process.exitCode = 1; });
