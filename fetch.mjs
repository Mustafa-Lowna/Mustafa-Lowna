import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import config from './config.json' with { type: 'json' };

const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log('GITHUB_TOKEN is not set. Skipping GitHub data fetch; the renderer will use clearly labelled sample data.');
  process.exit(0);
}
if (!config.githubUsername || config.githubUsername === 'YOUR_GITHUB_USERNAME') {
  console.error('Set profile/config.json -> githubUsername before fetching live data.');
  process.exit(0);
}

const query = `query Profile($login: String!) {
  user(login: $login) {
    name login avatarUrl url followers { totalCount }
    repositories(first: 100, ownerAffiliations: OWNER, privacy: PUBLIC, orderBy: {field: UPDATED_AT, direction: DESC}) {
      totalCount nodes { name url description stargazerCount primaryLanguage { name color } languages(first: 10, orderBy: {field: SIZE, direction: DESC}) { edges { size node { name color } } }
        defaultBranchRef { target { ... on Commit { history(first: 1) { nodes { oid messageHeadline committedDate url } } } } }
      }
    }
    contributionsCollection {
      contributionCalendar { totalContributions weeks { contributionDays { date contributionCount color } } }
      totalCommitContributions totalPullRequestContributions totalIssueContributions
    }
    pullRequests(states: [OPEN, CLOSED, MERGED]) { totalCount }
    issues(states: [OPEN, CLOSED]) { totalCount }
    starredRepositories { totalCount }
  }
}`;

const response = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'animated-profile-readme' },
  body: JSON.stringify({ query, variables: { login: config.githubUsername } })
});
if (!response.ok) throw new Error(`GitHub API returned ${response.status}: ${await response.text()}`);
const payload = await response.json();
if (payload.errors?.length) throw new Error(payload.errors.map(e => e.message).join('; '));
const u = payload.data?.user;
if (!u) throw new Error(`GitHub user not found: ${config.githubUsername}`);

const languages = {};
for (const repo of u.repositories.nodes) {
  for (const edge of repo.languages.edges) {
    const name = edge.node.name;
    languages[name] = (languages[name] || 0) + edge.size;
  }
}
const repos = u.repositories.nodes.map(r => ({
  name: r.name, url: r.url, description: r.description || '', stars: r.stargazerCount,
  language: r.primaryLanguage?.name || 'Other', languageColor: r.primaryLanguage?.color || '#8b949e',
  latestCommit: r.defaultBranchRef?.target?.history?.nodes?.[0] || null
}));
const commits = repos.flatMap(r => r.latestCommit ? [{ ...r.latestCommit, repository: r.name }] : []).sort((a,b) => new Date(b.committedDate) - new Date(a.committedDate)).slice(0, 10);
const contributionDays = u.contributionsCollection.contributionCalendar.weeks.flatMap(w => w.contributionDays);
const streakRuns = [];
let run = [];
for (const day of contributionDays) {
  if (day.contributionCount > 0) run.push(day);
  else if (run.length) { streakRuns.push(run); run = []; }
}
if (run.length) streakRuns.push(run);
const longestRun = streakRuns.sort((a,b) => b.length-a.length)[0] || [];
const today = new Date().toISOString().slice(0,10);
const activeDays = contributionDays.filter(d => d.contributionCount > 0);
let currentRun = [];
for (let i=activeDays.length-1;i>=0;i--) {
  const day = activeDays[i];
  if (!currentRun.length) currentRun.unshift(day);
  else { const prev = new Date(currentRun[0].date+'T00:00:00Z'); prev.setUTCDate(prev.getUTCDate()-1); if (prev.toISOString().slice(0,10) === day.date) currentRun.unshift(day); else break; }
}
const lastActive = activeDays.at(-1)?.date;
const currentStreakValid = lastActive === today || lastActive === new Date(Date.now()-86400000).toISOString().slice(0,10);
const currentStreak = currentStreakValid ? currentRun.length : 0;
const data = {
  fetchedAt: new Date().toISOString(), username: u.login, name: u.name, avatarUrl: u.avatarUrl, profileUrl: u.url,
  followers: u.followers.totalCount, repos: u.repositories.totalCount,
  currentStreak, currentStreakStart: currentStreak ? currentRun[0].date : null, currentStreakEnd: currentStreak ? currentRun.at(-1).date : null,
  longestStreak: longestRun.length, longestStreakStart: longestRun[0]?.date || null, longestStreakEnd: longestRun.at(-1)?.date || null,
  stars: repos.reduce((sum, repo) => sum + repo.stars, 0),
  commits: u.contributionsCollection.totalCommitContributions,
  pullRequests: u.pullRequests.totalCount, issues: u.issues.totalCount,
  contributions: u.contributionsCollection.contributionCalendar,
  languages: Object.entries(languages).map(([name, size]) => ({ name, size })).sort((a,b) => b.size-a.size),
  repositories: repos, latestCommits: commits
};
const output = 'profile/data/github.json';
await mkdir(dirname(output), { recursive: true });
await writeFile(output, JSON.stringify(data, null, 2) + '\n');
console.log(`Saved live GitHub data for @${u.login} to ${output}`);
