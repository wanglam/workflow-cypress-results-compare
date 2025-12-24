#!/usr/bin/env node

import { program } from 'commander';
import { execSync } from 'child_process';
import chalk from 'chalk';

/**
 * Execute a shell command and return its output
 */
function exec(command, options = {}) {
  try {
    return execSync(command, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
      ...options
    });
  } catch (error) {
    console.error(chalk.red(`Error executing command: ${command}`));
    console.error(chalk.red(error.message));
    if (error.stderr) {
      console.error(chalk.red('stderr:', error.stderr));
    }
    throw error;
  }
}

/**
 * Get GitHub repository information from current directory
 */
function getRepoInfo() {
  try {
    const remote = exec('git config --get remote.origin.url').trim();
    const match = remote.match(/github\.com[:/](.+?)\/(.+?)(\.git)?$/);
    if (match) {
      return {
        owner: match[1],
        repo: match[2].replace('.git', '')
      };
    }
  } catch (error) {
    // Ignore error, will ask user for repo info
  }
  return null;
}

/**
 * Get PR details including head branch and SHA
 */
function getPRDetails(owner, repo, prNumber) {
  try {
    const output = exec(`gh api repos/${owner}/${repo}/pulls/${prNumber}`);
    return JSON.parse(output);
  } catch (error) {
    console.error(chalk.red(`Failed to fetch PR details for #${prNumber}`));
    throw error;
  }
}

/**
 * Fetch workflow runs for a specific PR
 */
function getWorkflowRuns(owner, repo, prNumber) {
  console.log(chalk.blue(`Fetching workflow runs for PR #${prNumber}...`));

  try {
    // First, get PR details to find the head branch and SHA
    const prDetails = getPRDetails(owner, repo, prNumber);
    const headBranch = prDetails.head.ref;
    const headSha = prDetails.head.sha;

    console.log(chalk.blue(`  PR branch: ${headBranch}`));
    console.log(chalk.blue(`  PR head SHA: ${headSha.substring(0, 7)}`));

    // Fetch workflow runs for this branch with pagination
    // Use --paginate with jq to limit output and filter by SHA immediately
    const output = exec(`gh api -X GET 'repos/${owner}/${repo}/actions/runs' -f per_page=100 -f branch='${headBranch}' --jq '.workflow_runs[] | select(.head_sha == "${headSha}") | {id, name, status, conclusion, created_at, head_sha, head_branch, event}'`);

    if (!output.trim()) {
      return [];
    }

    // Parse the JSONL output (each line is a JSON object)
    const prRuns = output.trim().split('\n').map(line => JSON.parse(line));

    return prRuns;
  } catch (error) {
    console.error(chalk.red(`Failed to fetch workflow runs for PR #${prNumber}`));
    throw error;
  }
}

/**
 * Get jobs for a workflow run
 */
function getWorkflowJobs(owner, repo, runId) {
  try {
    const output = exec(`gh api repos/${owner}/${repo}/actions/runs/${runId}/jobs`);
    return JSON.parse(output);
  } catch (error) {
    console.error(chalk.red(`Failed to fetch jobs for run ${runId}`));
    throw error;
  }
}

/**
 * Get logs for a specific job
 */
function getJobLogs(owner, repo, jobId) {
  try {
    const output = exec(`gh api repos/${owner}/${repo}/actions/jobs/${jobId}/logs`, {
      maxBuffer: 50 * 1024 * 1024  // 50MB buffer
    });
    return output;
  } catch (error) {
    if (error.message.includes('ENOBUFS') || error.message.includes('maxBuffer')) {
      console.error(chalk.yellow(`      Warning: Log file too large for job ${jobId}, skipping...`));
    } else {
      console.error(chalk.red(`      Failed to fetch logs for job ${jobId}: ${error.message}`));
    }
    return '';
  }
}

/**
 * Parse Cypress test results from job logs
 */
