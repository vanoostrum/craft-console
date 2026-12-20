// The git repos that the repository tests build in a temporary folder.
import { git } from "../../scripts/metric-report/tool-runs.ts";

// Commit the staged files of the test repo at `dir`, with a fixed identity, so the commit needs
// no git config of the machine.
export const commitTestRepo = (dir: string, message: string) =>
  git(
    dir,
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.com",
    "commit",
    "--quiet",
    "--no-gpg-sign",
    "-m",
    message,
  );
