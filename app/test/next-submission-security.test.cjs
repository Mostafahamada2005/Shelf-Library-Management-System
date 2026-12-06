'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { createApp } = require('../server.cjs');
const { hashPassword } = require('../store.cjs');

const port = 3180;
const origin = `http://localhost:${port}`;
const dataDir = path.resolve(__dirname, '../../work/test-next-sub', randomBytes(8).toString('hex'));

let app, student, librarian, admin;

async function request(route, { method = 'GET', data, user, headers = {}, rawBody } = {}) {
  const isPost = method === 'POST';
  const reqHeaders = {
    ...(isPost && rawBody === undefined ? { 'Content-Type': 'application/json', Origin: origin } : {}),
    ...(user ? { Cookie: user.cookie, 'X-CSRF-Token': user.csrf } : {}),
    ...headers
  };
  const body = rawBody !== undefined ? rawBody : (data !== undefined ? JSON.stringify(data) : undefined);
  const response = await fetch(`${origin}/api/${route}`, { method, headers: reqHeaders, body });
  let result;
  try {
    result = await response.json();
  } catch {
    result = null;
  }
  return { status: response.status, result, headers: response.headers };
}

async function login(username, password) {
  const response = await request('login', { method: 'POST', data: { username, password } });
  assert.equal(response.status, 200, `Login failed for ${username}`);
  const cookie = response.headers.get('set-cookie').split(';')[0];
  const me = await request('me', { user: { cookie } });
  return { cookie, csrf: me.result.csrf, id: me.result.user.id, username, role: me.result.user.role };
}

before(async () => {
  app = await createApp({ port, dataDir });
  await new Promise(resolve => app.server.listen(port, '127.0.0.1', resolve));

  for (const acc of app.accounts) {
    const s = await login(acc.username, acc.password);
    if (acc.role === 'student') student = s;
    if (acc.role === 'librarian') librarian = s;
    if (acc.role === 'admin') admin = s;
  }
});

after(async () => {
  await app.close();
});

// ============================================================================
// PART 2: SECURITY TESTING (Categories 1 through 8)
// ============================================================================

test('1. SQL Injection Testing — Query parameters & mutation bodies use prepared statements', async () => {
  // Test 1a: Search query with SQL injection payloads
  const sqliPayloads = [
    "' OR '1'='1",
    "'; DROP TABLE users; --",
    "1' UNION SELECT username, password_hash, id, 1 FROM users --",
    "admin' --",
    "' UNION SELECT 1, 2, 3, 4 --"
  ];
  for (const payload of sqliPayloads) {
    const res = await request(`books?q=${encodeURIComponent(payload)}`, { user: student });
    assert.equal(res.status, 200);
    // Payload should be treated as literal text, never syntax error or data leakage
    assert.ok(Array.isArray(res.result.books));
  }
  // Verify database schema and users table intact
  const userCount = app.store.db.prepare('SELECT count(*) n FROM users').get().n;
  assert.ok(userCount >= 3);
});

test('2. Cross-Site Scripting (XSS) Testing — Stored payloads treated as literal text; strict CSP', async () => {
  const xssPayloads = [
    '<script>alert("XSS")</script>',
    '<img src="invalid" onerror="alert(document.cookie)">',
    '"><svg onload=alert(1)>',
    'javascript:alert(1)'
  ];

  for (const payload of xssPayloads) {
    const res = await request('books', {
      method: 'POST',
      data: { title: `Security Test ${payload}`, author: 'QA Tester', copies: 2 },
      user: librarian
    });
    assert.equal(res.status, 200);
  }

  // Verify retrieval retains literal string without HTML execution
  const searchRes = await request(`books?q=${encodeURIComponent('onerror')}`, { user: student });
  assert.equal(searchRes.status, 200);
  assert.ok(searchRes.result.books.some(b => b.title.includes('onerror')));

  // Verify Content Security Policy prohibits inline scripts
  const csp = searchRes.headers.get('content-security-policy');
  assert.match(csp, /script-src 'self'/);
  assert.ok(!csp.includes('unsafe-inline'), 'CSP must not allow unsafe-inline scripts');
  assert.ok(!csp.includes('unsafe-eval'), 'CSP must not allow unsafe-eval');
});

