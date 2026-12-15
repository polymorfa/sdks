// Writes contracts/doc-examples/php.json. --check fails when the file is stale, and --verify
// also lints, type checks, formats and runs every program against a local recording server.
// Needs PHP 8.3 with Composer, or Docker.
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const mode = process.argv[2] ?? "--write";
if (!["--write", "--check", "--verify"].includes(mode)) {
  console.error(
    "Usage: node scripts/doc-examples/php/generate.mjs [--check | --verify]",
  );
  process.exit(2);
}

const steps = [
  "composer install --no-interaction --no-progress --quiet",
  `php generate.php ${mode}`,
];
if (mode !== "--check") {
  steps.push(
    "php lint.php",
    "php vendor/bin/phpstan analyse -c phpstan.neon --no-progress --memory-limit=1G",
    "php vendor/bin/php-cs-fixer fix --dry-run --diff --show-progress=none",
  );
}
const script = steps.join(" && ");

const succeeds = (command, args) =>
  spawnSync(command, args, { stdio: "ignore" }).status === 0;
const local =
  succeeds("php", [
    "-r",
    "exit(PHP_VERSION_ID >= 80300 && extension_loaded('curl') ? 0 : 1);",
  ]) && succeeds("composer", ["--version"]);
const [command, args] = local
  ? ["sh", ["-c", script]]
  : [
      "docker",
      [
        "run",
        "--rm",
        "-v",
        `${root}:/repo`,
        "-w",
        "/repo/scripts/doc-examples/php",
      ].concat(
        // Keep the files owned by the caller on Linux.
        process.getuid
          ? ["--user", `${process.getuid()}:${process.getgid()}`]
          : [],
        ["-e", "COMPOSER_HOME=/tmp/composer", "composer:2", "sh", "-c", script],
      ),
    ];

const result = spawnSync(command, args, { cwd: here, stdio: "inherit" });
if (result.error) throw result.error;
process.exit(result.status ?? 1);
