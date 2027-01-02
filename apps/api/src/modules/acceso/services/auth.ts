import { createHash, randomBytes } from 'node:crypto';
import type { LoginRequest, SessionResponse } from '@cenit/contracts/auth';
import { ApiError } from '../../../infrastructure/errors.js';
import type { AuthRepository } from '../repositories/auth.js';
import type { AuthAccount } from '../repositories/auth.js';
import type { GoogleIdentity } from './google.js';
import { dummyPasswordHash, verifyPassword } from './password.js';
import { readGoogleEmailPolicy, type GoogleEmailPolicy } from './google-policy.js';

export const SESSION_SECONDS = 2 * 60 * 60;
export function sessionHash(token: string | undefined): string | null {
  return token && /^[0-9a-f]{64}$/.test(token) ? createHash('sha256').update(token).digest('hex') : null;
}
export class AuthService {
  constructor(private readonly repository: AuthRepository, private readonly clock: () => Date = () => new Date(), readonly googleEmailAllowed: GoogleEmailPolicy = readGoogleEmailPolicy()) {}
  async login(input: LoginRequest, previousToken?: string): Promise<{ token: string; response: SessionResponse }> {
    const account = await this.repository.account(input.email.trim().toLowerCase());
    const valid = await verifyPassword(input.password, account?.passwordHash ?? dummyPasswordHash);
    if (!account?.active || !valid) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Correo o contraseña incorrectos.');
    return this.establish(account, previousToken);
  }
  async loginGoogle(identity: GoogleIdentity, previousToken?: string): Promise<{ token: string; response: SessionResponse }> {
    if (!await this.googleEmailAllowed(identity.email)) throw new ApiError(403, 'GOOGLE_NOT_AUTHORIZED', 'Esta identidad Google no tiene acceso autorizado a Cenit.');
    const now = this.clock(), expiresAt = new Date(now.getTime() + SESSION_SECONDS * 1000), token = randomBytes(32).toString('hex');
    const { id, email, name, role } = await this.repository.loginGoogle(identity, sessionHash(token)!, sessionHash(previousToken), now, expiresAt);
    return { token, response: { data: { account: { id, email, name, role }, expiresAt: expiresAt.toISOString() } } };
  }
  private async establish(account: AuthAccount, previousToken?: string): Promise<{ token: string; response: SessionResponse }> {
    const now = this.clock(), expiresAt = new Date(now.getTime() + SESSION_SECONDS * 1000), token = randomBytes(32).toString('hex');
    if (!await this.repository.createSession(account.id, sessionHash(token)!, sessionHash(previousToken), now, expiresAt)) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Correo o contraseña incorrectos.');
    }
    const { id, email, name, role } = account;
    return { token, response: { data: { account: { id, email, name, role }, expiresAt: expiresAt.toISOString() } } };
  }
  async localSession(token?: string): Promise<SessionResponse | null> {
    const hash = sessionHash(token);
    if (!hash || !await this.repository.isLocalSession(hash, this.clock())) return null;
    return this.session(token);
  }
  async session(token?: string): Promise<SessionResponse | null> {
    const hash = sessionHash(token);
    if (!hash) return null;
    const result = await this.repository.session(hash, this.clock());
    if (result?.authenticationMethod === 'google' && (!result.googleEmail || !await this.googleEmailAllowed(result.googleEmail))) return null;
    return result ? { data: { account: result.account, expiresAt: result.expiresAt.toISOString() } } : null;
  }
  async logout(token?: string): Promise<void> {
    const hash = sessionHash(token); if (hash) await this.repository.revoke(hash, this.clock());
  }
}
