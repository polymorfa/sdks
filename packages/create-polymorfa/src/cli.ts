#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import spawn from "cross-spawn";
import * as p from "@clack/prompts";
import { native, renderNative, languages } from "./native.js";
import { managers, render, type Project } from "./project.js";
import { checkDirectory, parse, projectName, writeProject } from "./options.js";

const help = `Create a Polymorfa WhatsApp project

  npx create-polymorfa [directory] [options]
  npx create-polymorfa helpdesk --language python --template agent --region eu -y
  npx create-polymorfa support --stack hono --template agent --region br -p pnpm -y

  -l, --language    typescript (default), go, python, php, rust, dotnet
  --stack           TypeScript only: nextjs (default), express, hono
  --template        bot (default), agent
  --region          eu (default), br
  -p, --package-manager  TypeScript only: npm, pnpm, yarn, bun
  -y, --yes         Use defaults for unanswered questions
  --skip-install    Write files without installing packages
  --skip-git        Skip Git initialization
  --dry-run         Preview the project without writing anything
  -h, --help        Show this help
  -v, --version     Show the generator version

Use . for an empty current directory. Unattended runs require --yes.`;

function answer<T>(value: T): Exclude<T, symbol> {
  if (p.isCancel(value)) {
    p.cancel("Cancelled. No files written.");
    process.exit(130);
  }
  return value as Exclude<T, symbol>;
}

async function main() {
  const opts = parse(process.argv.slice(2));
  if (opts.help) return console.log(help);
  if (opts.version)
    return console.log(
      JSON.parse(
        readFileSync(new URL("../package.json", import.meta.url), "utf8"),
      ).version,
    );
  if (!opts.yes && (!process.stdin.isTTY || !process.stdout.isTTY))
    throw new Error(
      "Use --yes for unattended generation. See --help for defaults.",
    );
  const detected =
    managers.find((m) =>
      process.env.npm_config_user_agent?.startsWith(m + "/"),
    ) ?? "npm";
  p.intro("Polymorfa  /  New WhatsApp project");
  const target =
    opts.target ??
    (opts.yes
      ? "my-whatsapp-app"
      : answer(
          await p.text({
            message: "What should we call your project?",
            placeholder: "my-whatsapp-app",
            defaultValue: "my-whatsapp-app",
            validate: (v) => {
              try {
                projectName(v || "my-whatsapp-app");
              } catch (e) {
                return (e as Error).message;
              }
            },
          }),
        ));
  const name = projectName(target);
  const dir = resolve(target);
  checkDirectory(dir);
  const language =
    opts.language ??
    (opts.yes || opts.stack || opts.manager
      ? "typescript"
      : answer(
          await p.select({
            message: "Which SDK should power your project?",
            options: languages.map((value) => ({
              value,
              label:
                value === "typescript" ? "TypeScript" : native[value].label,
              hint:
                value === "typescript"
                  ? "Next.js, Express or Hono"
                  : native[value].stack,
            })),
          }),
        ));
  const selected = language === "typescript" ? undefined : native[language];
  const stack: Project["stack"] =
    opts.stack ??
    (opts.yes || selected
      ? "nextjs"
      : answer(
          await p.select({
            message: "Which TypeScript stack?",
            options: [
              {
                value: "nextjs" as const,
                label: "Next.js",
                hint: "App Router and setup dashboard",
              },
              {
                value: "express" as const,
                label: "Express",
                hint: "Node.js HTTP server",
              },
              {
                value: "hono" as const,
                label: "Hono",
                hint: "Lightweight Node.js server",
              },
            ],
          }),
        ));
  const template: Project["template"] =
    opts.template ??
    (opts.yes
      ? "bot"
      : answer(
          await p.select({
            message: "How should it reply?",
            options: [
              {
                value: "bot" as const,
                label: "Command bot",
                hint: "Editable commands, no model key",
              },
              {
                value: "agent" as const,
                label: "AI agent",
                hint: selected
                  ? "OpenAI and a UTC clock tool"
                  : "Vercel AI SDK, OpenAI and a time tool",
              },
            ],
          }),
        ));
  const region: Project["region"] =
    opts.region ??
    (opts.yes
      ? "eu"
      : answer(
          await p.select({
            message: "Where is your Polymorfa connection hosted?",
            options: [
              { value: "eu" as const, label: "Europe (EU)" },
              { value: "br" as const, label: "Brazil (BR)" },
            ],
          }),
        ));
  const manager =
    opts.manager ??
    (opts.yes || selected
      ? detected
      : answer(
          await p.select({
            message: "Which package manager?",
            initialValue: detected,
            options: managers.map((value) => ({ value, label: value })),
          }),
        ));
  const files =
    language === "typescript"
      ? render({ name, stack, template, region, manager })
      : renderNative(language, { name, template, region });
  const [program, ...args] =
    selected?.install ?? ([manager, "install"] as const);
  const installCommand = [program, ...args].join(" ");
  const command = selected?.command ?? manager + " run";
  p.note(
    [
      name,
      selected?.label ?? "TypeScript",
      selected?.stack ?? stack,
      template,
      region.toUpperCase(),
      program,
    ].join("  /  "),
    "Project",
  );
  if (opts["dry-run"]) {
    console.log(Object.keys(files).sort().join("\n"));
    return p.outro("Preview complete. No files written.");
  }
  if (selected) p.log.info("Requires " + selected.requires + ".");
  const install =
    !opts["skip-install"] &&
    (opts.yes ||
      answer(await p.confirm({ message: "Install dependencies now?" })));
  writeProject(dir, files);
  p.log.success(`Created ${Object.keys(files).length} files in ${target}`);
  if (!opts["skip-git"]) {
    if (
      spawn.sync("git", ["rev-parse", "--git-dir"], {
        cwd: dir,
        stdio: "ignore",
      }).status === 0
    )
      p.log.info("Using existing Git repository.");
    else if (
      spawn.sync("git", ["init", "--quiet"], { cwd: dir, stdio: "ignore" })
        .status !== 0
    )
      p.log.warn("Git initialization skipped. Run git init later.");
  }
  if (install) {
    p.log.step("Installing dependencies with " + program);
    const result = spawn.sync(program, args, {
      cwd: dir,
      stdio: "inherit",
    });
    if (result.status !== 0)
      throw new Error(
        `Files saved in ${dir}. Check that ${program} is available, then run ${installCommand} there.`,
      );
  }
  p.note(
    [
      ...(target === "." ? [] : ["cd " + target]),
      ...(!install ? [installCommand] : []),
      command + " demo",
      command + " doctor",
      command + " dev",
    ].join("\n"),
    "Next steps",
  );
  p.outro("For live messages, edit .env.local and follow README.md.");
}
main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
