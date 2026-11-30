import { signOut } from "@/app/app/actions";

export function Shell({ email, wsName, active, children }: { email: string; wsName: string; active: "jobs" | "setup"; children: React.ReactNode }) {
  return (
    <>
      <header className="top">
        <a className="logo" href="/app"><img className="lm" src="/logo.svg" alt="" />nugget</a>
        <nav>
          <a href="/app" className={active === "jobs" ? "on" : ""}>Jobs</a>
          <a href="/app/setup" className={active === "setup" ? "on" : ""}>Setup</a>
        </nav>
        <div className="r">
          <span>{wsName} · {email}</span>
          <form action={signOut}><button className="btn sm">Sign out</button></form>
        </div>
      </header>
      <main className="page">{children}</main>
    </>
  );
}
