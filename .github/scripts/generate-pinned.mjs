import fs from 'node:fs';
import path from 'node:path';

const USERNAME = process.env.GITHUB_REPOSITORY_OWNER || 'daxiangme';
const TOKEN = process.env.GITHUB_TOKEN;

if (!TOKEN) {
  console.error('Missing GITHUB_TOKEN');
  process.exit(1);
}

const query = `
  query($login: String!) {
    user(login: $login) {
      pinnedItems(first: 6, types: REPOSITORY) {
        nodes {
          ... on Repository {
            name
            description
            stargazerCount
            primaryLanguage {
              name
              color
            }
          }
        }
      }
    }
  }
`;

function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// 按英文单词与中文单字精准折行，避免截断英文单词
function wrapText(text = 'No description provided.', maxUnits = 33, maxLines = 2) {
  const clean = text.replace(/\s+/g, ' ').trim();
  // 把连续英文/数字/符号作为整体，中文和空格单独切分
  const tokens = clean.match(/[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]|[^\s\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]+|\s+/g) || [];
  const tokenWidth = (t) =>
    [...t].reduce((sum, ch) => sum + (/[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(ch) ? 1.0 : 0.56), 0);

  const lines = [];
  let current = '';
  let units = 0;

  for (const token of tokens) {
    const w = tokenWidth(token);
    if (units + w > maxUnits && current.trim()) {
      if (lines.length === maxLines - 1) {
        lines.push(current.trimEnd() + '…');
        return lines;
      }
      lines.push(current.trimEnd());
      current = token.trimStart();
      units = tokenWidth(current);
    } else {
      current += token;
      units += w;
    }
  }
  if (current.trim()) lines.push(current.trimEnd());
  return lines;
}

async function main() {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      'Content-Type': 'application/json',
      'User-Agent': 'pinned-bento-generator',
    },
    body: JSON.stringify({ query, variables: { login: USERNAME } }),
  });

  const json = await res.json();
  if (json.errors) {
    console.error(JSON.stringify(json.errors, null, 2));
    process.exit(1);
  }

  const repos = (json.data?.user?.pinnedItems?.nodes || []).filter(Boolean);
  const cols = 2;
  const cardW = 586;
  const cardH = 166;
  const gapX = 28;
  const gapY = 24;
  const rows = Math.max(1, Math.ceil(repos.length / cols));
  const totalW = 1200;
  const totalH = rows * cardH + (rows - 1) * gapY;

  const cardsSvg = repos
    .map((repo, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = col * (cardW + gapX);
      const y = row * (cardH + gapY);

      const name = escapeXml(repo.name);
      const langName = escapeXml(repo.primaryLanguage?.name || 'Code');
      const langColor = repo.primaryLanguage?.color || '#6366F1';
      const stars = repo.stargazerCount || 0;
      const descLines = wrapText(repo.description || 'Repository on GitHub').map(escapeXml);

      const starBadge =
        stars > 0
          ? `
        <rect x="${x + cardW - 96}" y="${y + 24}" width="68" height="24" rx="12" fill="#FFFFFF" fill-opacity="0.06" stroke="#FFFFFF" stroke-opacity="0.12" stroke-width="1" />
        <text x="${x + cardW - 62}" y="${y + 40}" text-anchor="middle" fill="#D4D4D8" font-size="12" font-weight="500" class="sf">★ ${stars}</text>`
          : '';

      return `
      <g clip-path="url(#clip-${idx})">
        <rect x="${x}" y="${y}" width="${cardW}" height="${cardH}" fill="#0B0B0E" />
        <circle cx="${x + cardW - 40}" cy="${y + 20}" r="110" fill="${langColor}" opacity="0.18" filter="url(#card-glow)" />

        <text x="${x + 32}" y="${y + 44}" fill="#F4F4F5" font-size="19" font-weight="600" letter-spacing="-0.2" class="sf">${name}</text>
        ${starBadge}

        <text x="${x + 32}" y="${y + 78}" fill="#A1A1AA" font-size="14" font-weight="400" class="sf">${descLines[0] || ''}</text>
        ${descLines[1] ? `<text x="${x + 32}" y="${y + 100}" fill="#A1A1AA" font-size="14" font-weight="400" class="sf">${descLines[1]}</text>` : ''}

        <circle cx="${x + 38}" cy="${y + 134}" r="4.5" fill="${langColor}" />
        <text x="${x + 51}" y="${y + 138}" fill="#D4D4D8" font-size="12.5" font-weight="500" class="sf">${langName}</text>
        <text x="${x + cardW - 32}" y="${y + 138}" text-anchor="end" fill="#52525B" font-size="12" font-weight="500" class="sf">GitHub ↗</text>
      </g>
      <rect x="${x + 0.75}" y="${y + 0.75}" width="${cardW - 1.5}" height="${cardH - 1.5}" rx="23.25" stroke="url(#glass-border)" stroke-width="1.5" />`;
    })
    .join('\n');

  const clipDefs = repos
    .map((_, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = col * (cardW + gapX);
      const y = row * (cardH + gapY);
      return `<clipPath id="clip-${idx}"><rect x="${x}" y="${y}" width="${cardW}" height="${cardH}" rx="24" /></clipPath>`;
    })
    .join('\n    ');

  const svg = `<svg width="100%" viewBox="0 0 ${totalW} ${totalH}" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    ${clipDefs}
    <filter id="card-glow" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="55" />
    </filter>
    <linearGradient id="glass-border" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.16" />
      <stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.05" />
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0.12" />
    </linearGradient>
  </defs>
  <style>
    .sf {
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
    }
  </style>
  ${cardsSvg}
</svg>`;

  fs.mkdirSync('dist', { recursive: true });
  fs.writeFileSync(path.join('dist', 'pinned-bento.svg'), svg, 'utf8');
  console.log(`Generated dist/pinned-bento.svg with ${repos.length} repositories.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
