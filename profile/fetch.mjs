import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import config from './config.json' with { type: 'json' };

const OUTPUT_PATH = resolve(process.cwd(), 'profile/data/github.json');
const GRAPHQL_URL = 'https://api.github.com/graphql';

const token = process.env.GITHUB_TOKEN?.trim();
if (!token) {
  console.log(
    'GITHUB_TOKEN is not set. Skipping live GitHub GraphQL fetch; the renderer will use clearly labelled sample data.\n' +
    'To fetch live metrics locally, set GITHUB_TOKEN (with public_repo/read:user scope) and run: npm run fetch'
  );
  process.exit(0);
}

const username = String(config.githubUsername || '').trim();
if (!username || username === 'YOUR_GITHUB_USERNAME') {
  console.error('Set profile/config.json -> githubUsername before fetching live GitHub data.');
  process.exit(1);
}

const PROFILE_QUERY = `
query ProfilePage($login: String!, $cursor: String) {
  rateLimit {
    remaining
    resetAt
  }
  user(login: $login) {
    name
    login
    avatarUrl
    url
    followers {
      totalCount
    }
    repositories(
      first: 100
      after: $cursor
      ownerAffiliations: OWNER
      privacy: PUBLIC
      orderBy: { field: UPDATED_AT, direction: DESC }
    ) {
      totalCount
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        name
        url
        description
        stargazerCount
        forkCount
        isFork
        primaryLanguage {
          name
          color
        }
        languages(first: 25, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
              color
            }
          }
        }
        defaultBranchRef {
          target {
            ... on Commit {
              history(first: 1) {
                nodes {
                  oid
                  messageHeadline
                  committedDate
                  url
                }
              }
            }
          }
        }
      }
    }
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            color
          }
        }
      }
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
    }
    pullRequests(states: [OPEN, CLOSED, MERGED]) {
      totalCount
    }
    issues(states: [OPEN, CLOSED]) {
      totalCount
    }
  }
}`;

async function runGraphql(variables) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(GRAPHQL_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'mustafa-lowna-profile-readme'
      },
      body: JSON.stringify({ query: PROFILE_QUERY, variables })
    });

    const remaining = response.headers.get('x-ratelimit-remaining');
    const resetEpoch = response.headers.get('x-ratelimit-reset');

    if (response.status === 403 || response.status === 429) {
      const resetAt = resetEpoch ? new Date(Number(resetEpoch) * 1000).toISOString() : 'unknown';
      throw new Error(`GitHub API rate limit hit (HTTP ${response.status}, remaining=${remaining}, reset=${resetAt}).`);
    }

    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`GitHub API returned HTTP ${response.status}: ${detail.slice(0, 300)}`);
    }

    const payload = await response.json();
    if (Array.isArray(payload.errors) && payload.errors.length > 0) {
      const rateLimited = payload.errors.some((err) => err.type === 'RATE_LIMITED');
      const messages = payload.errors.map((err) => err.message).join('; ');
      throw new Error(`${rateLimited ? 'GitHub GraphQL rate limit: ' : 'GitHub GraphQL error: '}${messages}`);
    }

    return payload.data;
  } finally {
    clearTimeout(timeout);
  }
}

