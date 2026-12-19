import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const catalogPath = path.join(root, 'src/data/games.ts');
const appPath = path.join(root, 'src/App.tsx');
const catalogSource = fs.readFileSync(catalogPath, 'utf8');
const appSource = fs.readFileSync(appPath, 'utf8');

const games = [...catalogSource.matchAll(
  /\{\s*id:\s*'([^']+)',\s*title:\s*'([^']+)'[\s\S]*?minPlayers:\s*(\d+),\s*maxPlayers:\s*(\d+),/g
)].map((match) => ({
  id: match[1],
  title: match[2],
  minPlayers: Number(match[3]),
  maxPlayers: Number(match[4]),
}));

const imports = new Map(
  [...appSource.matchAll(
    /import\s+\{\s*(\w+)\s*\}\s+from\s+['"]\.\/components\/games\/(\w+)['"]/g
  )].map((match) => [match[1], match[2]])
);

const routes = new Map(
  [...appSource.matchAll(/case\s+'([^']+)':\s*return\s+<(\w+)/g)]
    .map((match) => [match[1], match[2]])
);

const errors = [];
const ids = new Set();

if (games.length !== 70) {\n  errors.push(`Expected 70 catalog games, found ${games.length}.`);\n}

for (const game of games) {
  if (ids.has(game.id)) errors.push(`Duplicate game id: ${game.id}`);
  ids.add(game.id);

  if (game.minPlayers < 1 || game.maxPlayers > 4 || game.minPlayers > game.maxPlayers) {
    errors.push(`${game.title}: invalid player range ${game.minPlayers}-${game.maxPlayers}.`);
  }

  const component = routes.get(game.id);
  if (!component) {
    errors.push(`${game.title}: missing App.tsx game route.`);
    continue;
  }

  const sourceName = imports.get(component);
  if (!sourceName) {
    errors.push(`${game.title}: component ${component} is not imported from games/.`);
    continue;
  }

  const componentPath = path.join(root, 'src/components/games', `${sourceName}.tsx`);
  if (!fs.existsSync(componentPath)) {
    errors.push(`${game.title}: missing component file ${sourceName}.tsx.`);
    continue;
  }

  const componentSource = fs.readFileSync(componentPath, 'utf8');
  if (!componentSource.includes('playerCount')) {
    errors.push(`${game.title}: component does not read playerCount.`);
  }
  if (!componentSource.includes('onMatchComplete')) {
    errors.push(`${game.title}: component does not report match completion.`);
  }
}

for (const id of routes.keys()) {
  if (!ids.has(id)) errors.push(`App.tsx has an unregistered game route: ${id}`);
}

const twoPlayerGames = games.filter((game) => game.maxPlayers === 2);
console.log(`Validated ${games.length} catalog entries and ${routes.size} App routes.`);
console.log(`Two-player-limited games: ${twoPlayerGames.map((game) => game.title).join(', ') || 'none'}`);

if (errors.length) {
  console.error('\nGame catalog validation failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log('All game routes, component files, player-count props and match-result callbacks are present.');
