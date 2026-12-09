const jwt = require('jsonwebtoken');
const express = require('express');
let bcrypt;
try {
  bcrypt = require('bcrypt');
} catch {
  bcrypt = require('bcryptjs');
}
const prisma = require('../lib/prisma');
const {
  COOKIE_NAME,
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

    if (!username || username.length < 2) {
      return res.status(400).json({ error: 'Name must be at least 2 characters.' });
    }
    if (!/^\d{6}$/.test(password)) {
      return res.status(400).json({ error: 'Passcode must be exactly 6 digits (0-9).' });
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

    const token = signToken(user);
    setAuthCookie(res, token);
    res.status(201).json({ user });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Failed to register user.' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const identifier = String(req.body?.username || req.body?.email || '').trim();
    const password = String(req.body?.password || '').trim();

    if (!identifier || !password) {
      return res.status(400).json({ error: 'Name and 6-digit passcode are required.' });
    }

    const user = await prisma.user.findFirst({
      where: {
        OR: [{ username: identifier }, { email: identifier.toLowerCase() }],
      },
    });

    if (!user) {
      return res.status(401).json({ error: 'Invalid name or passcode.' });
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid name or passcode.' });
    }

    const token = signToken(user);
    setAuthCookie(res, token);

    res.json({
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        created_at: user.created_at,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Failed to sign in.' });
  }
});

router.post('/logout', (req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

router.get('/session', async (req, res) => {
  try {
    const token = req.cookies?.[COOKIE_NAME];
    if (!token) return res.json({ user: null });
    const secret =
      process.env.JWT_SECRET || 'local-quiz-analytics-dev-secret-change-in-prod-2026';
    const payload = jwt.verify(token, secret);
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, username: true, email: true, created_at: true },
    });
    res.json({ user: user || null });
  } catch {
    res.json({ user: null });
  }
});

module.exports = router;