function parseCypressResults(logs) {
  const results = {
    passed: [],
    failed: [],
    pending: [],
    total: 0,
    duration: null
  };

  if (!logs) return results;

  // Parse Cypress test results - common patterns
  const lines = logs.split('\n');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Match passing tests: "✓ test name" or "√ test name"
    if (line.match(/^\s*[✓√]\s+(.+?)(\s+\(\d+ms\))?$/)) {
      const match = line.match(/^\s*[✓√]\s+(.+?)(\s+\(\d+ms\))?$/);
      results.passed.push(match[1].trim());
    }

    // Match failing tests: "✗ test name" or "× test name" or "1) test name"
    if (line.match(/^\s*[✗×1-9]\)?\s+(.+)$/) && !line.includes('passing') && !line.includes('failing')) {
      const match = line.match(/^\s*[✗×1-9]\)?\s+(.+)$/);
      const testName = match[1].trim();
      if (testName && testName.length > 0 && !testName.match(/^\d+$/)) {
        results.failed.push(testName);
      }
    }

    // Match pending tests: "- test name"
    if (line.match(/^\s*-\s+(.+)$/)) {
      const match = line.match(/^\s*-\s+(.+)$/);
      results.pending.push(match[1].trim());
    }

    // Match summary line: "5 passing (1s)"
    if (line.match(/(\d+)\s+passing/)) {
      const match = line.match(/(\d+)\s+passing/);
      results.total = parseInt(match[1]);
    }

    // Match duration
    if (line.match(/Finished in (\d+\.?\d*)\s*(s|ms)/)) {
      const match = line.match(/Finished in (\d+\.?\d*)\s*(s|ms)/);
      results.duration = match[1] + match[2];
    }
  }

  return results;
}

/**
 * Find Cypress test jobs in workflow runs
 */
function findCypressJobs(jobs) {
  return jobs.filter(job => {
    const name = job.name.toLowerCase();
    // Explicitly exclude non-test jobs
    if (name.includes('lint') || name.includes('codeql') || name.includes('backport')) {
      return false;
    }
    // Look for Cypress or e2e indicators
    return name.includes('cypress') ||
      name.includes('e2e') ||
      name.includes('test') && (name.includes('release') || name.includes('dashboard')) ||
      job.steps?.some(step => {
        const stepName = step.name.toLowerCase();
        return stepName.includes('cypress') || stepName.includes('e2e');
      });
  });
}

/**
 * Get Cypress results for a PR
 */
async function getCypressResultsForPR(owner, repo, prNumber) {
  const runs = getWorkflowRuns(owner, repo, prNumber);

  if (runs.length === 0) {
    console.log(chalk.yellow(`No workflow runs found for PR #${prNumber}`));
    return {};
  }

  console.log(chalk.blue(`  Found ${runs.length} workflow run(s)`));

  // Sort runs by creation date
  const sortedRuns = runs.sort((a, b) =>
    new Date(b.created_at) - new Date(a.created_at)
  );

  const results = {};

  // Check each workflow run for Cypress jobs
  for (const run of sortedRuns) {
    const runName = run.name.toLowerCase();

    // Skip obviously non-test workflows
    if (runName.includes('lint') || runName.includes('codeql') || runName.includes('backport')) {
      continue;
    }

    // Check if this run has Cypress jobs
    const jobsData = getWorkflowJobs(owner, repo, run.id);
    const cypressJobs = findCypressJobs(jobsData.jobs);

    if (cypressJobs.length > 0) {
      console.log(chalk.blue(`  Analyzing run: ${run.name} (${run.id})`));
      console.log(chalk.blue(`    Status: ${run.status}, Conclusion: ${run.conclusion}`));
      console.log(chalk.blue(`    Found ${cypressJobs.length} Cypress job(s)`));

      for (const job of cypressJobs) {
        console.log(chalk.blue(`      - ${job.name}`));
        const logs = getJobLogs(owner, repo, job.id);
        const cypressResults = parseCypressResults(logs);

        results[job.name] = {
          status: job.conclusion,
          workflow: run.name,
          ...cypressResults
        };
      }
    }
  }

  if (Object.keys(results).length === 0) {
    console.log(chalk.yellow(`  No Cypress test jobs found in any workflow runs`));
  }

  return results;
}

