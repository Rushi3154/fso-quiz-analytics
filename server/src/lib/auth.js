const jwt = require('jsonwebtoken');
const prisma = require('./prisma');

const JWT_SECRET =
  process.env.JWT_SECRET || 'local-quiz-analytics-dev-secret-change-in-prod-2026';
const COOKIE_NAME = 'quiz_session';
const REMEMBER_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000; // 1 year
const SESSION_TTL_REMEMBER = '365d';
const SESSION_TTL_SHORT = '1d';

function getAdminConfig() {
  return {
    username: String(process.env.ADMIN_USERNAME || 'admin').trim(),
    passcode: String(process.env.ADMIN_PASSCODE || '999999').trim(),
  };
}

function isAdminUser(user) {
  if (!user || !user.username) return false;
  const { username: adminUsername } = getAdminConfig();
  return user.username.trim().toLowerCase() === adminUsername.toLowerCase();
}

function attachAdminFlag(user) {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    created_at: user.created_at,
    isAdmin: isAdminUser(user),
  };
}

function isSecureRequest(req) {
  if (!req) return process.env.NODE_ENV === 'production' && Boolean(process.env.VERCEL);
  const proto = String(req.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
  return Boolean(req.secure || proto === 'https' || process.env.VERCEL);
}

function extractToken(req) {
  const cookieToken = req.cookies?.[COOKIE_NAME];
  if (cookieToken) return cookieToken;
  const authHeader = String(req.headers?.authorization || '');
  if (authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  return null;
}

function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

function signToken(user, remember = true) {
  return jwt.sign(
    {
      userId: user.id,
      email: user.email,
      username: user.username,
      isAdmin: isAdminUser(user),
    },
    JWT_SECRET,
    { expiresIn: remember ? SESSION_TTL_REMEMBER : SESSION_TTL_SHORT }
  );
}

function setAuthCookie(res, token, req = null, remember = true) {
  const options = {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(req),
    path: '/',
  };
  if (remember) {
    options.maxAge = REMEMBER_MAX_AGE_MS;
  }
  res.cookie(COOKIE_NAME, token, options);
}

function clearAuthCookie(res, req = null) {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(req),
    path: '/',
  });
}

async function requireAuth(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const payload = verifyToken(token);
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, username: true, email: true, created_at: true },
    });

    if (!user) {
      clearAuthCookie(res, req);
      return res.status(401).json({ error: 'Session invalid' });
    }

    req.user = attachAdminFlag(user);
    next();
  } catch {
    clearAuthCookie(res, req);
    return res.status(401).json({ error: 'Invalid or expired session' });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user?.isAdmin) {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
}

module.exports = {
  COOKIE_NAME,
  getAdminConfig,
  isAdminUser,
  attachAdminFlag,
  extractToken,
  verifyToken,
  signToken,
  setAuthCookie,
  clearAuthCookie,
  requireAuth,
  requireAdmin,
};
