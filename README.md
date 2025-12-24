# PR Cypress Test Results Diff Tool

A command-line tool to automatically compare Cypress test results between two GitHub Pull Requests with the same CI actions.

## Features

- 🔍 Fetches workflow runs from GitHub Actions for specified PRs
- 🧪 Extracts Cypress test results from job logs
- 📊 Compares test results between two PRs
- 🎨 Color-coded output showing differences
- ✅ Identifies new failures, fixed tests, and new/removed tests
- 🚀 Works with GitHub CLI for authentication

## Prerequisites

1. **GitHub CLI (`gh`)** - Must be installed and authenticated
2. **Node.js** - Version 14 or higher

## Quick Start

### Step 1: Install and Authenticate GitHub CLI

The tool uses GitHub CLI to access GitHub Actions data. You **must** authenticate before using the tool.

```bash
# Install GitHub CLI (macOS)
brew install gh

# For other platforms, visit: https://cli.github.com/

# Authenticate with GitHub (REQUIRED)
gh auth login
```

Follow the prompts to:
1. Choose GitHub.com
2. Select your preferred authentication method (browser or token)
3. Complete the authentication

**Verify authentication:**
```bash
gh auth status
```

You should see: `✓ Logged in to github.com as <your-username>`

### Step 2: Install Dependencies

```bash
npm install
```

## Usage

### Basic Usage

Compare two PRs in the current repository:

```bash
node index.js <pr1-number> <pr2-number>
```

Example:
```bash
node index.js 123 456
```

### Specify Repository

If you're not in a git repository or want to compare PRs from a different repository:

```bash
node index.js <pr1-number> <pr2-number> --repo owner/repo
```

Example:
```bash
node index.js 123 456 --repo facebook/react
```

### Using npm scripts

```bash
npm start <pr1-number> <pr2-number>
```

## Output

The tool provides a comprehensive comparison report with:

### 1. Jobs Only in One PR
Shows jobs that exist in one PR but not the other.

### 2. Jobs with Different Results
Highlights jobs where test results differ:
- ❌ **New Failures**: Tests that passed in PR1 but failed in PR2
- ✅ **Fixed Failures**: Tests that failed in PR1 but passed in PR2
- ➕ **New Passing Tests**: Tests that appear only in PR2
- ➖ **Removed Tests**: Tests that appear only in PR1
- **Status Changes**: When job status changes (success → failure, etc.)

### 3. Jobs with Same Results
Lists jobs where results are identical.

### 4. Summary
Quick overview of the comparison statistics.

## Example Output

```
Comparing Cypress results for owner/repo
PR #123 vs PR #456

Fetching workflow runs for PR #123...
  Using run: CI (12345678)
  Status: completed, Conclusion: success
  Found 2 Cypress job(s)
    Analyzing job: Cypress tests (Chrome)
    Analyzing job: Cypress tests (Firefox)

Fetching workflow runs for PR #456...
  Using run: CI (87654321)
  Status: completed, Conclusion: failure
  Found 2 Cypress job(s)
    Analyzing job: Cypress tests (Chrome)
    Analyzing job: Cypress tests (Firefox)

Cypress Test Results Comparison: PR #123 vs PR #456
================================================================================

Jobs with Different Results:

  Job: Cypress tests (Chrome)
    Status Changed: success → failure
    PR #123: 45 passed, 0 failed
    PR #456: 43 passed, 2 failed

    ❌ New Failures (2):
       - should load the homepage correctly
       - should submit the form with valid data

    ➕ New Passing Tests (1):
       - should handle edge case

Jobs with Same Results:
  ✓ Cypress tests (Firefox)
    Status: success
    Passed: 38, Failed: 0

Summary:
  Jobs only in PR #123: 0
  Jobs only in PR #456: 0
  Jobs with differences: 1
  Jobs with same results: 1
```

## How It Works

1. **Fetches Workflow Runs**: Uses GitHub API to get all workflow runs for each PR
2. **Identifies Cypress Jobs**: Filters jobs that contain "cypress" or "e2e" in their names or steps
3. **Extracts Test Results**: Parses job logs to extract test names and their pass/fail status
4. **Compares Results**: Performs detailed comparison of test results between the two PRs
5. **Displays Differences**: Shows formatted output highlighting all differences

## Supported Test Output Formats

The tool can parse various Cypress output formats:
- Standard Cypress reporter output
- Tests marked with ✓, √, ✗, or × symbols
- Summary lines like "5 passing (1s)"
- Test duration information

## Limitations

- Requires GitHub CLI to be installed and authenticated
- Only compares the most recent workflow run for each PR
- Depends on consistent job naming between PRs
- Log parsing may vary based on Cypress reporter configuration

## Troubleshooting

### "Could not detect repository"
Make sure you're in a git repository or use the `--repo` option to specify the repository.

### "No workflow runs found for PR"
Ensure the PR number is correct and has completed workflow runs.

### Authentication errors
Run `gh auth status` to check your GitHub CLI authentication, and `gh auth login` if needed.

## Contributing

Feel free to submit issues and enhancement requests!

## License

MIT
