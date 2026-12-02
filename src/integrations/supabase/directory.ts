import { AuthError, type UserIdentity, type UserRole } from "@/domain/models";
import type { CompanyRecord, InviteRecord, PublicUser } from "@/integrations/identity/directory";
import type { DirectoryService, InviteLookup } from "@/integrations/identity/directoryService";
import { createEphemeralSupabase, getSupabase, rpcMessage } from "./client";
import { fetchCompanies } from "./identity";

function asCompany(row: Record<string, unknown>): CompanyRecord {
  return {
    companyId: String(row.companyId ?? row.company_id),
    name: String(row.name),
    active: Boolean(row.active),
    joinToken: String(row.joinToken ?? row.join_token ?? ""),
    employeeSignupEnabled: Boolean(row.employeeSignupEnabled ?? row.employee_signup_enabled),
  };
}

function asInvite(row: Record<string, unknown>): InviteRecord {
  return {
    token: String(row.token),
    companyId: String(row.companyId ?? row.company_id),
    role: row.role as InviteRecord["role"],
    createdAt: String(row.createdAt ?? row.created_at),
    revoked: Boolean(row.revoked),
  };
}

export class SupabaseDirectoryService implements DirectoryService {
  async listCompanies(): Promise<CompanyRecord[]> {
    return fetchCompanies();
  }

  async listVisibleUsers(actor: UserIdentity): Promise<PublicUser[]> {
    void actor;
    const { data, error } = await getSupabase()
      .from("profiles")
      .select("user_id, email, display_name, job_title, role, company_id, active, created_at")
      .order("email");
    if (error) throw new AuthError(error.message);
    return (data ?? []).map((row) => ({
      userId: row.user_id as string,
      email: row.email as string,
      displayName: row.display_name as string,
      jobTitle: row.job_title as string,
      role: row.role as UserRole,
      companyId: row.company_id as string,
      active: Boolean(row.active),
      createdAt: String(row.created_at),
    }));
  }

  async createUser(
    actor: UserIdentity,
    input: { email: string; displayName: string; password: string; role: UserRole; companyId: string },
  ): Promise<UserIdentity> {
    void actor;
    const { validatePassword } = await import("@/integrations/identity/password");
    const passwordError = validatePassword(input.password);
    if (passwordError) throw new AuthError(passwordError);
    const ephemeral = createEphemeralSupabase();
    const { data, error } = await ephemeral.auth.signUp({
      email: input.email.trim().toLowerCase(),
      password: input.password,
    });
    if (error || !data.user) throw new AuthError(error?.message ?? "Could not create user.");
    const { error: provisionError } = await getSupabase().rpc("provision_user", {
      p_user_id: data.user.id,
      p_email: input.email.trim().toLowerCase(),
      p_display_name: input.displayName.trim(),
      p_role: input.role,
      p_company_id: input.companyId,
    });
    if (provisionError) throw new AuthError(rpcMessage(provisionError, "Could not create user."));
    return {
      userId: data.user.id,
      email: input.email.trim().toLowerCase(),
      displayName: input.displayName.trim(),
      jobTitle: input.role === "admin" ? "Admin" : input.role === "company_admin" ? "Company admin" : "Company employee",
      source: "local",
      role: input.role,
      companyId: input.companyId,
      companyName: input.companyId,
    };
  }

  async setUserActive(_actor: UserIdentity, userId: string, active: boolean): Promise<void> {
    const { error } = await getSupabase().rpc("set_user_active", { p_user_id: userId, p_active: active });
    if (error) throw new AuthError(rpcMessage(error, "Could not update user."));
  }

  async createCompany(_actor: UserIdentity, name: string): Promise<CompanyRecord> {
    const { data, error } = await getSupabase().rpc("create_company", { p_name: name });
    if (error) throw new AuthError(rpcMessage(error, "Could not create company."));
    const row = data as Record<string, unknown>;
    return {
      companyId: String(row.companyId),
      name: String(row.name),
      active: true,
      joinToken: String(row.joinToken ?? ""),
      employeeSignupEnabled: true,
    };
  }

