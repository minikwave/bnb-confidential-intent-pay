import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const stored = JSON.parse(await readFile(new URL('../evidence/anomapay-transfer.json', import.meta.url)));
const { stdout } = await promisify(execFile)(process.execPath, [
  '--no-deprecation', fileURLToPath(new URL('../scripts/anomapay-transfer.mjs', import.meta.url))
]);
const actual = JSON.parse(stdout);

test('AnomaPay SDK builds two private transfer drafts and directs the change back to the sender', () => {
  assert.equal(actual.exact.persistentOutputs, 1);
  assert.equal(actual.exact.changeAtomic, '0');
  assert.equal(actual.withChange.persistentOutputs, 2);
  assert.equal(actual.withChange.payeeAtomic, '750000000000000000');
  assert.equal(actual.withChange.changeAtomic, '250000000000000000');
  for (const x of [actual.exact, actual.withChange]) {
    assert.equal(x.recipientFieldsMatch, true);
    assert.equal(x.authorizationPresent, true);
    assert.equal(BigInt(x.payeeAtomic) + BigInt(x.changeAtomic), BigInt(x.inputAtomic));
  }
});

test('AnomaPay SDK rejects an overdraw, zero quantity and token mismatch', () => {
  assert.deepEqual(actual.rejected, { overByOneAtomic: true, zeroQuantity: true, wrongToken: true });
});

test('AnomaPay preview reproduces the redacted evidence offline', () => {
  const stable = ({ node, utc, ...fields }) => fields;
  assert.deepEqual(stable(actual), stable(stored));
  assert.equal(actual.blockedFetches, 0);
  assert.equal(actual.submitted || actual.fundsMoved || actual.settlementVerified, false);
  assert.doesNotMatch(stdout, /"(?:nullifierKey|privateKey|seed|randSeed|payAddress|senderAuthorizationSignature|witnessData|resources)"\s*:/i);
});
