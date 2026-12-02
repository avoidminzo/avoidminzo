import fs from "node:fs";

const login = process.env.GITHUB_LOGIN || "avoidminzo";
const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.error("GITHUB_TOKEN is required");
  process.exit(1);
}

const headers = {
  authorization: `Bearer ${token}`,
  accept: "application/vnd.github+json",
  "user-agent": "profile-stats",
};

async function graphql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`GraphQL ${res.status}`);
  const body = await res.json();
  if (body.errors) throw new Error(body.errors.map((e) => e.message).join("; "));
  return body.data;
}

async function rest(path) {
  const res = await fetch(`https://api.github.com${path}`, { headers });
  if (!res.ok) throw new Error(`REST ${path} ${res.status}`);
  return res.json();
}

function streaks(days) {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  let longest = 0;
  let run = 0;
  for (const day of sorted) {
    if (day.contributionCount > 0) {
      run += 1;
      longest = Math.max(longest, run);
    } else {
      run = 0;
    }
  }
  let i = sorted.length - 1;
  if (i >= 0 && sorted[i].contributionCount === 0) i -= 1;
  let current = 0;
  while (i >= 0 && sorted[i].contributionCount > 0) {
    current += 1;
    i -= 1;
  }
  return { current, longest };
}

async function collect() {
  try {
    const data = await graphql(
      `query ($login: String!) {
        user(login: $login) {
          followers { totalCount }
          repositories(first: 100, ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false) {
            totalCount
            nodes { stargazerCount }
          }
          contributionsCollection {
            contributionCalendar {
              totalContributions
              weeks { contributionDays { date contributionCount } }
            }
          }
        }
      }`,
      { login }
    );
    const user = data.user;
    const calendar = user.contributionsCollection.contributionCalendar;
    const days = calendar.weeks.flatMap((w) => w.contributionDays);
    return {
      followers: user.followers.totalCount,
      repos: user.repositories.totalCount,
      stars: user.repositories.nodes.reduce((sum, r) => sum + r.stargazerCount, 0),
      contributions: calendar.totalContributions,
      ...streaks(days),
    };
  } catch (error) {
    console.error("GraphQL failed, falling back to REST:", error.message);
    const user = await rest(`/users/${login}`);
    const repos = await rest(`/users/${login}/repos?per_page=100&type=owner`);
    const stars = repos.reduce((sum, r) => sum + r.stargazers_count, 0);
    return {
      followers: user.followers,
      repos: user.public_repos,
      stars,
      contributions: 0,
      current: 0,
      longest: 0,
    };
  }
}

const n = (value) => value.toLocaleString("en-US");
const font = "Segoe UI, Ubuntu, Helvetica, Arial, sans-serif";
const data = await collect();

const cardDefs = `<defs>
    <linearGradient id="cardbg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#03080D"/>
      <stop offset="0.55" stop-color="#07253D"/>
      <stop offset="1" stop-color="#0A3358"/>
    </linearGradient>
  </defs>`;

const stats = `<svg xmlns="http://www.w3.org/2000/svg" width="495" height="195" viewBox="0 0 495 195" role="img" aria-label="GitHub stats for ${login}">
  <title>GitHub stats for ${login}</title>
  ${cardDefs}
  <rect x="0.5" y="0.5" width="494" height="194" rx="12" fill="url(#cardbg)" stroke="#12395C"/>
  <text x="24" y="34" font-family="${font}" font-size="16" font-weight="600" fill="#7FD4FF">${login}'s GitHub Stats</text>
  <text x="471" y="34" text-anchor="end" font-family="${font}" font-size="10" fill="#6F8CA3">auto-updated hourly</text>
  <line x1="24" y1="46" x2="471" y2="46" stroke="#12395C"/>

  <rect x="24" y="70" width="3" height="24" rx="1.5" fill="#7FD4FF"/>
  <text x="36" y="90" font-family="${font}" font-size="28" font-weight="700" fill="#EAF6FF">${n(data.contributions)}</text>
  <text x="36" y="110" font-family="${font}" font-size="11" letter-spacing="0.8" fill="#7D9BB2">CONTRIBUTIONS · LAST YEAR</text>

  <rect x="260" y="70" width="3" height="24" rx="1.5" fill="#3FA9E8"/>
  <text x="272" y="90" font-family="${font}" font-size="28" font-weight="700" fill="#EAF6FF">${n(data.stars)}</text>
  <text x="272" y="110" font-family="${font}" font-size="11" letter-spacing="0.8" fill="#7D9BB2">STARS EARNED</text>

  <rect x="24" y="132" width="3" height="24" rx="1.5" fill="#12A8E8"/>
  <text x="36" y="152" font-family="${font}" font-size="28" font-weight="700" fill="#EAF6FF">${n(data.repos)}</text>
  <text x="36" y="172" font-family="${font}" font-size="11" letter-spacing="0.8" fill="#7D9BB2">PUBLIC REPOSITORIES</text>

  <rect x="260" y="132" width="3" height="24" rx="1.5" fill="#5FB8F0"/>
  <text x="272" y="152" font-family="${font}" font-size="28" font-weight="700" fill="#EAF6FF">${n(data.followers)}</text>
  <text x="272" y="172" font-family="${font}" font-size="11" letter-spacing="0.8" fill="#7D9BB2">FOLLOWERS</text>
</svg>
`;

const streak = `<svg xmlns="http://www.w3.org/2000/svg" width="495" height="195" viewBox="0 0 495 195" role="img" aria-label="Contribution streak for ${login}">
  <title>Contribution streak for ${login}</title>
  ${cardDefs}
  <rect x="0.5" y="0.5" width="494" height="194" rx="12" fill="url(#cardbg)" stroke="#12395C"/>
  <text x="24" y="34" font-family="${font}" font-size="16" font-weight="600" fill="#7FD4FF">Contribution Streak</text>
  <text x="471" y="34" text-anchor="end" font-family="${font}" font-size="10" fill="#6F8CA3">auto-updated hourly</text>
  <line x1="24" y1="46" x2="471" y2="46" stroke="#12395C"/>

  <text x="98" y="104" text-anchor="middle" font-family="${font}" font-size="34" font-weight="700" fill="#EAF6FF">${n(data.contributions)}</text>
  <text x="98" y="128" text-anchor="middle" font-family="${font}" font-size="11" letter-spacing="0.8" fill="#7D9BB2">TOTAL CONTRIBUTIONS</text>

  <line x1="192" y1="70" x2="192" y2="145" stroke="#12395C"/>
  <text x="247" y="104" text-anchor="middle" font-family="${font}" font-size="34" font-weight="700" fill="#7FD4FF">${n(data.current)}</text>
  <text x="247" y="128" text-anchor="middle" font-family="${font}" font-size="11" letter-spacing="0.8" fill="#7D9BB2">CURRENT STREAK</text>

  <line x1="302" y1="70" x2="302" y2="145" stroke="#12395C"/>
  <text x="396" y="104" text-anchor="middle" font-family="${font}" font-size="34" font-weight="700" fill="#3FA9E8">${n(data.longest)}</text>
  <text x="396" y="128" text-anchor="middle" font-family="${font}" font-size="11" letter-spacing="0.8" fill="#7D9BB2">LONGEST STREAK</text>
</svg>
`;

fs.mkdirSync("assets", { recursive: true });
fs.writeFileSync("assets/stats.svg", stats);
fs.writeFileSync("assets/streak.svg", streak);
console.log(`stats: ${JSON.stringify(data)}`);