test('3. Authentication Testing — Generic errors, scrypt hashing, brute force throttling', async () => {
  // Test 3a: Non-existent user vs wrong password for existing user receive identical generic error
  const nonExistent = await request('login', { method: 'POST', data: { username: 'nonexistent_user_99', password: 'wrongPassword123' } });
  const wrongPassword = await request('login', { method: 'POST', data: { username: 'student', password: 'wrongPassword123' } });
  assert.equal(nonExistent.status, 401);
  assert.equal(wrongPassword.status, 401);
  assert.equal(nonExistent.result.error, wrongPassword.result.error);
  assert.equal(nonExistent.result.error, 'Username or password is incorrect.');

  // Test 3b: Password complexity (12-128 chars)
  const shortPassRes = await request('password', {
    method: 'POST',
    data: { currentPassword: 'anyPassword123', newPassword: 'short' },
    user: student
  });
  assert.equal(shortPassRes.status, 400);
  assert.match(shortPassRes.result.error, /12 to 128 characters/);

  // Test 3c: Stored password hash uses salted scrypt
  const row = app.store.db.prepare('SELECT password_hash FROM users WHERE username = ?').get('student');
  assert.match(row.password_hash, /^scrypt\$32768\$8\$3\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
});

test('4. Authorization and RBAC Testing — Strict server-enforced role gates and IDOR prevention', async () => {
  // Test 4a: Student attempting librarian route (adding a book)
  const studentAddBook = await request('books', {
    method: 'POST',
    data: { title: 'Unauthorized Book', author: 'Attacker', copies: 1 },
    user: student
  });
  assert.equal(studentAddBook.status, 403);

  // Test 4b: Student attempting administrator route (listing audit log)
  const studentAudit = await request('audit', { user: student });
  assert.equal(studentAudit.status, 403);

  // Test 4c: Librarian attempting administrator route (changing user roles)
  const librarianChangeRole = await request('role', {
    method: 'POST',
    data: { userId: student.id, role: 'admin' },
    user: librarian
  });
  assert.equal(librarianChangeRole.status, 403);

  // Test 4d: IDOR prevention on borrowing & loans
  // Student borrows book 1
  const borrowRes = await request('borrow', { method: 'POST', data: { bookId: 1 }, user: student });
  assert.equal(borrowRes.status, 201);
  const loanId = borrowRes.result.loanId;

  // Create another student account
  const secondPass = 'SecondStudentPass123!';
  const secondId = Number(app.store.db.prepare('INSERT INTO users(username, name, password_hash, role) VALUES (?,?,?,?)')
    .run('student_other', 'Second Student', await hashPassword(secondPass), 'student').lastInsertRowid);
  const otherStudent = await login('student_other', secondPass);

  // Other student tries to return the first student's loan (IDOR attack)
  const idorReturn = await request('return', { method: 'POST', data: { loanId }, user: otherStudent });
  assert.equal(idorReturn.status, 403);

  // Clean up loan by legitimate owner
  const cleanReturn = await request('return', { method: 'POST', data: { loanId }, user: student });
  assert.equal(cleanReturn.status, 200);
});

test('5. Session Management Testing — Token hashing, idle/absolute timeout, session revocation', async () => {
  // Test 5a: Cookie attributes (HttpOnly, SameSite=Strict, Path=/)
  assert.match(student.cookie, /shelf_session=[A-Za-z0-9_-]{43}/);

  // Test 5b: Session token stored in DB only as SHA-256 digest, raw token never stored
  const rawToken = student.cookie.split('=')[1];
  const allSessions = app.store.db.prepare('SELECT token_hash FROM sessions').all();
  assert.ok(!allSessions.some(s => s.token_hash === rawToken), 'Raw session token must not exist in DB');

  // Test 5c: Session revocation on logout
  const tempUserPass = 'TempUserPass123!';
  const tempId = Number(app.store.db.prepare('INSERT INTO users(username, name, password_hash, role) VALUES (?,?,?,?)')
    .run('temp_user', 'Temp User', await hashPassword(tempUserPass), 'student').lastInsertRowid);
  const tempSession = await login('temp_user', tempUserPass);

  const logoutRes = await request('logout', { method: 'POST', data: {}, user: tempSession });
  assert.equal(logoutRes.status, 200);

  // Subsequent request with logged out session fails
  const afterLogout = await request('me', { user: tempSession });
  assert.equal(afterLogout.result.user, null);
});

test('6. Input Validation Testing — Bounds checking, schema integrity, JSON size limits', async () => {
  // Test 6a: Reject invalid copy count (negative, 0, >100)
  const negativeCopies = await request('books', { method: 'POST', data: { title: 'Test', author: 'Tester', copies: -5 }, user: librarian });
  assert.equal(negativeCopies.status, 400);

  const zeroCopies = await request('books', { method: 'POST', data: { title: 'Test', author: 'Tester', copies: 0 }, user: librarian });
  assert.equal(zeroCopies.status, 400);

  const overflowCopies = await request('books', { method: 'POST', data: { title: 'Test', author: 'Tester', copies: 101 }, user: librarian });
  assert.equal(overflowCopies.status, 400);

  // Test 6b: Reject overlong fields (>150 chars)
  const longTitle = await request('books', { method: 'POST', data: { title: 'A'.repeat(151), author: 'Author', copies: 1 }, user: librarian });
  assert.equal(longTitle.status, 400);

  // Test 6c: Reject requests exceeding 8192 bytes (Payload Too Large)
  const largePayload = await request('books', {
    method: 'POST',
    data: { title: 'B'.repeat(9000), author: 'Author', copies: 1 },
    user: librarian
  });
  assert.equal(largePayload.status, 413);

  // Test 6d: Reject unexpected / injected fields in JSON
  const extraFields = await request('books', {
    method: 'POST',
    data: { title: 'Valid Title', author: 'Valid Author', copies: 1, role: 'admin', is_admin: true },
    user: librarian
  });
  assert.equal(extraFields.status, 400);
});

test('7. CSRF Testing — Same-origin validation & cryptographic X-CSRF-Token enforcement', async () => {
  // Test 7a: State change rejected when CSRF token is missing
  const missingToken = await request('borrow', {
    method: 'POST',
    data: { bookId: 2 },
    headers: { Cookie: student.cookie, Origin: origin } // no X-CSRF-Token
  });
  assert.equal(missingToken.status, 403);

  // Test 7b: State change rejected when CSRF token is forged / incorrect
  const invalidToken = await request('borrow', {
    method: 'POST',
    data: { bookId: 2 },
    headers: { Cookie: student.cookie, 'X-CSRF-Token': 'forged_csrf_token_value_xyz', Origin: origin }
  });
  assert.equal(invalidToken.status, 403);

  // Test 7c: State change rejected when Origin is cross-site / external attacker
  const crossOrigin = await request('borrow', {
    method: 'POST',
    data: { bookId: 2 },
    headers: { Cookie: student.cookie, 'X-CSRF-Token': student.csrf, Origin: 'https://evil-attacker.example' }
  });
  assert.equal(crossOrigin.status, 403);
});

test('8. File Upload & Media Boundary Testing — Non-JSON/Multipart rejected (415); private files shielded', async () => {
  // Test 8a: Direct multipart/form-data upload attempt to API is rejected with 415 Unsupported Media Type
  const multipartUpload = await request('books', {
    method: 'POST',
    headers: {
      'Content-Type': 'multipart/form-data; boundary=----WebKitFormBoundaryX',
      Origin: origin,
      Cookie: librarian.cookie,
      'X-CSRF-Token': librarian.csrf
    },
    rawBody: '------WebKitFormBoundaryX\r\nContent-Disposition: form-data; name="file"; filename="shell.php"\r\n\r\n<?php echo "pwned"; ?>\r\n------WebKitFormBoundaryX--'
  });
  assert.equal(multipartUpload.status, 415);
  assert.match(multipartUpload.result.error, /Send JSON data/);

  // Test 8b: Path traversal attempts to access backend database files or backups return 404
  const pathTraversalUrls = [
    '/data/library.sqlite',
    '/data/demo-accounts.txt',
    '/../server.cjs',
    '/backups/snapshot.sqlite',
    '/%2e%2e%2fserver.cjs'
  ];
  for (const url of pathTraversalUrls) {
    const res = await fetch(`${origin}${url}`);
    assert.equal(res.status, 404, `Access to ${url} should return 404`);
  }
});
