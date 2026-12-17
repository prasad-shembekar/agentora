export const catalog = [
  {
    id: "datapilot",
    name: "DataPilot",
    version: "0.1.0",
    category: "Analytics",
    description: "CSV analysis and verified statistics",
    permissions: ["file:read"],
    runtime: "local",
    executable: true,
  },
  {
    id: "codepilot",
    name: "CodePilot",
    version: "0.1.0",
    category: "Engineering",
    description: "Public GitHub pull request review",
    permissions: ["github:read"],
    runtime: "local",
    executable: true,
  },
  {
    id: "researchpilot",
    name: "ResearchPilot",
    version: "0.1.0",
    category: "Research",
    description: "Academic research with citations",
    permissions: ["research:read"],
    runtime: "local",
    executable: true,
  },
] as const;
export function findBuiltin(id: unknown) {
  return catalog.find((agent) => agent.id === id);
}
