"use client";
import { useActionState, useState } from "react";
import { createKey } from "@/app/app/actions";

export function KeyCreator({ workspace, label = "Create API key" }: { workspace: string; label?: string }) {
  const [state, action, pending] = useActionState(createKey, {});
  const [copied, setCopied] = useState(false);
  if (state.key)
    return (
      <div>
        <div className="keybox">
          <code>{state.key}</code>
          <button type="button" className="btn sm" onClick={async () => { await navigator.clipboard.writeText(state.key!); setCopied(true); }}>{copied ? "Copied" : "Copy"}</button>
        </div>
        <p className="note">Shown once. Store it as NUGGET_API_KEY on your server.</p>
      </div>
    );
  return (
    <form action={action} className="keybox">
      <input type="hidden" name="workspace" value={workspace} />
      <input type="hidden" name="name" value="Default" />
      <button className="btn pri sm" disabled={pending}>{pending ? "Creating" : label}</button>
      {state.error && <span className="err">{state.error}</span>}
    </form>
  );
}
