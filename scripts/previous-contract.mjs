// Two prompts in the 4 December 2026 status gauge acquired an explicitly new product meaning.
// Keep every status, storage, freshness and browser assertion, and pin the exact historical test blobs.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { dirname, join, resolve } from 'node:path';

const [base, logicalPath, archivePath] = process.argv.slice(2);
const migrations = {
  'src/theta0/conversation.test.ts': ['cc9edfa86ba8e4a6565d18880e39c4f5b63a9db1', "'What’s the site status?', 'tell me more'", "'What’s the site status?', 'what is the API health?'"],
  'checks/browser.test.mjs': ['4523a03abd9942ba31187c7cdce01738822c228d', "await askTheta('Tell me more');", "await askTheta('What is the site status?');"],
};
const row = migrations[logicalPath];
if (row && execFileSync('git', ['rev-parse', base + ':' + logicalPath], { encoding: 'utf8' }).trim() === row[0]) {
  const source = readFileSync(archivePath, 'utf8');
  assert.equal(source.split(row[1]).length, 2, 'Expected exactly one versioned status prompt');
  writeFileSync(archivePath, source.replace(row[1], row[2]));
  console.log('Previous status contract: replaying the unchanged assertions with an explicit site-status request (' + row[0] + ').');
}

// This revision's six-post assertions describe the edition that was published at that revision.
// Mount its exact Markdown files while its archived browser suite exercises the candidate server.
if (logicalPath === 'checks/browser.test.mjs' &&
    execFileSync('git', ['rev-parse', base + ':' + logicalPath], {encoding:'utf8'}).trim() === 'ea3e47abb4c8e6a2c1c56e10f7dedd6bad598802') {
  const directory = resolve(dirname(archivePath), 'historical-edition');
  mkdirSync(directory, {recursive:true});
  const names = execFileSync('git', ['ls-tree', '--name-only', base + ':editions'], {encoding:'utf8'}).trim().split('\n');
  for (const name of names) writeFileSync(join(directory,name),execFileSync('git',['show',base + ':editions/' + name]));
  const original = readFileSync(archivePath,'utf8');
  const mount = "args.push('--dispatch-edition', 'editions');";
  assert.equal(original.split(mount).length,2);
  writeFileSync(archivePath,original.replace(mount,"args.push('--dispatch-edition', " + JSON.stringify(directory) + ");"));
}
