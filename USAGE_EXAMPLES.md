# Usage Examples

This document provides practical examples of how to use the PR Cypress Diff tool.

## Example 1: Compare PRs in Current Repository

If you're working in a git repository with GitHub as the remote:

```bash
# Navigate to your project directory
cd /path/to/your/project

# Compare PR #123 with PR #456
node index.js 123 456
```

## Example 2: Compare PRs in a Different Repository

To compare PRs from a repository you're not currently in:

```bash
node index.js 123 456 --repo owner/repository-name
```

Real example:
```bash
node index.js 100 105 --repo facebook/react
```

## Example 3: Using npm Script

```bash
npm start 123 456
```

Or with a specific repository:
```bash
npm start 123 456 -- --repo owner/repo
```

## Example 4: Making the Script Executable (Optional)

You can make the script directly executable:

```bash
# Make it executable
chmod +x index.js

# Run it directly
./index.js 123 456
```

## Understanding the Output

### Scenario 1: No Differences
If both PRs have identical Cypress test results:

```
Jobs with Same Results:
  ✓ Cypress tests
    Status: success
    Passed: 50, Failed: 0

Summary:
  Jobs with differences: 0
  Jobs with same results: 1
```

### Scenario 2: New Test Failures
If PR #456 has tests that failed but were passing in PR #123:

```
Jobs with Different Results:

  Job: Cypress tests
    Status Changed: success → failure
    PR #123: 50 passed, 0 failed
    PR #456: 48 passed, 2 failed

    ❌ New Failures (2):
       - should validate email format
       - should prevent duplicate submissions
```

This indicates that changes in PR #456 broke these two tests.

### Scenario 3: Fixed Tests
If PR #456 fixed tests that were failing in PR #123:

```
Jobs with Different Results:

  Job: Cypress tests
    PR #123: 48 passed, 2 failed
    PR #456: 50 passed, 0 failed

    ✅ Fixed Failures (2):
       - should validate email format
       - should prevent duplicate submissions
```

This shows that PR #456 successfully fixed two failing tests.

### Scenario 4: New Tests Added
If PR #456 added new tests:

```
Jobs with Different Results:

  Job: Cypress tests
    PR #123: 50 passed, 0 failed
    PR #456: 53 passed, 0 failed

    ➕ New Passing Tests (3):
       - should handle timeout gracefully
       - should retry failed requests
       - should show loading spinner
```

### Scenario 5: Tests Removed
If tests were removed in PR #456:

```
Jobs with Different Results:

  Job: Cypress tests
    PR #123: 50 passed, 0 failed
    PR #456: 47 passed, 0 failed

    ➖ Removed Tests (3):
       - old deprecated test 1
       - old deprecated test 2
       - old deprecated test 3
```

## Common Use Cases

### Use Case 1: Debugging Test Failures
When a PR fails CI, compare it with a passing PR to see which tests broke:

```bash
node index.js 100 101 --repo myorg/myrepo
# Where PR 100 = passing, PR 101 = failing
```

### Use Case 2: Verifying Bug Fixes
Compare the PR with the bug fix against the main branch:

```bash
node index.js 95 96 --repo myorg/myrepo
# Where PR 95 = bug present, PR 96 = bug fix attempt
```

### Use Case 3: Code Review
Before approving a PR, compare it with a known-good baseline:

```bash
node index.js 90 92 --repo myorg/myrepo
# Where PR 90 = baseline, PR 92 = new changes
```

### Use Case 4: Regression Testing
After merging changes, verify no regressions occurred:

```bash
node index.js 88 91 --repo myorg/myrepo
# Compare before and after merge
```

## Tips

1. **Use meaningful PR numbers**: Always compare PRs that are related or sequential to get useful insights.

2. **Check PR status first**: Ensure both PRs have completed their CI runs before comparing.

3. **Multiple Cypress jobs**: If your repo runs Cypress in different environments (Chrome, Firefox, etc.), the tool will show results for each job separately.

4. **Log parsing**: The tool works best with standard Cypress output. Custom reporters may require adjustments to the parsing logic.

5. **GitHub rate limits**: The GitHub API has rate limits. If you're comparing many PRs, you may hit these limits.

## Troubleshooting Examples

### Problem: "No workflow runs found"
```bash
# Check if the PR number is correct
gh pr view 123

# Check workflow runs manually
gh run list --limit 5
```

### Problem: "Could not detect repository"
```bash
# Check git remote
git remote -v

# Or explicitly specify the repo
node index.js 123 456 --repo owner/repo
```

### Problem: "Authentication failed"
```bash
# Check auth status
gh auth status

# Re-authenticate if needed
gh auth login
```

## Advanced Usage

### Comparing Across Branches
To compare PRs from different branches targeting the same repository:

```bash
# PR 123 targets main, PR 456 targets develop
node index.js 123 456 --repo owner/repo
```

### Integrating with CI/CD
You can integrate this tool into your CI pipeline:

```yaml
# .github/workflows/compare-tests.yml
- name: Compare Cypress Results
  run: |
    node index.js ${{ github.event.pull_request.number }} $BASELINE_PR --repo ${{ github.repository }}
  env:
    BASELINE_PR: 100  # Known good PR
```

## Quick Reference

| Command | Description |
|---------|-------------|
| `node index.js PR1 PR2` | Compare two PRs in current repo |
| `node index.js PR1 PR2 --repo owner/repo` | Compare PRs in specific repo |
| `npm start PR1 PR2` | Use npm script |
| `node index.js --help` | Show help information |
| `node index.js --version` | Show version |