/**
 * Compare Cypress results between two PRs
 */
function compareResults(pr1Results, pr2Results) {
  const comparison = {
    onlyInPR1: {},
    onlyInPR2: {},
    different: {},
    same: {}
  };

  const allJobNames = new Set([
    ...Object.keys(pr1Results),
    ...Object.keys(pr2Results)
  ]);

  for (const jobName of allJobNames) {
    const job1 = pr1Results[jobName];
    const job2 = pr2Results[jobName];

    if (!job1) {
      comparison.onlyInPR2[jobName] = job2;
    } else if (!job2) {
      comparison.onlyInPR1[jobName] = job1;
    } else {
      // Compare the results
      const differences = {
        statusChanged: job1.status !== job2.status,
        newFailures: [],
        newPasses: [],
        fixedFailures: [],
        removedPasses: []
      };

      // Find new failures (tests that passed in PR1 but failed in PR2)
      const passed1Set = new Set(job1.passed);
      const failed2Set = new Set(job2.failed);
      differences.newFailures = job2.failed.filter(test => passed1Set.has(test));

      // Find fixed failures (tests that failed in PR1 but passed in PR2)
      const failed1Set = new Set(job1.failed);
      const passed2Set = new Set(job2.passed);
      differences.fixedFailures = job2.passed.filter(test => failed1Set.has(test));

      // Find new passes (tests that appear in PR2 but not in PR1)
      differences.newPasses = job2.passed.filter(test => !passed1Set.has(test) && !failed1Set.has(test));

      // Find removed passes (tests that appear in PR1 but not in PR2)
      differences.removedPasses = job1.passed.filter(test => !passed2Set.has(test) && !failed2Set.has(test));

      if (differences.statusChanged ||
          differences.newFailures.length > 0 ||
          differences.fixedFailures.length > 0 ||
          differences.newPasses.length > 0 ||
          differences.removedPasses.length > 0) {
        comparison.different[jobName] = {
          pr1: job1,
          pr2: job2,
          differences
        };
      } else {
        comparison.same[jobName] = { pr1: job1, pr2: job2 };
      }
    }
  }

  return comparison;
}

/**
 * Display comparison results
 */
