import { describe, expect, it } from "vitest"
// @ts-expect-error plain JS build script
import { assertAllRulesUsed, checkSkill, rewrite, translateAgent, translateCommand, translateSkill } from "../scripts/translate.mjs"

describe("translateAgent", () => {
  it("maps Claude agent frontmatter to an opencode subagent", () => {
    const hits = new Set<string>()
    const [name, agent] = translateAgent(
      "bundle-dev.md",
      "---\nname: bundle-dev\ndescription: >-\n  Builds bundles.\nwhenToUse: |\n  examples\nskills:\n  - massdriver\n---\n\nRun `openssl` (Bash). Exit Claude Code to re-point.\n",
      hits,
    )
    expect(name).toBe("massdriver-bundle-dev")
    expect(agent).toEqual({
      description: "Builds bundles.",
      mode: "subagent",
      prompt:
        "Before anything else, load the `massdriver` skill with the skill tool.\n\nRun `openssl` (bash). Exit opencode to re-point.\n",
    })
  })
})

describe("translateCommand", () => {
  it("namespaces the command and passes arguments through", () => {
    const [name, command] = translateCommand(
      "develop.md",
      "---\nname: develop\ndescription: Develop a bundle\nallowed-tools:\n  - Task\n---\n\nUse the Task tool to spawn the `bundle-dev` agent.\n",
      new Set(),
    )
    expect(name).toBe("massdriver:develop")
    expect(command).toEqual({
      description: "Develop a bundle",
      template: "Use the task tool to start the `massdriver-bundle-dev` agent.\n\nARGUMENTS: $ARGUMENTS\n",
    })
  })
})

describe("rewrite", () => {
  it("maps Claude-only tool names", () => {
    const out = rewrite("Use `AskUserQuestion`. Fetch with WebFetch. See .claude/massdriver.local.md.", new Set())
    expect(out).toBe("Use the `question` tool. Fetch with the webfetch tool. See .opencode/massdriver.local.md.")
  })

  it("fails the build when a rule stops matching upstream", () => {
    expect(() => assertAllRulesUsed(new Set(["Bash tool"]))).toThrow(/matched nothing/)
  })
})

describe("checkSkill", () => {
  const skill = (name: string, description = "Does a thing.") =>
    `---\nname: ${name}\ndescription: ${description}\n---\n\n# Body\n`

  it("accepts a skill opencode can load", () => {
    expect(() => checkSkill("topology", skill("topology"))).not.toThrow()
  })

  it("fails the build when the name does not match the directory", () => {
    expect(() => checkSkill("topology", skill("topologies"))).toThrow(/must match its directory/)
  })

  it("fails the build on a name opencode rejects", () => {
    expect(() => checkSkill("Topology", skill("Topology"))).toThrow(/lowercase/)
  })

  it("fails the build on a description opencode rejects", () => {
    expect(() => checkSkill("topology", skill("topology", '""'))).toThrow(/description/)
    expect(() => checkSkill("topology", skill("topology", "x".repeat(1025)))).toThrow(/description/)
  })
})

describe("translateSkill", () => {
  const skill = (name: string) => `---\nname: ${name}\ndescription: Does a thing.\n---\n\n# Body\nname: stays\n`

  it("adds the massdriver- prefix to the name", () => {
    expect(translateSkill("topology", skill("topology"))).toEqual([
      "massdriver-topology",
      "---\nname: massdriver-topology\ndescription: Does a thing.\n---\n\n# Body\nname: stays\n",
    ])
  })

  it("keeps the massdriver skill name", () => {
    expect(translateSkill("massdriver", skill("massdriver"))[0]).toBe("massdriver")
  })

  it("uses the prefixed name in an agent's skill preamble", () => {
    const [, agent] = translateAgent(
      "x.md",
      "---\nname: x\ndescription: X.\nskills:\n  - massdriver\n  - topology\n---\n\nBody\n",
      new Set(),
    )
    expect(agent.prompt).toMatch(/^Before anything else, load the `massdriver`, `massdriver-topology` skills/)
  })
})
