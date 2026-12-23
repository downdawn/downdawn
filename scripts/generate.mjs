import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const config = JSON.parse(fs.readFileSync(path.join(rootDir, 'config.json'), 'utf8'));

const args = new Set(process.argv.slice(2));
const forceOffline = args.has('--offline');

function escapeXml(input) {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatNumber(n) {
  const num = Number(n) || 0;
  if (num >= 1000) {
    return `${(num / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return String(num);
}

function truncate(str, maxLen) {
  const clean = String(str ?? '').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

async function fetchJson(url, headers = {}, timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function getXiamenTime() {
  // UTC+8 deterministic conversion independent of runner TZ
  const now = new Date();
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
  const xm = new Date(utcMs + 8 * 3600000);
  const hour = xm.getHours() + xm.getMinutes() / 60;
  let phase = 'day';
  let phaseLabel = 'Daylight';
  if (hour >= 5 && hour < 8.5) {
    phase = 'dawn';
    phaseLabel = 'First Dawn';
  } else if (hour >= 8.5 && hour < 17) {
    phase = 'day';
    phaseLabel = 'Coastal Day';
  } else if (hour >= 17 && hour < 19.8) {
    phase = 'dusk';
    phaseLabel = 'Amber Dusk';
  } else {
    phase = 'night';
    phaseLabel = 'Harbor Night';
  }
  return { hour, phase, phaseLabel };
}

function mapWeatherCode(code) {
  if (code === 0 || code === 1) return { kind: 'clear', label: 'Clear Breeze' };
  if (code === 2 || code === 3) return { kind: 'cloudy', label: 'Sea Clouds' };
  if (code === 45 || code === 48) return { kind: 'mist', label: 'Harbor Mist' };
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) {
    return { kind: 'rain', label: 'Coastal Rain' };
  }
  return { kind: 'clear', label: 'Clear Breeze' };
}

async function getWeather(xmTime) {
  const fallback = {
    temp: xmTime.phase === 'night' ? 18 : 22,
    kind: xmTime.phase === 'dawn' ? 'mist' : 'clear',
    label: xmTime.phase === 'dawn' ? 'Morning Breeze' : 'Coastal Breeze',
    source: 'astronomical'
  };
  if (forceOffline) return fallback;
  try {
    const { lat, lon } = config.location;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,wind_speed_10m&timezone=Asia%2FShanghai`;
    const data = await fetchJson(url, { 'User-Agent': 'downdawn-profile-svg' }, 5000);
    const cur = data?.current;
    if (!cur || typeof cur.temperature_2m !== 'number') return fallback;
    const mapped = mapWeatherCode(Number(cur.weather_code ?? 0));
    return {
      temp: Math.round(cur.temperature_2m),
      kind: mapped.kind,
      label: mapped.label,
      source: 'open-meteo'
    };
  } catch {
    return fallback;
  }
}

async function getGitHubStats() {
  const fallback = {
    publicRepos: 60,
    followers: 68,
    ownedStars: 410,
    repos: config.featuredRepos.map((r) => ({ ...r, stars: r.fallbackStars }))
  };
  if (forceOffline) return fallback;

  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'downdawn-profile-svg'
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  try {
    const [user, ownRepos] = await Promise.all([
      fetchJson(`https://api.github.com/users/${config.username}`, headers, 6000),
      fetchJson(`https://api.github.com/users/${config.username}/repos?per_page=100&type=owner`, headers, 6000)
    ]);

    const repoMap = new Map();
    let ownedStars = 0;
    if (Array.isArray(ownRepos)) {
      for (const r of ownRepos) {
        if (!r.fork) ownedStars += Number(r.stargazers_count || 0);
        repoMap.set(String(r.full_name).toLowerCase(), r);
      }
    }

    const featured = await Promise.all(
      config.featuredRepos.map(async (item) => {
        const hit = repoMap.get(item.repo.toLowerCase());
        if (hit) {
          return {
            ...item,
            stars: Number(hit.stargazers_count ?? item.fallbackStars),
            language: hit.language || item.language
          };
        }
        try {
          const ext = await fetchJson(`https://api.github.com/repos/${item.repo}`, headers, 5000);
          return {
            ...item,
            stars: Number(ext.stargazers_count ?? item.fallbackStars),
            language: ext.language || item.language
          };
        } catch {
          return { ...item, stars: item.fallbackStars };
        }
      })
    );

    return {
      publicRepos: Number(user?.public_repos ?? fallback.publicRepos),
      followers: Number(user?.followers ?? fallback.followers),
      ownedStars: ownedStars || fallback.ownedStars,
      repos: featured
    };
  } catch {
    return fallback;
  }
}

function getThemePalette(mode, phase) {
  const isDark = mode === 'dark';
  const base = isDark
    ? {
        cardBg: '#0D1B2A',
        cardBg2: '#132437',
        cardBorder: '#243B55',
        surface: '#16293E',
        surfaceBorder: '#2A4360',
        title: '#F2F6FA',
        body: '#B5C6D8',
        muted: '#7B93AB',
        accent: '#E8964A',
        accentSoft: '#2E2A28',
        sea: '#4DB4D7',
        seaDeep: '#102A42',
        seaMid: '#183C5C',
        seaWave: '#4DB4D7',
        islandTop: '#244A58',
        islandLeft: '#183341',
        islandRight: '#112531',
        rock: '#2E475C',
        rockDark: '#1E3244',
        towerWhite: '#E6EEF5',
        towerShade: '#B6C7D8',
        towerRed: '#D95D48',
        houseWall: '#DCE6F0',
        houseSide: '#9FB3C7',
        houseRoof: '#2D4862',
        windowLit: '#F7C96B'
      }
    : {
        cardBg: '#F6F9FC',
        cardBg2: '#EDF3F8',
        cardBorder: '#D2DEE9',
        surface: '#FFFFFF',
        surfaceBorder: '#D7E2EC',
        title: '#102336',
        body: '#3C546B',
        muted: '#667E94',
        accent: '#D47B2C',
        accentSoft: '#FBF1E6',
        sea: '#2684A6',
        seaDeep: '#B9D9EA',
        seaMid: '#CFE6F2',
        seaWave: '#4A9EBF',
        islandTop: '#5FA69C',
        islandLeft: '#417B79',
        islandRight: '#2F6063',
        rock: '#7B96AA',
        rockDark: '#5A758A',
        towerWhite: '#FFFFFF',
        towerShade: '#D5E2EE',
        towerRed: '#D95D48',
        houseWall: '#FFFFFF',
        houseSide: '#C8D8E6',
        houseRoof: '#355470',
        windowLit: '#F5B841'
      };

  // Sky palette adapts to real Xiamen phase while preserving crisp legibility in dark/light themes
  const skyByPhase = isDark
    ? {
        dawn: ['#101E34', '#263956', '#7A5448', '#D9884A'],
        day: ['#0F243A', '#1B3F5E', '#2A6385', '#5AA3C2'],
        dusk: ['#141B33', '#362D52', '#824D58', '#DE864E'],
        night: ['#09121E', '#0E1F33', '#16304B', '#204263']
      }
    : {
        dawn: ['#B9D0E4', '#D7D5DC', '#F1CCA8', '#F8DFB8'],
        day: ['#B7D9EE', '#D1E8F6', '#E5F2FA', '#F2F8FC'],
        dusk: ['#BCC4DE', '#DFC1C7', '#F2C19E', '#F8D6AD'],
        night: ['#1B2E45', '#26415E', '#33577A', '#466E94']
      };

  const sky = skyByPhase[phase] || skyByPhase.dawn;
  const sunY = phase === 'dawn' ? 168 : phase === 'dusk' ? 172 : phase === 'day' ? 86 : 92;
  const sunX = phase === 'dusk' ? 686 : 756;
  const isNight = phase === 'night';

  return { ...base, sky, sunX, sunY, isNight, isDark };
}

function renderDawnIslandSvg(mode, xmTime, weather, stats) {
  const p = getThemePalette(mode, xmTime.phase);
  const titleText = escapeXml(config.displayName);
  const tagText = escapeXml(config.tagline);
  const roleText = escapeXml(config.role);
  const bioLine = escapeXml(truncate(config.bio, 54));
  const weatherPill = escapeXml(`${config.location.name} · ${weather.temp}°C ${weather.label}`);
  const coordText = escapeXml(`${config.location.coordLabel} · ${xmTime.phaseLabel}`);

  const featuredTotal = stats.repos.reduce((acc, r) => acc + Number(r.stars || 0), 0);
  const featuredStarsLabel = formatNumber(featuredTotal);
  const jsRevRepo = stats.repos.find((r) => /jsreverse/i.test(r.title));
  const jsRevLabel = formatNumber(jsRevRepo?.stars ?? 338);
  const repoCountLabel = formatNumber(stats.publicRepos);

  const starsLayer = p.isNight
    ? `
      <g opacity="0.88">
        <circle cx="486" cy="46" r="1.4" fill="#F8FAFC" class="twinkle-a"/>
        <circle cx="534" cy="34" r="1.1" fill="#E2E8F0" class="twinkle-b"/>
        <circle cx="592" cy="52" r="1.6" fill="#FDE68A" class="twinkle-a"/>
        <circle cx="645" cy="38" r="1.2" fill="#F8FAFC" class="twinkle-b"/>
        <circle cx="712" cy="48" r="1.5" fill="#F8FAFC" class="twinkle-a"/>
        <circle cx="808" cy="42" r="1.3" fill="#FDE68A" class="twinkle-b"/>
        <circle cx="842" cy="78" r="1.1" fill="#E2E8F0" class="twinkle-a"/>
      </g>`
    : '';

  const celestialLayer = p.isNight
    ? `
      <g transform="translate(${p.sunX}, ${p.sunY})">
        <circle r="28" fill="#FDE68A" opacity="0.14" class="sun-pulse"/>
        <path d="M 6 -16 A 16 16 0 1 0 18 10 A 13 13 0 1 1 6 -16 Z" fill="#F8E7A2"/>
      </g>`
    : `
      <g transform="translate(${p.sunX}, ${p.sunY})">
        <circle r="44" fill="#F6B96E" opacity="0.16" class="sun-pulse"/>
        <circle r="29" fill="#F8C87A" opacity="0.28"/>
        <circle r="17" fill="#FFF1C9"/>
      </g>`;

  const weatherOverlay =
    weather.kind === 'rain'
      ? `
      <g stroke="${p.isDark || p.isNight ? '#93C5FD' : '#4E82A8'}" stroke-width="1.2" stroke-linecap="round" opacity="0.52" class="rain-fall">
        <line x1="490" y1="54" x2="480" y2="80"/>
        <line x1="548" y1="42" x2="538" y2="68"/>
        <line x1="604" y1="64" x2="594" y2="90"/>
        <line x1="668" y1="48" x2="658" y2="74"/>
        <line x1="726" y1="60" x2="716" y2="86"/>
        <line x1="792" y1="46" x2="782" y2="72"/>
        <line x1="836" y1="74" x2="826" y2="100"/>
      </g>`
      : weather.kind === 'mist'
      ? `
      <g opacity="${p.isDark ? '0.22' : '0.38'}" class="cloud-drift">
        <rect x="470" y="194" width="160" height="10" rx="5" fill="#E6F1F8"/>
        <rect x="650" y="182" width="190" height="12" rx="6" fill="#E6F1F8"/>
      </g>`
      : `
      <g opacity="${p.isDark || p.isNight ? '0.26' : '0.68'}" class="cloud-drift">
        <path d="M510 74 h38 a10 10 0 0 0 0-20 a14 14 0 0 0-27-3 a9 9 0 0 0-11 23 z" fill="#FFFFFF"/>
        <path d="M776 62 h28 a8 8 0 0 0 0-15 a11 11 0 0 0-21-2 a7 7 0 0 0-7 17 z" fill="#FFFFFF" opacity="0.82"/>
      </g>`;

  const beamOpacity = p.isNight || xmTime.phase === 'dawn' || xmTime.phase === 'dusk' ? '0.28' : '0.12';
  const windowFill = p.isNight || xmTime.phase === 'dawn' || xmTime.phase === 'dusk' ? p.windowLit : p.sea;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="320" viewBox="0 0 900 320" role="img" aria-label="Dylan — Ever Dawn Xiamen Island">
  <defs>
    <linearGradient id="cardBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${p.cardBg}"/>
      <stop offset="100%" stop-color="${p.cardBg2}"/>
    </linearGradient>
    <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${p.sky[0]}"/>
      <stop offset="46%" stop-color="${p.sky[1]}"/>
      <stop offset="80%" stop-color="${p.sky[2]}"/>
      <stop offset="100%" stop-color="${p.sky[3]}"/>
    </linearGradient>
    <linearGradient id="seaGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${p.seaMid}"/>
      <stop offset="100%" stop-color="${p.seaDeep}"/>
    </linearGradient>
    <linearGradient id="beamGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#FFE4A3" stop-opacity="0.9"/>
      <stop offset="100%" stop-color="#FFE4A3" stop-opacity="0"/>
    </linearGradient>
    <clipPath id="sceneClip">
      <rect x="430" y="16" width="454" height="288" rx="14"/>
    </clipPath>
    <style>
      .sans { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Helvetica Neue", Arial, sans-serif; }
      .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
      @keyframes waveA {
        0%, 100% { transform: translateX(0px); }
        50% { transform: translateX(12px); }
      }
      @keyframes waveB {
        0%, 100% { transform: translateX(0px); }
        50% { transform: translateX(-10px); }
      }
      @keyframes cloudDrift {
        0%, 100% { transform: translateX(0px); }
        50% { transform: translateX(16px); }
      }
      @keyframes sunPulse {
        0%, 100% { transform: scale(1); opacity: 0.16; }
        50% { transform: scale(1.12); opacity: 0.28; }
      }
      @keyframes beamSweep {
        0%, 100% { opacity: ${beamOpacity}; }
        50% { opacity: 0.05; }
      }
      @keyframes gullFly {
        0%, 100% { transform: translate(0px, 0px); }
        50% { transform: translate(14px, -4px); }
      }
      @keyframes twinkle {
        0%, 100% { opacity: 0.85; }
        50% { opacity: 0.3; }
      }
      @keyframes rainDrop {
        0%, 100% { transform: translate(0px, 0px); }
        50% { transform: translate(-4px, 10px); }
      }
      .wave-a { animation: waveA 6.5s ease-in-out infinite; }
      .wave-b { animation: waveB 8s ease-in-out infinite; }
      .cloud-drift { animation: cloudDrift 11s ease-in-out infinite; }
      .sun-pulse { transform-box: fill-box; transform-origin: center; animation: sunPulse 5.2s ease-in-out infinite; }
      .beam { animation: beamSweep 4.8s ease-in-out infinite; }
      .gull { animation: gullFly 7.5s ease-in-out infinite; }
      .twinkle-a { animation: twinkle 3.6s ease-in-out infinite; }
      .twinkle-b { animation: twinkle 4.8s ease-in-out infinite; }
      .rain-fall { animation: rainDrop 1.4s linear infinite; }
      @media (prefers-reduced-motion: reduce) {
        .wave-a, .wave-b, .cloud-drift, .sun-pulse, .beam, .gull, .twinkle-a, .twinkle-b, .rain-fall { animation: none; }
      }
    </style>
  </defs>

  <!-- Card frame (solid background + hairline border prevents light/dark mismatch) -->
  <rect x="1" y="1" width="898" height="318" rx="18" fill="url(#cardBg)" stroke="${p.cardBorder}" stroke-width="1.2"/>

  <!-- Left editorial column -->
  <g transform="translate(34, 34)">
    <!-- Weather & location pill -->
    <rect x="0" y="0" width="256" height="26" rx="13" fill="${p.surface}" stroke="${p.surfaceBorder}" stroke-width="1"/>
    <circle cx="15" cy="13" r="4" fill="${p.accent}"/>
    <text x="27" y="17" class="mono" font-size="11" font-weight="600" fill="${p.body}">${weatherPill}</text>

    <!-- Main identity -->
    <text x="0" y="70" class="sans" font-size="34" font-weight="700" letter-spacing="-0.6" fill="${p.title}">${titleText}</text>
    <text x="108" y="68" class="mono" font-size="13" font-weight="500" fill="${p.accent}">@downdawn</text>

    <text x="0" y="96" class="sans" font-size="14" font-weight="600" fill="${p.accent}">${tagText}</text>
    <text x="0" y="122" class="sans" font-size="13" fill="${p.body}">${roleText}</text>
    <text x="0" y="142" class="sans" font-size="12" fill="${p.muted}">${bioLine}</text>

    <!-- 3 real metric blocks -->
    <g transform="translate(0, 168)">
      <rect x="0" y="0" width="122" height="54" rx="10" fill="${p.surface}" stroke="${p.surfaceBorder}" stroke-width="1"/>
      <text x="12" y="23" class="mono" font-size="17" font-weight="700" fill="${p.accent}">${featuredStarsLabel}+</text>
      <text x="12" y="41" class="sans" font-size="11" fill="${p.muted}">Featured Stars</text>

      <rect x="132" y="0" width="114" height="54" rx="10" fill="${p.surface}" stroke="${p.surfaceBorder}" stroke-width="1"/>
      <text x="144" y="23" class="mono" font-size="17" font-weight="700" fill="${p.title}">${jsRevLabel}+</text>
      <text x="144" y="41" class="sans" font-size="11" fill="${p.muted}">JSreverse ★</text>

      <rect x="256" y="0" width="114" height="54" rx="10" fill="${p.surface}" stroke="${p.surfaceBorder}" stroke-width="1"/>
      <text x="268" y="23" class="mono" font-size="17" font-weight="700" fill="${p.title}">${repoCountLabel}</text>
      <text x="268" y="41" class="sans" font-size="11" fill="${p.muted}">Public Repos</text>
    </g>

    <!-- Interactive callout footer -->
    <text x="0" y="252" class="mono" font-size="11" fill="${p.muted}">${coordText}</text>
  </g>

  <!-- Right scene: Isometric Xiamen Dawn Island -->
  <g clip-path="url(#sceneClip)">
    <!-- Sky -->
    <rect x="430" y="16" width="454" height="196" fill="url(#skyGrad)"/>
    ${starsLayer}
    ${celestialLayer}
    ${weatherOverlay}

    <!-- Distant pelican silhouette gliding toward dawn -->
    <g transform="translate(524, 96)">
      <g class="gull">
        <path d="M0 4 Q7 -3 14 2 Q21 -3 28 3" fill="none" stroke="${p.isDark || p.isNight ? '#DCE8F5' : '#3E5E7A'}" stroke-width="1.6" stroke-linecap="round"/>
        <path d="M27 3 L34 4 L28 6 Z" fill="${p.accent}"/>
      </g>
    </g>

    <!-- Sea -->
    <rect x="430" y="200" width="454" height="104" fill="url(#seaGrad)"/>
    <!-- Dawn reflection shimmer on water -->
    <g opacity="0.34">
      <rect x="720" y="208" width="74" height="3" rx="1.5" fill="#FDE68A" class="wave-a"/>
      <rect x="734" y="217" width="48" height="2.5" rx="1.2" fill="#FDE68A" class="wave-b"/>
      <rect x="742" y="226" width="32" height="2" rx="1" fill="#FDE68A" class="wave-a"/>
    </g>

    <!-- Subtle ocean waves -->
    <g stroke="${p.seaWave}" stroke-width="1.5" stroke-linecap="round" opacity="0.45">
      <line x1="452" y1="226" x2="508" y2="226" class="wave-a"/>
      <line x1="478" y1="258" x2="536" y2="258" class="wave-b"/>
      <line x1="774" y1="254" x2="848" y2="254" class="wave-a"/>
      <line x1="736" y1="280" x2="804" y2="280" class="wave-b"/>
    </g>

    <!-- Isometric Island Base -->
    <g transform="translate(652, 224)">
      <!-- Water shadow ring -->
      <polygon points="0,-46 132,12 0,68 -132,12" fill="#081624" opacity="0.22"/>
      <!-- Island cliff left & right faces -->
      <polygon points="-122,4 0,58 0,74 -122,20" fill="${p.islandLeft}"/>
      <polygon points="122,4 0,58 0,74 122,20" fill="${p.islandRight}"/>
      <!-- Island top terrace -->
      <polygon points="0,-52 122,4 0,58 -122,4" fill="${p.islandTop}"/>
      <!-- Subtle terrace highlight -->
      <polygon points="0,-48 112,4 0,52 -112,4" fill="#FFFFFF" opacity="0.06"/>

      <!-- Secondary rock outcrop (left reef) -->
      <polygon points="-98,10 -70,-2 -46,10 -70,22" fill="${p.rock}"/>
      <polygon points="-98,10 -70,22 -70,32 -98,20" fill="${p.rockDark}"/>
      <polygon points="-46,10 -70,22 -70,32 -46,20" fill="${p.islandRight}"/>

      <!-- Lighthouse on right ridge -->
      <g transform="translate(44, -22)">
        <!-- Rotating warm light beam -->
        <polygon points="0,-54 156,-92 156,-34" fill="url(#beamGrad)" class="beam"/>
        <!-- Base plinth -->
        <polygon points="0,-8 18,0 0,8 -18,0" fill="${p.rock}"/>
        <polygon points="-18,0 0,8 0,15 -18,7" fill="${p.rockDark}"/>
        <polygon points="18,0 0,8 0,15 18,7" fill="${p.islandRight}"/>
        <!-- Tower body -->
        <polygon points="-11,0 11,0 8,-46 -8,-46" fill="${p.towerWhite}"/>
        <polygon points="0,0 11,0 8,-46 0,-46" fill="${p.towerShade}"/>
        <!-- Red coastal stripes -->
        <polygon points="-9.8,-14 9.8,-14 9.1,-24 -9.1,-24" fill="${p.towerRed}"/>
        <polygon points="-8.5,-34 8.5,-34 8.1,-42 -8.1,-42" fill="${p.towerRed}"/>
        <!-- Lantern room -->
        <rect x="-7" y="-56" width="14" height="10" rx="1.5" fill="#FDE68A"/>
        <polygon points="-10,-56 10,-56 0,-66" fill="${p.towerRed}"/>
      </g>

      <!-- Minimalist coastal developer studio house -->
      <g transform="translate(-26, -6)">
        <!-- Left wall -->
        <polygon points="-32,0 0,14 0,-18 -32,-32" fill="${p.houseWall}"/>
        <!-- Right shaded wall -->
        <polygon points="0,14 30,0 30,-32 0,-18" fill="${p.houseSide}"/>
        <!-- Sloped modern roof -->
        <polygon points="-36,-32 0,-16 34,-32 0,-46" fill="${p.houseRoof}"/>
        <!-- Warm glowing studio windows -->
        <polygon points="-24,-18 -10,-12 -10,-2 -24,-8" fill="${windowFill}"/>
        <polygon points="8,-10 22,-16 22,-6 8,0" fill="${windowFill}" opacity="0.88"/>
      </g>

      <!-- Coastal pines / stylized isometric trees -->
      <g transform="translate(-74, -22)">
        <rect x="-2" y="2" width="4" height="10" fill="#5C4033"/>
        <polygon points="0,-16 12,4 -12,4" fill="#2F7D6D"/>
        <polygon points="0,-16 12,4 0,4" fill="#236154"/>
      </g>
      <g transform="translate(82, 4)">
        <rect x="-1.5" y="2" width="3" height="8" fill="#5C4033"/>
        <polygon points="0,-12 9,3 -9,3" fill="#2F7D6D"/>
      </g>

      <!-- Coastal wooden pier & tiny sailboat for richer Xiamen harbor vibe -->
      <g transform="translate(86, 30)">
        <polygon points="0,0 32,14 26,18 -6,4" fill="#8D6A4E"/>
        <polygon points="0,4 26,18 26,22 0,8" fill="#5D4432"/>
        <!-- Tiny sailboat bobbing beside pier -->
        <g transform="translate(38, 12)">
          <path d="M-10,4 L10,4 L7,9 L-7,9 Z" fill="${p.towerWhite}"/>
          <polygon points="0,-10 0,3 9,3" fill="${p.accent}" opacity="0.92"/>
          <polygon points="-1,-7 -1,3 -7,3" fill="${p.towerShade}"/>
        </g>
      </g>

      <!-- Subtle Gojo-inspired white-haired chibi Easter egg resting on left reef -->
      <g transform="translate(-70, 2)">
        <!-- Body -->
        <rect x="-4" y="-6" width="8" height="10" rx="2.5" fill="#182232"/>
        <!-- Head -->
        <circle cx="0" cy="-11" r="5.2" fill="#FCE7C8"/>
        <!-- Black blindfold -->
        <rect x="-5.4" y="-12.5" width="10.8" height="3.2" rx="1" fill="#0B1220"/>
        <!-- Spiky silver-white hair -->
        <path d="M-6,-13 L-4,-20 L-1,-16 L1,-21 L3,-16 L6,-19 L5,-13 Z" fill="#F1F5F9"/>
      </g>
    </g>

    <!-- Subtle inner border for scene panel -->
    <rect x="430.5" y="16.5" width="453" height="287" rx="13.5" fill="none" stroke="${p.cardBorder}" stroke-width="1"/>
  </g>
</svg>`;
}

function renderRepoIcon(kind, accent, sea) {
  if (kind === 'mcp') {
    return `
      <rect x="0" y="0" width="34" height="34" rx="9" fill="${accent}" opacity="0.16"/>
      <circle cx="12" cy="17" r="3.5" fill="${accent}"/>
      <circle cx="23" cy="11" r="2.8" fill="${sea}"/>
      <circle cx="23" cy="23" r="2.8" fill="${sea}"/>
      <line x1="15" y1="15.5" x2="20.5" y2="12.5" stroke="${accent}" stroke-width="1.6"/>
      <line x1="15" y1="18.5" x2="20.5" y2="21.5" stroke="${accent}" stroke-width="1.6"/>`;
  }
  if (kind === 'bolt') {
    return `
      <rect x="0" y="0" width="34" height="34" rx="9" fill="${accent}" opacity="0.16"/>
      <polygon points="19,7 10,18 16,18 15,27 24,16 18,16" fill="${accent}"/>`;
  }
  if (kind === 'layers') {
    return `
      <rect x="0" y="0" width="34" height="34" rx="9" fill="${sea}" opacity="0.16"/>
      <polygon points="17,8 26,13 17,18 8,13" fill="${sea}"/>
      <polyline points="8,18 17,23 26,18" fill="none" stroke="${accent}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      <polyline points="8,22.5 17,27.5 26,22.5" fill="none" stroke="${sea}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.7"/>`;
  }
  return `
    <rect x="0" y="0" width="34" height="34" rx="9" fill="${sea}" opacity="0.16"/>
    <circle cx="17" cy="17" r="8" fill="none" stroke="${sea}" stroke-width="1.6"/>
    <circle cx="17" cy="17" r="3.2" fill="${accent}"/>
    <line x1="17" y1="9" x2="23" y2="13" stroke="${accent}" stroke-width="1.5" stroke-linecap="round"/>`;
}

function wrapTwoLines(text, maxChars) {
  const words = String(text).trim().split(/\s+/);
  let line1 = '';
  let idx = 0;
  while (idx < words.length) {
    const candidate = line1 ? `${line1} ${words[idx]}` : words[idx];
    if (candidate.length <= maxChars || !line1) {
      line1 = candidate;
      idx += 1;
    } else {
      break;
    }
  }
  const rest = words.slice(idx).join(' ');
  return [truncate(line1, maxChars), truncate(rest, maxChars)];
}

function renderProjectCardSvg(mode, repo) {
  const isDark = mode === 'dark';
  const bg = isDark ? '#0F2031' : '#FFFFFF';
  const border = isDark ? '#243B55' : '#D5E1EC';
  const title = isDark ? '#F2F6FA' : '#102336';
  const body = isDark ? '#A5B9CE' : '#4B637A';
  const muted = isDark ? '#7890A8' : '#6A8196';
  const pillBg = isDark ? '#182D44' : '#EDF4FA';
  const accent = isDark ? '#E8964A' : '#D47B2C';
  const sea = isDark ? '#4DB4D7' : '#2684A6';

  const [line1, line2] = wrapTwoLines(repo.summary, 52);
  const starStr = formatNumber(repo.stars);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="440" height="136" viewBox="0 0 440 136" role="img" aria-label="${escapeXml(repo.title)}">
  <defs>
    <style>
      .sans { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Helvetica Neue", Arial, sans-serif; }
      .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    </style>
  </defs>
  <rect x="1" y="1" width="438" height="134" rx="14" fill="${bg}" stroke="${border}" stroke-width="1.2"/>

  <!-- Header row -->
  <g transform="translate(18, 18)">
    ${renderRepoIcon(repo.icon, accent, sea)}
    <text x="46" y="15" class="sans" font-size="15.5" font-weight="700" fill="${title}">${escapeXml(truncate(repo.title, 26))}</text>
    <text x="46" y="31" class="mono" font-size="11" fill="${muted}">${escapeXml(repo.repo)}</text>

    <!-- Category pill -->
    <rect x="314" y="2" width="90" height="22" rx="11" fill="${pillBg}"/>
    <text x="359" y="16.5" text-anchor="middle" class="mono" font-size="10.5" font-weight="600" fill="${sea}">${escapeXml(repo.tag)}</text>
  </g>

  <!-- Description -->
  <text x="18" y="76" class="sans" font-size="12.5" fill="${body}">${escapeXml(line1)}</text>
  <text x="18" y="94" class="sans" font-size="12.5" fill="${body}">${escapeXml(line2)}</text>

  <!-- Footer stats -->
  <g transform="translate(18, 114)">
    <circle cx="5" cy="-4" r="4.5" fill="${escapeXml(repo.langColor)}"/>
    <text x="16" y="0" class="sans" font-size="11.5" font-weight="500" fill="${muted}">${escapeXml(repo.language)}</text>

    <g transform="translate(128, 0)">
      <path d="M5 -9.5 L6.6 -6.2 L10.2 -5.7 L7.6 -3.1 L8.2 0.5 L5 -1.2 L1.8 0.5 L2.4 -3.1 L-0.2 -5.7 L3.4 -6.2 Z" fill="${accent}"/>
      <text x="15" y="0" class="mono" font-size="12" font-weight="700" fill="${title}">${escapeXml(starStr)}</text>
    </g>

    <text x="404" y="0" text-anchor="end" class="sans" font-size="11.5" font-weight="600" fill="${accent}">Open repository</text>
  </g>
</svg>`;
}

function renderPortalBannerSvg(mode) {
  const isDark = mode === 'dark';
  const bg = isDark ? '#0E1F31' : '#F4F8FC';
  const bg2 = isDark ? '#172C42' : '#EBF3FA';
  const border = isDark ? '#294462' : '#CFE0EE';
  const title = isDark ? '#F3F7FB' : '#102336';
  const body = isDark ? '#ADC2D7' : '#455F78';
  const muted = isDark ? '#7B94AD' : '#657F96';
  const accent = isDark ? '#E8964A' : '#D47B2C';
  const sea = isDark ? '#4DB4D7' : '#2684A6';
  const btnText = '#FFFFFF';
  const stageBg = isDark ? '#0A1624' : '#13283D';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="138" viewBox="0 0 900 138" role="img" aria-label="Ever Dawn Interactive Lab — Code Oracle, 24h Island, Pelican Cycling">
  <defs>
    <linearGradient id="pBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${bg}"/>
      <stop offset="100%" stop-color="${bg2}"/>
    </linearGradient>
    <style>
      .sans { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Helvetica Neue", Arial, sans-serif; }
      .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
      @keyframes spin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
      }
      @keyframes ride {
        0%, 100% { transform: translateY(0px); }
        50% { transform: translateY(-2px); }
      }
      @keyframes dash {
        from { stroke-dashoffset: 0; }
        to { stroke-dashoffset: -24; }
      }
      .whl { transform-box: fill-box; transform-origin: center; animation: spin 1.6s linear infinite; }
      .rider { animation: ride 0.8s ease-in-out infinite; }
      .road { animation: dash 1s linear infinite; }
      @media (prefers-reduced-motion: reduce) {
        .whl, .rider, .road { animation: none; }
      }
    </style>
  </defs>

  <rect x="1" y="1" width="898" height="136" rx="16" fill="url(#pBg)" stroke="${border}" stroke-width="1.2"/>

  <!-- Mini dark stage: animated Pelican on a Bicycle -->
  <g transform="translate(20, 18)">
    <rect x="0" y="0" width="184" height="102" rx="12" fill="${stageBg}" stroke="${border}" stroke-width="1"/>
    <circle cx="152" cy="26" r="11" fill="#F8C87A" opacity="0.24"/>
    <circle cx="152" cy="26" r="6" fill="#FDE68A"/>
    <line x1="16" y1="86" x2="168" y2="86" stroke="#4DB4D7" stroke-width="1.5" stroke-dasharray="8 6" class="road" opacity="0.65"/>

    <g class="rider" transform="translate(10, 4)">
      <!-- Rear wheel -->
      <g class="whl">
        <circle cx="54" cy="68" r="13" fill="none" stroke="#4DB4D7" stroke-width="2"/>
        <line x1="54" y1="55" x2="54" y2="81" stroke="#7DD3FC" stroke-width="1"/>
        <line x1="41" y1="68" x2="67" y2="68" stroke="#7DD3FC" stroke-width="1"/>
      </g>
      <!-- Front wheel -->
      <g class="whl">
        <circle cx="106" cy="68" r="13" fill="none" stroke="#4DB4D7" stroke-width="2"/>
        <line x1="106" y1="55" x2="106" y2="81" stroke="#7DD3FC" stroke-width="1"/>
        <line x1="93" y1="68" x2="119" y2="68" stroke="#7DD3FC" stroke-width="1"/>
      </g>
      <!-- Frame -->
      <polyline points="54,68 75,51 99,51 106,68" fill="none" stroke="#E8964A" stroke-width="2.2" stroke-linejoin="round"/>
      <line x1="75" y1="51" x2="78" y2="68" stroke="#E8964A" stroke-width="2"/>
      <line x1="97" y1="44" x2="107" y2="42" stroke="#CBD5E1" stroke-width="2.2" stroke-linecap="round"/>
      <!-- Pelican -->
      <ellipse cx="71" cy="40" rx="13" ry="8.5" fill="#F8FAFC"/>
      <path d="M79,36 Q84,22 92,24" fill="none" stroke="#F8FAFC" stroke-width="5.5" stroke-linecap="round"/>
      <circle cx="92" cy="23" r="4.5" fill="#F8FAFC"/>
      <circle cx="93.5" cy="22.5" r="1.1" fill="#0F172A"/>
      <path d="M96,21 L120,24 L97,28 Z" fill="#F59E0B"/>
      <path d="M97,25 Q108,35 117,24 Z" fill="#E8964A"/>
      <path d="M74,40 Q88,39 99,43" fill="none" stroke="#CBD5E1" stroke-width="2.8" stroke-linecap="round"/>
    </g>
  </g>

  <!-- Copy block -->
  <g transform="translate(226, 28)">
    <text x="0" y="14" class="mono" font-size="11.5" font-weight="600" fill="${accent}">Ever Dawn Lab · downdawn.github.io</text>
    <text x="0" y="42" class="sans" font-size="19" font-weight="700" fill="${title}">GitHub Code Fortune &amp; Pelican Sprint</text>
    <text x="0" y="66" class="sans" font-size="12.5" fill="${body}">Turn any GitHub profile into an Eastern cyber hexagram card (HD PNG &amp; native SVG).</text>
    <text x="0" y="88" class="sans" font-size="12" fill="${muted}">Control 24h Xiamen Dawn Island · Play 60fps Pelican Cycling coastal runner.</text>
  </g>

  <!-- CTA button visual -->
  <g transform="translate(744, 48)">
    <rect x="0" y="0" width="134" height="42" rx="10" fill="${accent}"/>
    <text x="67" y="25.5" text-anchor="middle" class="sans" font-size="13.5" font-weight="700" fill="${btnText}">Launch Lab</text>
  </g>
</svg>`;
}

async function main() {
  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(distDir, { recursive: true });
  const xmTime = getXiamenTime();
  const [weather, stats] = await Promise.all([getWeather(xmTime), getGitHubStats()]);

  for (const mode of ['dark', 'light']) {
    fs.writeFileSync(
      path.join(distDir, `dawn-island-${mode}.svg`),
      renderDawnIslandSvg(mode, xmTime, weather, stats),
      'utf8'
    );
    stats.repos.forEach((repo, idx) => {
      fs.writeFileSync(
        path.join(distDir, `project-${idx + 1}-${mode}.svg`),
        renderProjectCardSvg(mode, repo),
        'utf8'
      );
    });
    fs.writeFileSync(
      path.join(distDir, `portal-${mode}.svg`),
      renderPortalBannerSvg(mode),
      'utf8'
    );
  }

  console.log(
    JSON.stringify(
      {
        status: 'ok',
        xiamenPhase: xmTime.phase,
        weather,
        stats: {
          publicRepos: stats.publicRepos,
          ownedStars: stats.ownedStars,
          featured: stats.repos.map((r) => ({ repo: r.repo, stars: r.stars }))
        },
        files: fs.readdirSync(distDir).sort()
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
