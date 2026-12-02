import type {
  AttemptState,
  DirectorySnapshot,
  DirectoryStore,
  InviteRecord,
  UserRecord,
} from "../src/integrations/identity/directory.ts";
import { pool } from "./db.ts";

export class PostgresDirectoryStore implements DirectoryStore {
  private cache: DirectorySnapshot = { companies: [], users: [], invites: [], attempts: {} };
  private writeChain: Promise<void> = Promise.resolve();

  async hydrate(): Promise<void> {
    const [companies, users, invites, attempts] = await Promise.all([
      pool.query("select * from companies"),
      pool.query("select * from users"),
      pool.query("select * from invites"),
      pool.query("select * from login_attempts"),
    ]);
    this.cache = {
      companies: companies.rows.map((row) => ({
        companyId: row.company_id as string,
        name: row.name as string,
        active: Boolean(row.active),
        joinToken: (row.join_token as string) ?? "",
        employeeSignupEnabled: Boolean(row.employee_signup_enabled),
      })),
      users: users.rows.map((row) => ({
        userId: row.user_id as string,
        email: row.email as string,
        displayName: row.display_name as string,
        jobTitle: row.job_title as string,
        role: row.role as UserRecord["role"],
        companyId: row.company_id as string,
        passwordSalt: row.password_salt as string,
        passwordHash: row.password_hash as string,
        active: Boolean(row.active),
        createdAt: row.created_at as string,
      })),
      invites: invites.rows.map((row) => ({
        token: row.token as string,
        companyId: row.company_id as string,
        role: row.role as InviteRecord["role"],
        createdAt: row.created_at as string,
        revoked: Boolean(row.revoked),
      })),
      attempts: Object.fromEntries(
        attempts.rows.map((row) => [
          row.email as string,
          { count: Number(row.count), lockedUntil: Number(row.locked_until) } satisfies AttemptState,
        ]),
      ),
    };
  }

  load(): DirectorySnapshot {
    return structuredClone(this.cache);
  }

  save(snapshot: DirectorySnapshot): void {
    this.cache = structuredClone(snapshot);
    this.writeChain = this.writeChain.then(() => this.persist(this.cache));
  }

  ready(): Promise<void> {
    return this.writeChain;
  }

  private async persist(snapshot: DirectorySnapshot): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("delete from login_attempts");
      await client.query("delete from invites");
      await client.query("delete from users");
      await client.query("delete from companies");
      for (const company of snapshot.companies) {
        await client.query(
          `insert into companies (company_id, name, active, join_token, employee_signup_enabled)
           values ($1,$2,$3,$4,$5)`,
          [company.companyId, company.name, company.active, company.joinToken, company.employeeSignupEnabled],
        );
      }
      for (const user of snapshot.users) {
        await client.query(
          `insert into users (user_id, email, display_name, job_title, role, company_id, password_salt, password_hash, active, created_at)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [
            user.userId,
            user.email,
            user.displayName,
            user.jobTitle,
            user.role,
            user.companyId,
            user.passwordSalt,
            user.passwordHash,
            user.active,
            user.createdAt,
          ],
        );
      }
      for (const invite of snapshot.invites) {
        await client.query(
          `insert into invites (token, company_id, role, created_at, revoked) values ($1,$2,$3,$4,$5)`,
          [invite.token, invite.companyId, invite.role, invite.createdAt, invite.revoked],
        );
      }
      for (const [email, state] of Object.entries(snapshot.attempts)) {
        await client.query(`insert into login_attempts (email, count, locked_until) values ($1,$2,$3)`, [
          email,
          state.count,
          state.lockedUntil,
        ]);
      }
      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }
}