function displayComparison(comparison, pr1, pr2) {
  console.log('\n' + chalk.bold.underline(`Cypress Test Results Comparison: PR #${pr1} vs PR #${pr2}`));
  console.log('='.repeat(80) + '\n');

  // Jobs only in PR1
  if (Object.keys(comparison.onlyInPR1).length > 0) {
    console.log(chalk.yellow.bold('Jobs only in PR #' + pr1 + ':'));
    for (const [jobName, results] of Object.entries(comparison.onlyInPR1)) {
      console.log(chalk.yellow(`  • ${jobName}`));
      console.log(`    Status: ${results.status}`);
      console.log(`    Passed: ${results.passed.length}, Failed: ${results.failed.length}`);
    }
    console.log();
  }

  // Jobs only in PR2
  if (Object.keys(comparison.onlyInPR2).length > 0) {
    console.log(chalk.yellow.bold('Jobs only in PR #' + pr2 + ':'));
    for (const [jobName, results] of Object.entries(comparison.onlyInPR2)) {
      console.log(chalk.yellow(`  • ${jobName}`));
      console.log(`    Status: ${results.status}`);
      console.log(`    Passed: ${results.passed.length}, Failed: ${results.failed.length}`);
    }
    console.log();
  }

  // Jobs with differences
  if (Object.keys(comparison.different).length > 0) {
    console.log(chalk.red.bold('Jobs with Different Results:'));
    for (const [jobName, data] of Object.entries(comparison.different)) {
      console.log(chalk.cyan.bold(`\n  Job: ${jobName}`));

      if (data.differences.statusChanged) {
        console.log(chalk.magenta(`    Status Changed: ${data.pr1.status} → ${data.pr2.status}`));
      }

      console.log(chalk.blue(`    PR #${pr1}: ${data.pr1.passed.length} passed, ${data.pr1.failed.length} failed`));
      console.log(chalk.blue(`    PR #${pr2}: ${data.pr2.passed.length} passed, ${data.pr2.failed.length} failed`));

      if (data.differences.newFailures.length > 0) {
        console.log(chalk.red(`\n    ❌ New Failures (${data.differences.newFailures.length}):`));
        data.differences.newFailures.forEach(test => {
          console.log(chalk.red(`       - ${test}`));
        });
      }

      if (data.differences.fixedFailures.length > 0) {
        console.log(chalk.green(`\n    ✅ Fixed Failures (${data.differences.fixedFailures.length}):`));
        data.differences.fixedFailures.forEach(test => {
          console.log(chalk.green(`       - ${test}`));
        });
      }

      if (data.differences.newPasses.length > 0) {
        console.log(chalk.green(`\n    ➕ New Passing Tests (${data.differences.newPasses.length}):`));
        data.differences.newPasses.forEach(test => {
          console.log(chalk.green(`       - ${test}`));
        });
      }

      if (data.differences.removedPasses.length > 0) {
        console.log(chalk.yellow(`\n    ➖ Removed Tests (${data.differences.removedPasses.length}):`));
        data.differences.removedPasses.forEach(test => {
          console.log(chalk.yellow(`       - ${test}`));
        });
      }
    }
    console.log();
  }

  // Jobs with same results
  if (Object.keys(comparison.same).length > 0) {
    console.log(chalk.green.bold('Jobs with Same Results:'));
    for (const [jobName, data] of Object.entries(comparison.same)) {
      console.log(chalk.green(`  ✓ ${jobName}`));
      console.log(`    Status: ${data.pr1.status}`);
      console.log(`    Passed: ${data.pr1.passed.length}, Failed: ${data.pr1.failed.length}`);
    }
    console.log();
  }

  // Summary
  console.log(chalk.bold('\nSummary:'));
  console.log(`  Jobs only in PR #${pr1}: ${Object.keys(comparison.onlyInPR1).length}`);
  console.log(`  Jobs only in PR #${pr2}: ${Object.keys(comparison.onlyInPR2).length}`);
  console.log(chalk.red(`  Jobs with differences: ${Object.keys(comparison.different).length}`));
  console.log(chalk.green(`  Jobs with same results: ${Object.keys(comparison.same).length}`));
}

/**
 * Main function
 */
async function main() {
  program
    .name('pr-cypress-diff')
    .description('Compare Cypress test results between two GitHub PRs')
    .version('1.0.0')
    .argument('<pr1>', 'First PR number')
    .argument('<pr2>', 'Second PR number')
    .option('-r, --repo <repo>', 'Repository in format owner/repo')
    .action(async (pr1, pr2, options) => {
      let owner, repo;

      if (options.repo) {
        const parts = options.repo.split('/');
        if (parts.length !== 2) {
          console.error(chalk.red('Repository must be in format: owner/repo'));
          process.exit(1);
        }
        owner = parts[0];
        repo = parts[1];
      } else {
        const repoInfo = getRepoInfo();
        if (!repoInfo) {
          console.error(chalk.red('Could not detect repository. Please specify with --repo owner/repo'));
          process.exit(1);
        }
        owner = repoInfo.owner;
        repo = repoInfo.repo;
      }

      console.log(chalk.bold(`\nComparing Cypress results for ${owner}/${repo}`));
      console.log(chalk.bold(`PR #${pr1} vs PR #${pr2}\n`));

      try {
        const pr1Results = await getCypressResultsForPR(owner, repo, pr1);
        const pr2Results = await getCypressResultsForPR(owner, repo, pr2);

        const comparison = compareResults(pr1Results, pr2Results);
        displayComparison(comparison, pr1, pr2);
      } catch (error) {
        console.error(chalk.red('\nError:'), error.message);
        process.exit(1);
      }
    });

  program.parse();
}

main();
