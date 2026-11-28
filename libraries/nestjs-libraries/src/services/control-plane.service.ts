import { HttpException, Injectable } from '@nestjs/common';
import { AuthService } from '@gitroom/helpers/auth/auth.service';
import { timer } from '@gitroom/helpers/utils/timer';
import { ioRedis } from '@gitroom/nestjs-libraries/redis/redis.service';
import { HttpForbiddenException } from '@gitroom/nestjs-libraries/services/exception.filter';
import { makeSecureId } from '@gitroom/nestjs-libraries/services/make.secure.id';

export type ControlPlaneOperator = {
  id: string;
  email: string;
  // "1" is a platform admin, "2" is a member
  platformRole: '1' | '2';
  passwordChangeRequired: boolean;
};

export type ControlPlaneTokens = {
  access_token: string;
  refresh_token: string;
};

type ControlPlaneSession = ControlPlaneTokens & {
  platformRole: ControlPlaneOperator['platformRole'];
};

// Control Plane expires an operator session seven days after the login
export const CONTROL_PLANE_SESSION_SECONDS = 60 * 60 * 24 * 7;
// how long a verified session is trusted before Control Plane is asked again
const CHECKED_SECONDS = 60;

const sessionKey = (sid: string) => `cp-session:${sid}`;
const checkedKey = (sid: string) => `cp-session-checked:${sid}`;
const lockKey = (sid: string) => `cp-session-lock:${sid}`;

// Operators sign in with their Control Plane account. The Control Plane tokens
// stay on the server (encrypted in Redis), the browser only gets a Postiz token
// that points to them.
@Injectable()
export class ControlPlaneService {
  async login(email: string, password: string, ip: string) {
    const tokens = await this.request<ControlPlaneTokens>('/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // Control Plane rate limits sign-ins per client, see TRUSTED_PROXY_CIDRS
        'X-Forwarded-For': ip,
      },
      body: JSON.stringify({ email, password }),
    });

    const operator = tokens && (await this.getOperator(tokens.access_token));
    if (!operator) {
      throw new Error('Invalid email or password');
    }

    if (operator.passwordChangeRequired) {
      throw new Error(
        'Change your temporary password in the Control Plane console first'
      );
    }

    return { operator, tokens };
  }

  async createSession(
    userId: string,
    tokens: ControlPlaneTokens,
    platformRole: ControlPlaneOperator['platformRole']
  ) {
    const sid = makeSecureId(32);
    await ioRedis.set(
      sessionKey(sid),
      this.encrypt({ ...tokens, platformRole }),
      'EX',
      CONTROL_PLANE_SESSION_SECONDS
    );

    return AuthService.signJWT({ id: userId, sid });
  }

  // throws a 403 when the session is over, and a 503 when Control Plane cannot
  // tell, so an outage doesn't sign everybody out
  async assertSession(auth: string) {
    const sid = this.getSessionId(auth);
    if (!sid) {
      throw new HttpForbiddenException();
    }

    for (let attempt = 0; attempt < 40; attempt++) {
      // a signed out session must not pass on an earlier check
      if (
        (await ioRedis.get(checkedKey(sid))) &&
        (await ioRedis.get(sessionKey(sid)))
      ) {
        return;
      }

      // the refresh token rotates on every use, only one request may use it
      if (await ioRedis.set(lockKey(sid), '1', 'EX', 40, 'NX')) {
        try {
          return await this.verifySession(sid);
        } finally {
          await ioRedis.del(lockKey(sid));
        }
      }

      await timer(250);
    }

    throw new HttpException('Control Plane is unavailable', 503);
  }

  async destroySession(auth: string) {
    const sid = this.getSessionId(auth);
    if (!sid) {
      return;
    }

    const session = await this.getSession(sid);
    await ioRedis.del(sessionKey(sid));
    await ioRedis.del(checkedKey(sid));

    if (!session) {
      return;
    }

    try {
      await this.request('/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
    } catch (err) {
      // the tokens are already gone on our side
    }
  }

  private async verifySession(sid: string) {
    const session = await this.getSession(sid);
    if (!session) {
      throw new HttpForbiddenException();
    }

    let operator = await this.getOperator(session.access_token);
    if (!operator) {
      const tokens = await this.request<ControlPlaneTokens>('/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: session.refresh_token }),
      });

      if (tokens) {
        await ioRedis.set(
          sessionKey(sid),
          this.encrypt({ ...tokens, platformRole: session.platformRole }),
          'KEEPTTL',
          // never bring back a session that was signed out meanwhile
          'XX'
        );
        operator = await this.getOperator(tokens.access_token);
      }
    }

    // a role change signs the operator out, the next login applies the new role
    if (
      !operator ||
      operator.passwordChangeRequired ||
      operator.platformRole !== session.platformRole
    ) {
      await ioRedis.del(sessionKey(sid));
      throw new HttpForbiddenException();
    }

    await ioRedis.set(checkedKey(sid), '1', 'EX', CHECKED_SECONDS);
  }

  private getOperator(accessToken: string) {
    return this.request<ControlPlaneOperator>('/auth/me', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  }

  // null means Control Plane rejected the credentials or the token
  private async request<T>(path: string, init: RequestInit): Promise<T | null> {
    let response: Response;
    try {
      response = await fetch(`${process.env.CONTROL_PLANE_URL}/api/v1${path}`, {
        ...init,
        signal: AbortSignal.timeout(10000),
      });
    } catch (err) {
      throw new HttpException('Control Plane is unavailable', 503);
    }

    if (response.status === 401 || response.status === 403) {
      return null;
    }

    if (!response.ok) {
      throw new HttpException('Control Plane is unavailable', 503);
    }

    return (await response.json()).data;
  }

  private getSessionId(auth: string) {
    try {
      return (AuthService.verifyJWT(auth) as { sid?: string }).sid;
    } catch (err) {
      return undefined;
    }
  }

  private async getSession(sid: string): Promise<ControlPlaneSession | null> {
    const session = await ioRedis.get(sessionKey(sid));
    return session ? JSON.parse(AuthService.fixedDecryption(session)) : null;
  }

  private encrypt(session: ControlPlaneSession) {
    return AuthService.fixedEncryption(JSON.stringify(session));
  }
}
