/**
 * Select integrations → link credentials → list tools (offline catalog mode)
 *
 *   npx tsx examples/integrations.ts
 */
import { OmniMCP } from "../packages/core/src/index.js";

async function main() {
  const omni = new OmniMCP();

  console.log(
    "Integrations:",
    omni.listIntegrations().map((i) => `${i.id} (${i.category})`),
  );

  for (const id of ["github", "discord", "gmail", "notion", "slack", "google-drive"]) {
    const setup = omni.integrationSetup(id);
    console.log("\n===", id, "===");
    console.log(
      "auth:",
      setup?.requirements.map((r) => `${r.provider}: ${r.envKeys.join(", ")}`),
    );
    console.log(
      "tools:",
      setup?.tools.map((t) => t.name).join(", "),
    );
  }

  omni.linkAccount({
    userId: "demo",
    provider: "github",
    secrets: { GITHUB_PERSONAL_ACCESS_TOKEN: "ghp_demo" },
  });

  const session = await omni.create("demo", {
    apps: ["github", "slack", "notion"],
    connect: false,
  });

  console.log("\nSession apps", session.apps);
  console.log(
    "Catalog tools",
    (await session.tools()).map((t) => `${t.appId}.${t.name}`),
  );

  await session.close();
}

main().catch(console.error);
