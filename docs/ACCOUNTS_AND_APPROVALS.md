# Accounts & Approvals

## Accounts

Link credentials **once** per user. Secrets never appear in `tools()` or agent messages — only in the env of the MCP subprocess.

```ts
import { OmniMCP } from "@omnimcp/core";

const omni = new OmniMCP();

omni.linkAccount({
  userId: "alice",
  provider: "e2b",
  label: "prod",
  secrets: { E2B_API_KEY: process.env.E2B_API_KEY! },
});

const session = await omni.create("alice", {
  apps: ["e2b-sandbox"],
  // optional: accountIds: { e2b: "acc_..." }
});

session.listAccounts(); // no secret values, only secretKeys names
```

Catalog `accountRequirements` map providers → env keys (see `catalog.ts`).

## Approvals

Policies (Executor-style):

| Policy | Behaviour |
|--------|-----------|
| `never` | Run immediately |
| `always` | Always wait for approve/deny |
| `risky` | Wait only if tool name matches risk heuristic or catalog marks it |

Default flow (`waitForApproval: true`):

```ts
const session = await omni.create("alice", {
  apps: ["termux"],
  waitForApproval: true, // default
});

// In one task:
const pending = session.execute("shell", { command: "ls" });
// Meanwhile in UI / another task:
for (const r of session.pendingApprovals()) {
  session.approve(r.id); // or session.deny(r.id)
}
await pending;
```

Non-blocking:

```ts
const session = await omni.create("alice", {
  apps: ["e2b-sandbox"],
  waitForApproval: false,
});

try {
  await session.execute("run_code", { code: "print(1)" });
} catch (e) {
  if (e instanceof ApprovalRequiredError) {
    console.log("approve me", e.request.id);
    session.approve(e.request.id);
  }
}
```

Session override: `approvalPolicy: "never"` disables gates for that session.
