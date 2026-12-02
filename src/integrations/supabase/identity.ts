import { AuthError, ROLE_LABELS, type UserIdentity } from "@/domain/models";
import { identityFromRecord } from "@/domain/auth";
import type { IdentityService } from "@/integrations/identity/types";
import type { CompanyRecord } from "@/integrations/identity/directory";
import { getSupabase, rpcMessage } from "./client";

interface ProfileRow {
  user_id: string;
  email: string;
  display_name: string;
  job_title: string;
  role: UserIdentity["role"];
  company_id: string;
  active_company_id: string;
  active: boolean;
}

async function identityFromProfile(profile: ProfileRow): Promise<UserIdentity> {
  const supabase = getSupabase();
  const viewingId = profile.role === "admin" ? profile.active_company_id : profile.company_id;
  const { data: company } = await supabase.from("companies").select("name").eq("company_id", viewingId).maybeSingle();
  return identityFromRecord({
    userId: profile.user_id,
    displayName: profile.display_name,
    email: profile.email,
    jobTitle: profile.job_title || ROLE_LABELS[profile.role],
    role: profile.role,
    companyId: viewingId,
    companyName: (company?.name as string | undefined) ?? viewingId,
    source: "local",
  });
}

async function loadProfile(userId: string): Promise<ProfileRow> {
  const { data, error } = await getSupabase().from("profiles").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw new AuthError(error.message);
  if (!data) throw new AuthError("This account has no CyberGuard profile yet.");
  const profile = data as ProfileRow;
  if (!profile.active) throw new AuthError("This account is disabled. Ask an admin to restore access.");
  return profile;
}

export class SupabaseIdentityService implements IdentityService {
  async getCurrentUser(): Promise<UserIdentity | null> {
    const { data } = await getSupabase().auth.getSession();
    if (!data.session) return null;
    try {
      return await identityFromProfile(await loadProfile(data.session.user.id));
    } catch {
      return null;
    }
  }

  async login(email: string, password: string, remember = false): Promise<UserIdentity> {
    void remember;
    const { data, error } = await getSupabase().auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error || !data.user) throw new AuthError(error?.message ?? "Email or password is incorrect.");
    return identityFromProfile(await loadProfile(data.user.id));
  }

  async logout(): Promise<void> {
    await getSupabase().auth.signOut();
  }

  async switchCompany(companyId: string): Promise<UserIdentity> {
    const { error } = await getSupabase().rpc("switch_company", { p_company_id: companyId });
    if (error) throw new AuthError(rpcMessage(error, "Could not switch company."));
    const user = await this.getCurrentUser();
    if (!user) throw new AuthError("Sign in required.");
    return user;
  }
}

export async function fetchCompanies(): Promise<CompanyRecord[]> {
  const { data, error } = await getSupabase().from("companies").select("*").order("name");
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    companyId: row.company_id as string,
    name: row.name as string,
    active: Boolean(row.active),
    joinToken: (row.join_token as string) ?? "",
    employeeSignupEnabled: Boolean(row.employee_signup_enabled),
  }));
}