  async createInvite(_actor: UserIdentity, role: InviteRecord["role"], companyId?: string): Promise<InviteRecord> {
    const { data, error } = await getSupabase().rpc("create_invite", {
      p_role: role,
      p_company_id: companyId ?? "",
    });
    if (error) throw new AuthError(rpcMessage(error, "Could not create invite."));
    return asInvite(data as Record<string, unknown>);
  }

  async lookupInvite(token: string): Promise<InviteLookup | null> {
    const { data, error } = await getSupabase().rpc("lookup_invite", { p_token: token });
    if (error) throw new AuthError(rpcMessage(error, "Could not read invite."));
    if (!data) return null;
    const payload = data as { invite: Record<string, unknown>; company: Record<string, unknown> };
    return { invite: asInvite(payload.invite), company: asCompany(payload.company) };
  }

  async registerCompany(input: {
    companyName: string;
    displayName: string;
    email: string;
    password: string;
  }): Promise<{ user: UserIdentity; company: CompanyRecord }> {
    const { validatePassword } = await import("@/integrations/identity/password");
    const passwordError = validatePassword(input.password);
    if (passwordError) throw new AuthError(passwordError);
    const supabase = getSupabase();
    const { data, error } = await supabase.auth.signUp({
      email: input.email.trim().toLowerCase(),
      password: input.password,
    });
    if (error || !data.user) throw new AuthError(error?.message ?? "Could not create the company.");
    if (!data.session) {
      throw new AuthError("Account created. Turn off Confirm email in Supabase Auth, then sign in.");
    }
    const { data: company, error: rpcError } = await supabase.rpc("register_company", {
      p_company_name: input.companyName,
      p_display_name: input.displayName,
    });
    if (rpcError) throw new AuthError(rpcMessage(rpcError, "Could not create the company."));
    const row = company as Record<string, unknown>;
    const record = asCompany({ ...row, employeeSignupEnabled: true, active: true });
    return {
      company: record,
      user: {
        userId: data.user.id,
        email: input.email.trim().toLowerCase(),
        displayName: input.displayName.trim(),
        jobTitle: "Company admin",
        source: "local",
        role: "company_admin",
        companyId: record.companyId,
        companyName: record.name,
      },
    };
  }

  async registerWithInvite(input: {
    token: string;
    displayName: string;
    email: string;
    password: string;
  }): Promise<UserIdentity> {
    const { validatePassword } = await import("@/integrations/identity/password");
    const passwordError = validatePassword(input.password);
    if (passwordError) throw new AuthError(passwordError);
    const found = await this.lookupInvite(input.token);
    if (!found) throw new AuthError("This company link is invalid or has been revoked.");
    const supabase = getSupabase();
    const { data, error } = await supabase.auth.signUp({
      email: input.email.trim().toLowerCase(),
      password: input.password,
    });
    if (error || !data.user) throw new AuthError(error?.message ?? "Could not join this company.");
    if (!data.session) {
      throw new AuthError("Account created. Turn off Confirm email in Supabase Auth, then sign in.");
    }
    const { error: joinError } = await supabase.rpc("join_invite", {
      p_token: input.token,
      p_display_name: input.displayName,
    });
    if (joinError) throw new AuthError(rpcMessage(joinError, "Could not join this company."));
    return {
      userId: data.user.id,
      email: input.email.trim().toLowerCase(),
      displayName: input.displayName.trim(),
      jobTitle: found.invite.role === "company_admin" ? "Company admin" : "Company employee",
      source: "local",
      role: found.invite.role,
      companyId: found.company.companyId,
      companyName: found.company.name,
    };
  }

  async resetCompanyData(companyId: string): Promise<void> {
    void companyId;
    const { error } = await getSupabase().rpc("reset_company_workbook");
    if (error) throw new AuthError(rpcMessage(error, "Could not reset company data."));
  }
}
