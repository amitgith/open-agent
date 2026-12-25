import type { Request, RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { userDAO } from '../DAO/user.dao.js';
import { AppError } from '../utils/AppError.js';

const invalidToken = () => new AppError(401, 'INVALID_TOKEN', 'The access token is invalid');

/** Verifies the bearer access token and returns its subject. */
const readUserId = (req: Request, allowExpired = false): string => {
  const match = req.get('authorization')?.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required');
  }

  try {
    const payload = allowExpired
      ? jwt.verify(match[1], config.jwtAccessSecret, { ignoreExpiration: true })
      : jwt.verify(match[1], config.jwtAccessSecret);
    if (typeof payload !== 'object' || typeof payload.sub !== 'string') {
      throw invalidToken();
    }
    return payload.sub;
  } catch {
    throw invalidToken();
  }
};

const createAuthGuard =
  (allowDeleting: boolean): RequestHandler =>
  async (req, res, next) => {
    try {
      const userId = readUserId(req, allowDeleting);
      if (allowDeleting) {
        const user = await userDAO.findAuthState(userId);
        if (!user) throw invalidToken();
        req.userId = userId;
        next();
        return;
      }

      const isWrite = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);

      if (isWrite) {
        const reservationId = await userDAO.beginWrite(userId);
        if (!reservationId) throw invalidToken();

        let released = false;

        const renewTimer = setInterval(() => {
          void userDAO.renewWrite(userId, reservationId).catch((error: unknown) => {
            console.error('Failed to renew authenticated write reservation', error);
          });
        }, 30 * 1000);

        const release = () => {
          if (released) return;
          released = true;
          clearInterval(renewTimer);

          void userDAO.endWrite(userId, reservationId).catch((error: unknown) => {
            console.error('Failed to release authenticated write reservation', error);
          });
        };

        res.once('finish', release);
        res.once('close', release);
      } else {
        const user = await userDAO.findAuthState(userId);
        if (!user || user.deletingAt) throw invalidToken();
      }

      req.userId = userId;
      next();
    } catch (error) {
      next(error); // database errors stay server errors, not 401
    }
  };

export const requireAuth = createAuthGuard(false);

/** Only for DELETE /me, so a partly failed deletion can be retried. */
export const requireAuthForDeletion = createAuthGuard(true);
