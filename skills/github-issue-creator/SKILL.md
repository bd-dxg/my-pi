---
name: github-issue-creator
description: Use this skill when asked to create a GitHub issue. It reads the
  target repository's own issue templates, issue types and labels first, then
  creates the issue with a matching type/label — never assumes a fixed taxonomy.
---

# GitHub Issue Creator

Creates GitHub issues that match **the target repository's own** configuration.
Every repository names its categories differently, and many have no issue types
at all — probe first, never hardcode a type name, a label name, or a template
file name.

## Workflow

### 1. Probe the repository (every time, before drafting)

```bash
OWNER_REPO=$(gh repo view --json nameWithOwner -q .nameWithOwner)  # or explicit owner/repo
gh api "repos/$OWNER_REPO/issue-types" 2>/dev/null                  # types; may be [] or 404
gh label list --repo "$OWNER_REPO"                                  # the real label names
ls .github/ISSUE_TEMPLATE/ 2>/dev/null                              # the real templates
```

- `issue-types` returns `[]` or 404 when issue types are not enabled (older
  repositories, many orgs). That is a **normal** result — skip types entirely
  and fall back to labels or nothing.
- Label names are exact strings and often contain spaces or CJK
  (`已答复 等待回复`). Only use names that came back from `gh label list`; an
  unknown name makes `gh issue create` fail with
  `could not add label: ... not found`.
- Add **no default label of your own**. If the user or the template asks for
  one, use the exact name from step 1.

### 2. Decide the category

Map the request onto what step 1 actually found: an issue type name
(`缺陷` / `功能建议` / …), a label, or nothing. Never invent a category the
repository does not have. Ambiguous → ask the user.

### 3. Read the matching template

`.github/ISSUE_TEMPLATE/*.yml` (or `.md`). Note in particular:

- `type: <name>` — the issue type a YAML form declares. Use it only if that
  name exists in step 1.
- `labels: [...]` — declared labels, but `gh issue create` does **not** apply
  them (they only apply to web submissions), so pass them yourself.
- `body[].id` + `validations.required` — a script-created issue bypasses all
  validation, so fill required fields by hand.

### 4. Draft the body in a temp file

Multi-line Markdown / CJK / special characters: always write to a file and
hand it over with `--body-file` (`gh issue create`) or `-F key=@file`
(`gh api`). Never inline a long body into the command line.

### 5. Create

**Repository has issue types** — `gh issue create` has no `--type` flag, so use
GraphQL:

```bash
REPO_NODE=$(gh api "repos/$OWNER_REPO" --jq .node_id)
TYPE_ID=$(gh api "repos/$OWNER_REPO/issue-types" \
  --jq '[.[] | select(.name == "缺陷")][0].node_id')

gh api graphql -f query='
  mutation($repo:ID!, $title:String!, $body:String!, $type:ID) {
    createIssue(input:{repositoryId:$repo, title:$title, body:$body, issueTypeId:$type}) {
      issue { number url issueType { name } }
    }
  }' \
  -f repo="$REPO_NODE" \
  -f title="Succinct title" \
  -F body=@/tmp/issue-body.md \
  -f type="$TYPE_ID" \
  --jq '.data.createIssue.issue.url'
```

Omit the `$type` variable and the `issueTypeId` field when the repository has
no matching type. `-F key=@path` reads a file; `-f key=value` is a plain
string. Labels can be added afterwards with `gh issue edit <n> --add-label`.

**No issue types** (the common case):

```bash
gh issue create --title "Succinct title" --body-file /tmp/issue-body.md \
  [--label "<exact name from gh label list>"] \
  [--template "<name from ls .github/ISSUE_TEMPLATE>"]
```

`-T/--template` only exists in newer gh releases; check `gh issue create --help`
if unsure.

### 6. Verify what actually landed

```bash
gh issue view <n> --json number,title,labels,url
gh api "repos/$OWNER_REPO/issues/<n>" --jq '.type.name // "no type"'   # not all gh versions expose issueType
```

Report the URL plus the type and labels that were really applied — not what was
requested.

## Principles

- **Probe, don't assume**: type names, label names and template files belong to
  the target repository, not to this skill.
- **Degrade gracefully**: no issue types → labels; no matching label → nothing;
  no template → plain Markdown body. Never fail because a category is missing.
- **Defensive formatting**: temp file + `--body-file` / `-F @file` for anything
  multi-line.
- **Completeness**: fill the template's required fields (version, reproduction
  steps, environment), because no validation will stop you.
