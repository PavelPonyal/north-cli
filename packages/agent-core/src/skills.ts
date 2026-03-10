import type { SkillDefinition } from "./types.js";

const BUILTIN_SKILLS: SkillDefinition[] = [
  {
    id: "patchsmith",
    label: "Patchsmith",
    description: "Prefer minimal diffs, clean edits, and reversible changes.",
    promptAddition:
      "Apply small, reviewable diffs. Favor surgical edits, stable interfaces, and easy rollback paths.",
  },
  {
    id: "reviewer",
    label: "Reviewer",
    description: "Actively look for regressions, broken assumptions, and missing verification.",
    promptAddition:
      "Before finishing, challenge the result for regressions, missing tests, and subtle behavior changes.",
  },
  {
    id: "researcher",
    label: "Researcher",
    description: "Front-load context gathering and compare multiple implementation options.",
    promptAddition:
      "Spend effort gathering local context first, then choose the approach with the strongest implementation footing.",
  },
  {
    id: "shipper",
    label: "Shipper",
    description: "Bias toward end-to-end completion, not partial analysis.",
    promptAddition:
      "Carry changes through implementation and practical verification rather than stopping at design or exploration.",
  },
];

export function listBuiltinSkills(): SkillDefinition[] {
  return BUILTIN_SKILLS;
}

export function resolveEnabledSkills(enabled: string[]): SkillDefinition[] {
  const known = new Map(BUILTIN_SKILLS.map((skill) => [skill.id, skill]));
  return enabled.flatMap((id) => {
    const skill = known.get(id);
    return skill ? [skill] : [];
  });
}

