const express = require('express');
let bcrypt;
try {
  bcrypt = require('bcrypt');
} catch {
  bcrypt = require('bcryptjs');
}
const prisma = require('../lib/prisma');
const {
  getAdminConfig,
  attachAdminFlag,
  extractToken,
  verifyToken,
  signToken,
  setAuthCookie,
  clearAuthCookie,
  requireAuth,
} = require('../lib/auth');

const router = express.Router();

router.post('/register', async (req, res) => {
  try {
    const username = String(req.body?.username || '').trim();
    const rawEmail = String(req.body?.email || '').trim().toLowerCase();
    const email = rawEmail || null;
    const password = String(req.body?.password || '').trim();
    const remember = req.body?.remember !== false;

    if (!username || username.length < 2) {
      return res.status(400).json({ error: 'Name must be at least 2 characters.' });
    }
    if (!/^\d{6}$/.test(password)) {
      return res.status(400).json({ error: 'Passcode must be exactly 6 digits (0-9).' });
    }

    const adminConfig = getAdminConfig();
    if (username.toLowerCase() === adminConfig.username.toLowerCase()) {
      return res.status(409).json({
        error: 'This Name is reserved for the admin account. Please sign in instead.',
      });
    }

    const existingUser = await prisma.user.findFirst({
      where: email ? { OR: [{ username }, { email }] } : { username },
    });
    if (existingUser) {
      return res.status(409).json({
        error:
          email && existingUser.email === email
            ? 'An account with this email already exists.'
            : 'This Name is already taken. Try signing in instead.',
      });
    }

    const password_hash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: { username, email, password_hash },
      select: { id: true, username: true, email: true, created_at: true },
    });

    const token = signToken(user, remember);
    setAuthCookie(res, token, req, remember);
    res.status(201).json({ user: attachAdminFlag(user), token });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Failed to register user.' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const identifier = String(req.body?.username || req.body?.email || '').trim();
    const password = String(req.body?.password || '').trim();
    const remember = req.body?.remember !== false;

    if (!identifier || !password) {
      return res.status(400).json({ error: 'Name and 6-digit passcode are required.' });
    }

    const adminConfig = getAdminConfig();
    const isAdminLoginAttempt =
      identifier.toLowerCase() === adminConfig.username.toLowerCase();

    let user = await prisma.user.findFirst({
      where: {
        OR: [{ username: identifier }, { email: identifier.toLowerCase() }],
      },
    });

    // Auto-create the admin profile on first login with configured credentials
    if (!user && isAdminLoginAttempt && password === adminConfig.passcode) {
      const password_hash = await bcrypt.hash(adminConfig.passcode, 10);
      user = await prisma.user.create({
        data: {
          username: adminConfig.username,
          email: null,
          password_hash,
        },
      });
    }

    if (!user) {
      return res.status(401).json({ error: 'Invalid name or passcode.' });
    }

    const valid =
      (isAdminLoginAttempt && password === adminConfig.passcode) ||
      (await bcrypt.compare(password, user.password_hash));

    if (!valid) {
      return res.status(401).json({ error: 'Invalid name or passcode.' });
    }

    const token = signToken(user, remember);
    setAuthCookie(res, token, req, remember);

    res.json({
      user: attachAdminFlag(user),
      token,
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Failed to sign in.' });
  }
});

router.post('/logout', (req, res) => {
  clearAuthCookie(res, req);
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

router.get('/session', async (req, res) => {
  try {
    const token = extractToken(req);
    if (!token) return res.json({ user: null });
    const payload = verifyToken(token);
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, username: true, email: true, created_at: true },
    });
    if (!user) {
      clearAuthCookie(res, req);
      return res.json({ user: null });
    }
    res.json({ user: attachAdminFlag(user) });
  } catch {
    clearAuthCookie(res, req);
    res.json({ user: null });
  }
});

module.exports = router;
