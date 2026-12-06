const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {spawn, spawnSync} = require('node:child_process');

async function main() {
  const config = JSON.parse(fs.readFileSync('work/launcher-check-path.json', 'utf8').replace(/^\uFEFF/, ''));
  const extracted = path.resolve(config.extractedFolder);
  const launcher = path.join(extracted, 'app', 'Start Library.cmd');
  assert.equal(fs.readFileSync(launcher, 'utf8'), fs.readFileSync('app/Start Library.cmd', 'utf8'));
  for (const file of ['server.cjs', 'store.cjs', 'public/index.html', 'public/client.js', 'public/style.css']) {
    assert.ok(fs.existsSync(path.join(extracted, 'app', file)), `Archive is missing ${file}`);
    assert.deepEqual(fs.readFileSync(path.join(extracted, 'app', file)), fs.readFileSync(path.join('app', file)), `Archive contains an older ${file}`);
  }

  const incomplete = fs.mkdtempSync(path.resolve('work/launcher-incomplete-'));
  const incompleteLauncher = path.join(incomplete, 'Start Library.cmd');
  fs.copyFileSync(launcher, incompleteLauncher);
  const command = file => ['/d', '/s', '/c', `""${file}""`];
  const missing = spawnSync(process.env.ComSpec || 'cmd.exe', command(incompleteLauncher), {
    windowsVerbatimArguments: true, windowsHide: true,
    encoding: 'utf8', input: '\r\n', timeout: 10000,
  });
  assert.ifError(missing.error);
  assert.equal(missing.status, 1);
  assert.match(missing.stdout, /Extract the ENTIRE Library_Project_Submission\.zip/);
  assert.doesNotMatch(missing.stdout + missing.stderr, /MODULE_NOT_FOUND/);

  const port = 3194;
  const child = spawn(process.env.ComSpec || 'cmd.exe', command(launcher), {
    windowsVerbatimArguments: true, windowsHide: true,
    env: {...process.env, PORT: String(port), APP_ORIGIN: `http://localhost:${port}`, APP_SECURE_COOKIES: '0'},
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  child.stdin.end('\r\n');
  let closed = false;
  child.on('close', () => { closed = true; });
  let healthy = false;
  try {
    await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error('Extracted launcher did not start the server within 20 seconds.')), 20000);
      child.stdout.on('data', data => {
        output += data.toString();
        if (output.includes(`Shelf is ready at http://localhost:${port}`)) {
          clearTimeout(timer);
          resolve();
        }
      });
      child.stderr.on('data', () => {});
      child.on('error', error => { clearTimeout(timer); reject(error); });
      child.on('close', code => { clearTimeout(timer); reject(new Error(`Launcher exited before readiness (code ${code}).`)); });
    });
    const response = await fetch(`http://localhost:${port}/`, {signal: AbortSignal.timeout(5000)});
    assert.equal(response.status, 200);
    assert.match(await response.text(), /Shelf/);
    healthy = true;
  } finally {
    if (!closed && child.pid) {
      const stop = spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {windowsHide: true, encoding: 'utf8'});
      assert.ifError(stop.error);
      assert.equal(stop.status, 0, 'Unable to stop the owned launcher verification process tree.');
    }
  }
  const result = {
    passed: healthy,
    checks: ['ZIP contains the current launcher and all required app files', 'Launcher-only ZIP preview shows extraction instructions and exits cleanly', 'Launcher from the fully extracted ZIP starts the server and serves the homepage'],
    isolatedPort: port,
    generatedPasswordsPrintedToToolOutput: false,
    launcherSha256: createHash('sha256').update(fs.readFileSync('app/Start Library.cmd')).digest('hex'),
    serverSha256: createHash('sha256').update(fs.readFileSync('app/server.cjs')).digest('hex'),
  };
  fs.writeFileSync('work/launcher-check-results.json', JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
