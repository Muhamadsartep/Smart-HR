/**
 * Session helper for the integration suites.
 *
 * The API authenticates with an httpOnly cookie and guards every mutation with
 * a double-submit CSRF header, so a bare `request(app)` gets 401 on reads and
 * 403 on writes. A supertest agent keeps the cookie jar across requests; the
 * CSRF value has to be echoed back by hand, which is what `mutate` is for.
 */
import request from 'supertest';
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from '../middleware/csrf.js';
import { FIXTURE_ENV } from './fixtureNames.js';

export interface Session {
  agent: any;
  csrf: string;
  /** Employee row the fixture logs in as; also the one that punches in. */
  employeeId: string;
}

/** Pull a cookie value out of a response's Set-Cookie header. */
function readCookie(res: any, name: string): string {
  const raw: string[] = [].concat(res.headers['set-cookie'] || []);
  for (const line of raw) {
    const [pair] = line.split(';');
    const eq = pair.indexOf('=');
    if (pair.slice(0, eq).trim() === name) return pair.slice(eq + 1);
  }
  return '';
}

/** Log in as the fixture account seeded by globalSetup. */
export async function login(app: any): Promise<Session> {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({
    email:    process.env[FIXTURE_ENV.email],
    password: process.env[FIXTURE_ENV.password],
  });

  if (res.status !== 200) {
    throw new Error(
      `fixture login failed with ${res.status}: ${JSON.stringify(res.body)}`,
    );
  }

  return {
    agent,
    csrf: readCookie(res, CSRF_COOKIE_NAME),
    employeeId: process.env[FIXTURE_ENV.employeeId] || '',
  };
}

/** Start a state-changing request with the CSRF header already attached. */
export function mutate(
  session: Session,
  method: 'post' | 'put' | 'patch' | 'delete',
  url: string,
) {
  return session.agent[method](url).set(CSRF_HEADER_NAME, session.csrf);
}
