import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/app/AuthContext";
import { featureFlags } from "@/app/featureFlags";
import { can } from "@/domain/auth";
import { ROLE_LABELS, type UserIdentity, type UserRole } from "@/domain/models";
import { joinUrlForToken, type CompanyRecord } from "@/integrations/identity/directory";
import { useAppServices } from "@/app/services";

export function AdminPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { directory } = useAppServices();
  const users = useQuery({
    queryKey: ["directory-users", user?.userId],
    queryFn: () => directory.listVisibleUsers(user!),
    enabled: Boolean(user),
  });
  const companyQuery = useQuery({
    queryKey: ["companies", user?.userId],
    queryFn: () => directory.listCompanies(),
    enabled: Boolean(user),
  });
  const allCompanies = companyQuery.data ?? [];
  const companies = allCompanies.filter((c) => c.companyId !== "platform");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("company_employee");
  const [companyId, setCompanyId] = useState(user?.companyId === "platform" ? "acme" : (user?.companyId ?? "acme"));
  const [companyName, setCompanyName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [adminInviteUrl, setAdminInviteUrl] = useState<string | null>(null);

  if (!user) return null;
  const actor: UserIdentity = user;

  const allowedRoles: UserRole[] =
    actor.role === "admin" ? ["admin", "company_admin", "company_employee"] : ["company_admin", "company_employee"];

  async function onCreateUser(event: FormEvent) {
    event.preventDefault();
    setMessage(null);
    try {
      await directory.createUser(actor, { email, displayName, password, role, companyId });
      setEmail("");
      setDisplayName("");
      setPassword("");
      setMessage("User created.");
      await queryClient.invalidateQueries({ queryKey: ["directory-users"] });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not create user.");
    }
  }

  async function onCreateCompany(event: FormEvent) {
    event.preventDefault();
    setMessage(null);
    try {
      await directory.createCompany(actor, companyName);
      setCompanyName("");
      setMessage("Company created.");
      await queryClient.invalidateQueries({ queryKey: ["companies"] });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not create company.");
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <h2 className="text-2xl font-semibold">Admin</h2>
      {message ? <p role="status">{message}</p> : null}

      {actor.companyId !== "platform" || actor.role === "admin" ? (
        <ShareLinks
          actor={actor}
          company={allCompanies.find((c) => c.companyId === (actor.role === "admin" ? companyId : actor.companyId))}
          copied={copied}
          adminInviteUrl={adminInviteUrl}
          onCopied={setCopied}
          onAdminInvite={setAdminInviteUrl}
          onMessage={setMessage}
        />
      ) : null}

      <section className="rounded border border-stone-300 bg-white p-4 space-y-3">
        <h3 className="font-semibold">Users</h3>
        <p className="text-sm text-stone-600">
          {actor.role === "admin"
            ? "Platform admins can create users in any company."
            : "Company admins can add company admins and employees in this company only."}
        </p>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => void onCreateUser(e)}>
          <label className="text-sm">
            Name
            <input className="mt-1 w-full rounded border p-2" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
          </label>
          <label className="text-sm">
            Email
            <input className="mt-1 w-full rounded border p-2" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="text-sm">
            Temporary password
            <input className="mt-1 w-full rounded border p-2" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          <label className="text-sm">
            Role
            <select className="mt-1 w-full rounded border p-2" value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
              {allowedRoles.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </label>
          {actor.role === "admin" ? (
            <label className="text-sm">
              Company
              <select className="mt-1 w-full rounded border p-2" value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
                {allCompanies.map((c) => (
                  <option key={c.companyId} value={c.companyId}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <div className="sm:col-span-2">
            <button type="submit" className="rounded bg-teal-800 px-3 py-2 text-sm text-white">
              Add user
            </button>
          </div>
        </form>
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b">
              <th className="py-2">Name</th>
              <th>Email</th>
              <th>Role</th>
              <th>Company</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {(users.data ?? []).map((row) => (
              <tr key={row.userId} className="border-b border-stone-200">
                <td className="py-2">{row.displayName}</td>
                <td>{row.email}</td>
                <td>{ROLE_LABELS[row.role]}</td>
                <td>{allCompanies.find((c) => c.companyId === row.companyId)?.name ?? row.companyId}</td>
                <td>
                  <button
                    type="button"
                    className="underline"
                    onClick={() => {
                      try {
                        void directory.setUserActive(actor, row.userId, !row.active).then(
                          () => queryClient.invalidateQueries({ queryKey: ["directory-users"] }),
                          (e: unknown) => setMessage(e instanceof Error ? e.message : "Could not update user."),
                        );
                      } catch (e) {
                        setMessage(e instanceof Error ? e.message : "Could not update user.");
                      }
                    }}
                  >
                    {row.active ? "Active — disable" : "Disabled — enable"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {can(actor, "manageCompanies") ? (
        <section className="rounded border border-stone-300 bg-white p-4 space-y-3">
          <h3 className="font-semibold">Companies</h3>
          <ul className="text-sm">
            {companies.map((c) => (
              <li key={c.companyId}>
                {c.name} ({c.companyId})
              </li>
            ))}
          </ul>
          <form className="flex gap-2" onSubmit={(e) => void onCreateCompany(e)}>
            <input
              className="flex-1 rounded border p-2"
              placeholder="New company name"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
            />
            <button type="submit" className="rounded bg-teal-800 px-3 py-2 text-sm text-white">
              Add company
            </button>
          </form>
        </section>
      ) : null}

      {can(actor, "managePlatform") ? (
        <section className="rounded border border-stone-300 bg-white p-4 space-y-2 text-sm">
          <h3 className="font-semibold">Platform</h3>
          <ul>
            <li>Phase 2 ticketing: {featureFlags.phase2Ticketing ? "on" : "off (not implemented)"}</li>
            <li>Phase 3 Defender: {featureFlags.phase3Defender ? "on" : "off (not implemented)"}</li>
            <li>Phase 3 Dataverse: {featureFlags.phase3Dataverse ? "on" : "off (not implemented)"}</li>
          </ul>
        </section>
      ) : null}

      {can(actor, "resetCompanyData") ? (
        <button
          type="button"
          className="rounded border border-red-700 px-3 py-1.5 text-sm"
          onClick={() => {
            void directory.resetCompanyData(actor.companyId).then(() => window.location.reload());
          }}
        >
          Reset this company’s tracker data
        </button>
      ) : null}
    </div>
  );
}

function ShareLinks({
  actor,
  company,
  copied,
  adminInviteUrl,
  onCopied,
  onAdminInvite,
  onMessage,
}: {
  actor: UserIdentity;
  company: CompanyRecord | undefined;
  copied: string | null;
  adminInviteUrl: string | null;
  onCopied: (value: string) => void;
  onAdminInvite: (url: string) => void;
  onMessage: (value: string) => void;
}) {
  const { directory } = useAppServices();
  const queryClient = useQueryClient();
  if (!company?.joinToken) return null;
  const employeeUrl = joinUrlForToken(company.joinToken);

  async function copy(label: string, url: string) {
    try {
      await navigator.clipboard.writeText(url);
      onCopied(label);
    } catch {
      onMessage("Copy the link from the text field.");
    }
  }

  return (
    <section className="rounded border border-stone-300 bg-white p-4 space-y-3">
      <h3 className="font-semibold">Share company link</h3>
      <p className="text-sm text-stone-600">
        Send the employee link so people can sign up themselves. You can still add a user below with a specific role
        and temporary password.
      </p>
      <label className="block text-sm">
        Employee join link
        <input className="mt-1 w-full rounded border p-2 font-mono text-xs" readOnly value={employeeUrl} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="rounded bg-teal-800 px-3 py-1.5 text-sm text-white" onClick={() => void copy("employee", employeeUrl)}>
          {copied === "employee" ? "Copied" : "Copy employee link"}
        </button>
        <button
          type="button"
          className="rounded border px-3 py-1.5 text-sm"
          onClick={() => {
            void directory.createInvite(actor, "company_employee", company.companyId).then((invite) => {
              onCopied("");
              onMessage("Employee join link rotated. Old employee links will no longer work.");
              void queryClient.invalidateQueries({ queryKey: ["companies"] });
              void copy("employee", joinUrlForToken(invite.token));
            }, (e: unknown) => onMessage(e instanceof Error ? e.message : "Could not rotate the link."));
          }}
        >
          Rotate employee link
        </button>
        <button
          type="button"
          className="rounded border px-3 py-1.5 text-sm"
          onClick={() => {
            void directory.createInvite(actor, "company_admin", company.companyId).then((invite) => {
              const url = joinUrlForToken(invite.token);
              onAdminInvite(url);
              void copy("admin", url);
            }, (e: unknown) => onMessage(e instanceof Error ? e.message : "Could not create invite."));
          }}
        >
          Create company-admin invite
        </button>
      </div>
      {adminInviteUrl ? (
        <label className="block text-sm">
          Company-admin invite (share once)
          <input className="mt-1 w-full rounded border p-2 font-mono text-xs" readOnly value={adminInviteUrl} />
        </label>
      ) : null}
    </section>
  );
}
