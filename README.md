# ShippedIn starter kit

Rules, commands and a tested scanner prototype for building ShippedIn with Claude Code.
Replace this file with the product README before submission.

## Start (Windows PowerShell)

1. Unzip, open PowerShell in the `shippedin` folder, and run:

   ```powershell
   git init
   pip install pytest PySquashfsImage==0.9.0
   python -m pytest reference -q
   aws login
   aws agent-toolkit add-skill --skill-name aws-amplify
   claude
   ```

2. In Claude Code, run `/kickoff`.

You need Node.js 22.12 or later, Python 3, Git, Docker Desktop and the latest AWS CLI v2.

## Commands

| Command | What it does |
|---|---|
| `/kickoff` | Checks your machine, AWS account and Amplify skill. Writes no code |
| `/milestone 1` | Plans and builds one milestone, after you approve the plan |
| `/check` | Runs every test and reports real results |
| `/preview` | Deploys to the preview environment after you approve |
| `/accuracy` | Measures the scanner on images with known contents |
| `/proof signed in and deployed` | Logs evidence that the Amplify skill was used |
| `/submission` | Checks the entry against the hackathon requirements |

## Contents

- `CLAUDE.md` fixed decisions and working rules
- `.claude/rules/` rules for the scanner, database, interface and security
- `.claude/settings.json` what Claude Code may run, must ask about, or may not touch
- `docs/` specification, milestones and proof log
- `reference/` working prototype with 16 passing tests

## Licences

This kit is under the MIT licence. PySquashfsImage is LGPL and Pyodide is MPL 2.0: keep both files unmodified and name them in the product README. The files in `reference/fixtures/` are official CVE records.
