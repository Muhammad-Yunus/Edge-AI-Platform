import type { Request, Response, NextFunction } from 'express';
import { verifyUserToken, hashDeviceToken, type UserTokenPayload } from '../lib/crypto.ts';
import { db } from '../db/index.ts';
import { devices, organizationMembers, users } from '../db/schema.ts';
import { and, eq } from 'drizzle-orm';

export interface UserAuthRequest extends Request {
  authUser?: UserTokenPayload & { name: string };
}

export interface DeviceAuthRequest extends Request {
  authDevice?: typeof devices.$inferSelect;
}

/**
 * Strictly authenticates human console operators using HMAC-signed Bearer session tokens.
 * Rejects Device API tokens (edg_dev_*) so device credentials cannot access user/org routes.
 */
export const requireUserAuth = async (
  req: UserAuthRequest,
  res: Response,
  next: NextFunction
) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing user bearer token' });
  }
  const token = header.slice('Bearer '.length).trim();
  if (token.startsWith('edg_dev_')) {
    return res.status(403).json({ error: 'Forbidden: Device tokens cannot access user console endpoints' });
  }
  const payload = verifyUserToken(token);
  if (!payload) {
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired user session' });
  }
  const [userRow] = await db.select().from(users).where(eq(users.id, payload.userId));
  if (!userRow) {
    return res.status(401).json({ error: 'Unauthorized: User account no longer exists' });
  }
  req.authUser = { ...payload, name: userRow.name };
  next();
};

/**
 * Verifies that the authenticated user belongs to the target organization.
 */
export async function verifyOrgMembership(userId: number, orgId: number): Promise<string | null> {
  const [member] = await db
    .select()
    .from(organizationMembers)
    .where(and(eq(organizationMembers.userId, userId), eq(organizationMembers.orgId, orgId)));
  return member ? member.role : null;
}

/**
 * Strictly authenticates edge devices for telemetry, multimedia, logs, and command polling.
 * Uses X-Device-Token or Authorization: Device <token> (separate from user auth!).
 */
export const requireDeviceAuth = async (
  req: DeviceAuthRequest,
  res: Response,
  next: NextFunction
) => {
  let rawToken = req.headers['x-device-token'] as string | undefined;
  const authHeader = req.headers.authorization;
  if (!rawToken && authHeader?.startsWith('Device ')) {
    rawToken = authHeader.slice('Device '.length).trim();
  }
  if (!rawToken || !rawToken.startsWith('edg_dev_')) {
    return res.status(401).json({ error: 'Unauthorized: Valid X-Device-Token required' });
  }

  const tokenHash = hashDeviceToken(rawToken);
  const [device] = await db.select().from(devices).where(eq(devices.apiTokenHash, tokenHash));
  if (!device) {
    return res.status(401).json({ error: 'Unauthorized: Unrecognized device token' });
  }

  req.authDevice = device;
  next();
};