function computeStreaks(weeks) {
  const days = (Array.isArray(weeks) ? weeks : [])
    .flatMap((week) => (Array.isArray(week?.contributionDays) ? week.contributionDays : []))
    .filter((day) => day && typeof day.date === 'string')
    .map((day) => ({
      date: day.date,
      contributionCount: Number(day.contributionCount || 0)
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const runs = [];
  let activeRun = [];
  for (const day of days) {
    if (day.contributionCount > 0) {
      activeRun.push(day);
    } else if (activeRun.length > 0) {
      runs.push(activeRun);
      activeRun = [];
    }
  }
  if (activeRun.length > 0) runs.push(activeRun);

  const longestRun = runs.reduce(
    (best, candidate) => (candidate.length > best.length ? candidate : best),
    []
  );

  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

  const activeDays = days.filter((day) => day.contributionCount > 0);
  const currentRun = [];
  for (let i = activeDays.length - 1; i >= 0; i--) {
    const day = activeDays[i];
    if (currentRun.length === 0) {
      currentRun.unshift(day);
    } else {
      const nextDate = new Date(`${currentRun[0].date}T00:00:00Z`);
      nextDate.setUTCDate(nextDate.getUTCDate() - 1);
      if (nextDate.toISOString().slice(0, 10) === day.date) {
        currentRun.unshift(day);
      } else {
        break;
      }
    }
  }

  const lastActiveDate = activeDays.at(-1)?.date || null;
  const streakActive = lastActiveDate === today || lastActiveDate === yesterday;
  const currentStreak = streakActive ? currentRun.length : 0;

  return {
    currentStreak,
    currentStreakStart: currentStreak > 0 ? currentRun[0].date : null,
    currentStreakEnd: currentStreak > 0 ? currentRun.at(-1).date : null,
    longestStreak: longestRun.length,
    longestStreakStart: longestRun[0]?.date || null,
    longestStreakEnd: longestRun.at(-1)?.date || null
  };
}

try {
  let cursor = null;
  let hasNextPage = true;
  let userSnapshot = null;
  const allRepoNodes = [];

  while (hasNextPage) {
    const data = await runGraphql({ login: username, cursor });
    const user = data?.user;
    if (!user) {
      throw new Error(`GitHub user not found: ${username}`);
    }
    if (!userSnapshot) userSnapshot = user;

    const repoPage = user.repositories || {};
    if (Array.isArray(repoPage.nodes)) {
      allRepoNodes.push(...repoPage.nodes);
    }
    hasNextPage = Boolean(repoPage.pageInfo?.hasNextPage);
    cursor = repoPage.pageInfo?.endCursor || null;

    if (data?.rateLimit && Number(data.rateLimit.remaining) <= 1) {
      console.warn(`GitHub GraphQL rate limit nearly exhausted (resetAt=${data.rateLimit.resetAt}); stopping pagination early.`);
      break;
    }
  }

  const languageMap = new Map();
  for (const repo of allRepoNodes) {
    const edges = repo?.languages?.edges || [];
    for (const edge of edges) {
      const langName = edge?.node?.name;
      const size = Number(edge?.size || 0);
      if (!langName || size <= 0) continue;
      const existing = languageMap.get(langName) || {
        name: langName,
        size: 0,
        color: edge?.node?.color || '#8b949e'
      };
      existing.size += size;
      languageMap.set(langName, existing);
    }
  }

  const repositories = allRepoNodes.map((repo) => ({
    name: String(repo?.name || ''),
    url: String(repo?.url || ''),
    description: String(repo?.description || ''),
    stars: Number(repo?.stargazerCount || 0),
    forks: Number(repo?.forkCount || 0),
    isFork: Boolean(repo?.isFork),
    language: repo?.primaryLanguage?.name || 'Other',
    languageColor: repo?.primaryLanguage?.color || '#8b949e',
    latestCommit: repo?.defaultBranchRef?.target?.history?.nodes?.[0] || null
  }));

  const calendar = userSnapshot.contributionsCollection?.contributionCalendar || {
    totalContributions: 0,
    weeks: []
  };

  const streaks = computeStreaks(calendar.weeks);
  const totalStars = repositories.reduce((sum, repo) => sum + repo.stars, 0);
  const languages = [...languageMap.values()].sort((a, b) => b.size - a.size);

  const outputData = {
    fetchedAt: new Date().toISOString(),
    username: userSnapshot.login,
    name: userSnapshot.name || config.fullName,
    avatarUrl: userSnapshot.avatarUrl || null,
    profileUrl: userSnapshot.url || `https://github.com/${userSnapshot.login}`,
    followers: Number(userSnapshot.followers?.totalCount || 0),
    repos: Number(userSnapshot.repositories?.totalCount ?? repositories.length),
    stars: totalStars,
    commits: Number(userSnapshot.contributionsCollection?.totalCommitContributions || 0),
    pullRequests: Number(userSnapshot.pullRequests?.totalCount || 0),
    issues: Number(userSnapshot.issues?.totalCount || 0),
    ...streaks,
    contributions: {
      totalContributions: Number(calendar.totalContributions || 0),
      weeks: Array.isArray(calendar.weeks) ? calendar.weeks : []
    },
    languages,
    repositories
  };

  await mkdir(dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, `${JSON.stringify(outputData, null, 2)}\n`, 'utf8');
  console.log(`Saved live GitHub data for @${outputData.username} (${repositories.length} repos) to profile/data/github.json`);
} catch (error) {
  console.warn(`GitHub fetch fallback: ${error.message} Rendering will use clearly labelled sample data.`);
  process.exit(0);
}
