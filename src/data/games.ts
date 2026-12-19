export type PlayerCount = 1 | 2 | 3 | 4;

export type GameModeId = '1p' | '2p' | '3p' | '4p' | '2v2' | 'party';

export type GameCategory = 'All' | 'Arena' | 'Action' | 'Sports' | 'Puzzle';

export type CornerPosition = 'top-left' | 'bottom-left' | 'top-right' | 'bottom-right';

export interface PlayerSlot {
  id: 1 | 2 | 3 | 4;
  label: string;
  colorName: string;
  hex: string;
  glowRgba: string;
  metallicGradient: string;
  metallicRim: string;
  bgClass: string;
  borderClass: string;
  textClass: string;
  desktopKeys: string;
  triggerKeys: string[];
  touchZone: string;
  cornerPosition: CornerPosition;
}

export const PLAYER_SLOTS: PlayerSlot[] = [
  {
    id: 1,
    label: 'P1',
    colorName: 'Red',
    hex: '#FF3B5C',
    glowRgba: 'rgba(255, 59, 92, 0.48)',
    metallicGradient: 'linear-gradient(145deg, #ff5c7c, #d91b42 55%, #7a0820)',
    metallicRim: 'rgba(255, 255, 255, 0.45)',
    bgClass: 'bg-[#FF3B5C]',
    borderClass: 'border-[#FF3B5C]/50',
    textClass: 'text-[#FF6B84]',
    desktopKeys: 'W A S D + Space',
    triggerKeys: ['w', 'a', 's', 'd', ' '],
    touchZone: 'Bottom-Left',
    cornerPosition: 'bottom-left',
  },
  {
    id: 2,
    label: 'P2',
    colorName: 'Blue',
    hex: '#2D8CFF',
    glowRgba: 'rgba(45, 140, 255, 0.48)',
    metallicGradient: 'linear-gradient(145deg, #5caeff, #1967e6 55%, #092d73)',
    metallicRim: 'rgba(255, 255, 255, 0.45)',
    bgClass: 'bg-[#2D8CFF]',
    borderClass: 'border-[#2D8CFF]/50',
    textClass: 'text-[#60A5FA]',
    desktopKeys: 'Arrow Keys + Enter',
    triggerKeys: ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'enter'],
    touchZone: 'Bottom-Right',
    cornerPosition: 'bottom-right',
  },
  {
    id: 3,
    label: 'P3',
    colorName: 'Green',
    hex: '#22C55E',
    glowRgba: 'rgba(34, 197, 94, 0.48)',
    metallicGradient: 'linear-gradient(145deg, #4dff9b, #00b85c 55%, #00592c)',
    metallicRim: 'rgba(255, 255, 255, 0.45)',
    bgClass: 'bg-[#22C55E]',
    borderClass: 'border-[#22C55E]/50',
    textClass: 'text-[#4ADE80]',
    desktopKeys: 'I J K L + U',
    triggerKeys: ['i', 'j', 'k', 'l', 'u'],
    touchZone: 'Top-Left',
    cornerPosition: 'top-left',
  },
  {
    id: 4,
    label: 'P4',
    colorName: 'Yellow',
    hex: '#FACC15',
    glowRgba: 'rgba(250, 204, 21, 0.48)',
    metallicGradient: 'linear-gradient(145deg, #ffe359, #e09f00 55%, #734b00)',
    metallicRim: 'rgba(255, 255, 255, 0.45)',
    bgClass: 'bg-[#FACC15]',
    borderClass: 'border-[#FACC15]/50',
    textClass: 'text-[#FDE047]',
    desktopKeys: 'T F G H + R',
    triggerKeys: ['t', 'f', 'g', 'h', 'r'],
    touchZone: 'Top-Right',
    cornerPosition: 'top-right',
  },
];

export type GameId =
  | 'spinner-war'
  | 'paint-fight'
  | 'tug-of-war'
  | 'happy-hippos'
  | 'knife-hit'
  | 'tank-battle'
  | 'car-racing'
  | 'snakes-arena'
  | 'air-hockey'
  | 'archery-targets'
  | 'soccer-penalty'
  | 'memory-match'
  | '5-fruits'
  | 'reflex-race'
  | 'pinball-bumper-clash'
  | 'triple'
  | 'guess-the-person'
  | 'guess-the-animal'
  | 'golf'
  | 'throw'
  | 'oops'
  | 'find-match'
  | 'crash-it'
  | 'pizza-memory'
  | 'cup-pong'
  | 'wheelie'
  | 'animal-stack'
  | 'basketball-hoops'
  | 'gravity-run'
  | 'sea-battle'
  | 'darts'
  | 'wrestle'
  | 'broken-tiles'
  | 'ludo'
  | 'pool'
  | 'tic-tac-toe'
  | 'traffic-jam'
  | 'dots-and-boxes'
  | 'hot-potato'
  | 'fruit-duel'
  | 'whack-a-mole'
  | 'mini-golf'
  | 'star-catcher'
  | 'frogs-fight'
  | 'chess'
  | 'money-grabber'
  | 'laser-mirror-duel'
  | 'explosive-festival'
  | 'piranha-rush'
  | 'frozen-beaks'
  | 'yazy'
  | 'light-fingers'
  | 'happy-birds'
  | 'rat-race'
  | 'math-quiz'
  | 'lava-surfers'
  | 'ghost-busters-dash'
  | 'sky-gliders'
  | 'gem-miner-rush'
  | 'meteor-shield'
  | 'cannon-clash'
  | 'shadow-tag'
  | 'magma-sumo'
  | 'lava-bridge-blitz'
  | 'rocket-relay'
  | 'portal-panic'
  | 'crystal-heist'
  | 'skyhook-capture'
  | 'treasure-train'
  | 'reactor-defuse';

export interface PartyGame {
  id: GameId;
  title: string;
  category: Exclude<GameCategory, 'All'>;
  vibe: string;
  status: 'playable' | 'coming_soon';
  tagline: string;
  description: string;
  minPlayers: number;
  maxPlayers: number;
  accentHex: string;
  cardBgHex: string;
  controlsSummary: string;
}

export const GAMES_CATALOG: PartyGame[] = [
  // === 70 PLAYABLE GAMES ===
  {
    id: 'spinner-war',
    title: 'Spinner War',
    category: 'Arena',
    vibe: 'Arena Clash',
    status: 'playable',
    tagline: 'Knock rival tops off the volcanic stadium rim',
    description:
      'Charge your combat spinner, grab Turbo & Giant power cores, and send opponents flying out of the shrinking arena ring.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#FF3B5C',
    cardBgHex: '#250D1C',
    controlsSummary: 'Tap/Hold corner or Space to Spin Dash · Directional keys steer',
  },
  {
    id: 'paint-fight',
    title: 'Paint Fight',
    category: 'Action',
    vibe: 'Splash Chaos',
    status: 'playable',
    tagline: 'Cover the most arena turf in your player color',
    description:
      'Race across the grid laying wide paint trails and triggering splash bursts before the 30-second timer hits zero.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#38BDF8',
    cardBgHex: '#0F2233',
    controlsSummary: 'Drag corner pad or steer keys · Tap/Action key for Splash Burst',
  },
  {
    id: 'tug-of-war',
    title: 'Tug of War',
    category: 'Action',
    vibe: 'Fast Tap',
    status: 'playable',
    tagline: 'Rhythmic tap battle across the lava chasm',
    description:
      'Mash fast and catch Power Surges to drag rival teams past the glowing center line into the chasm.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#FB923C',
    cardBgHex: '#26140D',
    controlsSummary: 'Rapidly tap your corner or mash your action key',
  },
  {
    id: 'happy-hippos',
    title: 'Happy Hippos',
    category: 'Action',
    vibe: 'Button Mash',
    status: 'playable',
    tagline: 'Chomp golden star orbs & dodge red bombs',
    description:
      'Lunge into the center lagoon with snappy jaw bursts, snagging sparkling pearls and golden stars while dodging bombs.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#2DD4BF',
    cardBgHex: '#0B2526',
    controlsSummary: 'Tap corner or press action key to lunge and chomp',
  },
  {
    id: 'knife-hit',
    title: 'Knife Hit',
    category: 'Action',
    vibe: 'Aim & Reflex',
    status: 'playable',
    tagline: 'Pin steel blades into a spinning timber target',
    description:
      'Launch gleaming knives from your corner into a rotating wood-grain log. Slice bonus fruits & gems, and avoid clanging into rival blades!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#FBBF24',
    cardBgHex: '#26180B',
    controlsSummary: 'Tap corner or press action key to throw knife',
  },
  {
    id: 'tank-battle',
    title: 'Tank Battle',
    category: 'Arena',
    vibe: 'Ricochet Duel',
    status: 'playable',
    tagline: 'Bounce shells through armored bunker barricades',
    description:
      'Drive armored treaded tanks, aim your rotating turret, and ricochet glowing shells off reinforced arena barriers.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#F59E0B',
    cardBgHex: '#1F1B12',
    controlsSummary: 'Drag corner / steer keys · Tap FIRE or action key to shoot',
  },
  {
    id: 'car-racing',
    title: 'Car Racing',
    category: 'Sports',
    vibe: 'Turbo Drift',
    status: 'playable',
    tagline: 'Top-down sunset drift across tight apex kerbs',
    description:
      'Carve corners over red-and-white kerbs, hit neon boost pads, lay skid marks, and cross the checkered line first over 3 laps.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#F43F5E',
    cardBgHex: '#280E1E',
    controlsSummary: 'Steer Left/Right in corner or keys · Action key for Turbo Boost',
  },
  {
    id: 'snakes-arena',
    title: 'Snakes Arena',
    category: 'Arena',
    vibe: 'Survival Grid',
    status: 'playable',
    tagline: 'Grow long, eat glowing fruit, trap rivals',
    description:
      'Steer glossy segmented serpents across the jungle stone floor, snatch juicy fruits & starberries, and cut off opponents.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#4ADE80',
    cardBgHex: '#0B2418',
    controlsSummary: 'Corner stick / directional keys + Boost button',
  },
  {
    id: 'air-hockey',
    title: 'Air Hockey',
    category: 'Sports',
    vibe: 'Electric Ice',
    status: 'playable',
    tagline: 'High-speed puck rebounds & glowing crease blasts',
    description:
      'Defend your glowing goal crease with beveled 3D mallets and slam ricochet shots across an electric ice rink.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#22D3EE',
    cardBgHex: '#072235',
    controlsSummary: 'Drag circular corner pad or directional keys + Dash',
  },
  {
    id: 'archery-targets',
    title: 'Archery',
    category: 'Sports',
    vibe: 'Sunlit Range',
    status: 'playable',
    tagline: 'Draw recurve bows, read crosswinds & hit bullseyes',
    description:
      'Pull back taut bowstrings and loose feathered arrows onto moving straw targets and golden bonus apples.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#38BDF8',
    cardBgHex: '#0D2438',
    controlsSummary: 'Hold circular corner button or action key to draw & release',
  },
  {
    id: 'soccer-penalty',
    title: 'Soccer Penalty',
    category: 'Sports',
    vibe: 'Stadium Turf',
    status: 'playable',
    tagline: 'Curve top-corner strikes past the diving keeper',
    description:
      'Time your aiming sweep on floodlit stadium turf, curve shots around the diving goalkeeper, and ripple the net!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#22C55E',
    cardBgHex: '#0A2918',
    controlsSummary: 'Hold to lock shot aim & power, release to kick · Defenders dive keeper',
  },
  {
    id: 'memory-match',
    title: 'Memory',
    category: 'Puzzle',
    vibe: 'Crystal Flip',
    status: 'playable',
    tagline: 'Flip faceted crystal tiles & chain gem matches',
    description:
      'Uncover glowing jewel pairs across a 3D-flipping crystal board faster than rival players or smart AI.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#E879F9',
    cardBgHex: '#25103B',
    controlsSummary: 'Tap cards directly or use corner pad + keys to flip pairs',
  },

  {
    id: '5-fruits',
    title: '5 Fruits',
    category: 'Puzzle',
    vibe: 'Orchard Blitz',
    status: 'playable',
    tagline: 'Slice spinning 3D fruits & build 5-fruit smoothie combos',
    description: 'Aim across the spinning orchard platter, dodge spiky bombs, and collect 5 distinct fruits for massive bonuses.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#FB7185',
    cardBgHex: '#28101C',
    controlsSummary: 'Drag corner pad or A/D to aim · Tap / Space to slice fruits',
  },
  {
    id: 'reflex-race',
    title: 'Reflex Race',
    category: 'Sports',
    vibe: 'Split-Second',
    status: 'playable',
    tagline: 'React to the green light & surge your aero-sprinter!',
    description: 'Hold steady at the starting gantry—fire on the emerald GO flash without jumping the gun!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#38BDF8',
    cardBgHex: '#0E1F36',
    controlsSummary: 'Wait for GREEN light, then tap corner / Space rapidly to surge',
  },
  {
    id: 'pinball-bumper-clash',
    title: 'Pinball Bumper Clash',
    category: 'Action',
    vibe: 'Flipper Blitz',
    status: 'playable',
    tagline: 'Snap sculpted flippers & blast pinballs across neon spring bumpers',
    description: 'Defend your corner flipper bay, smash glowing bumpers & green target rings, and survive 12s Multiball Fever!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#A855F7',
    cardBgHex: '#1C0E34',
    controlsSummary: 'Tap corner / Space / Enter to snap flippers & launch shots into bumpers',
  },
  {
    id: 'triple',
    title: 'Triple',
    category: 'Puzzle',
    vibe: 'Relic Blitz',
    status: 'playable',
    tagline: 'Claim sets of three glowing relics faster than rivals',
    description: 'Race across a faceted obsidian jewel board to lock matching relic triples before the 45s clock runs out.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#C084FC',
    cardBgHex: '#1F1033',
    controlsSummary: 'Tap tiles or drag corner cursor + press to claim 3 matching relics',
  },

  {
    id: 'guess-the-person',
    title: 'Guess The Person',
    category: 'Puzzle',
    vibe: 'Clue Hunt',
    status: 'playable',
    tagline: 'Buzz in first & pinpoint the mystery suspect portrait',
    description: 'Read progressive dossier clues and tap the matching illustrated character card faster than rivals.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#F472B6',
    cardBgHex: '#2A1026',
    controlsSummary: 'Press corner buzzer or Space/Enter, then pick the matching suspect card',
  },
  {
    id: 'guess-the-animal',
    title: 'Guess The Animal',
    category: 'Puzzle',
    vibe: 'Safari Trivia',
    status: 'playable',
    tagline: 'Reveal hidden wildlife behind peeling canopy tiles',
    description: 'Watch habitat clues & tiles uncover bit by bit, buzz in early, and claim the matching animal card.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#4ADE80',
    cardBgHex: '#0D2618',
    controlsSummary: 'Buzz in with corner pad / Space, then pick the matching wildlife card',
  },
  {
    id: 'golf',
    title: 'Golf',
    category: 'Sports',
    vibe: 'Precision Shot',
    status: 'playable',
    tagline: 'Bank off walls, dodge bunkers & sink 3 scenic holes',
    description: 'Steer your putt angle and charge power across fairways, water lagoons, and wind-swept greens.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#22C55E',
    cardBgHex: '#0A2516',
    controlsSummary: 'Drag corner pad or canvas ball to aim & release to putt',
  },
  {
    id: 'throw',
    title: 'Throw',
    category: 'Action',
    vibe: 'Target Toss',
    status: 'playable',
    tagline: 'Hurl spinning aero-discs onto moving bullseye targets',
    description: 'Time your charge & aim angle across moving target rails for +7 golden rings while dodging decoys.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#FB923C',
    cardBgHex: '#26140A',
    controlsSummary: 'Drag pad to steer aim, hold & release to throw spinning discs',
  },

  {
    id: 'oops',
    title: 'Oops',
    category: 'Action',
    vibe: 'Trap Dodge',
    status: 'playable',
    tagline: 'Survive collapsing terrazzo plates & grab golden crowns',
    description: 'Leap across crumbling sky tiles, grab golden crowns, and bump rivals into the clouds!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#EF4444',
    cardBgHex: '#280D12',
    controlsSummary: 'Steer corner stick / keys · Tap HOP to leap gaps & bump rivals',
  },
  {
    id: 'find-match',
    title: 'Find Match',
    category: 'Puzzle',
    vibe: 'Eagle Eye',
    status: 'playable',
    tagline: 'Spot the single matching charm across two showcase discs',
    description: 'Two crowded charm decks share exactly one match—buzz in and tap it before anyone else!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#2DD4BF',
    cardBgHex: '#0B2324',
    controlsSummary: 'Buzz with corner button / Space, then tap the matching charm (or keys 1–6)',
  },
  {
    id: 'crash-it',
    title: 'Crash It',
    category: 'Arena',
    vibe: 'Demolition',
    status: 'playable',
    tagline: 'Smash rival bumper pods with Nitro RAM bursts',
    description: 'Ram sideways into opponents to shatter shields, bounce off spring pillars, and rule the pit!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#F97316',
    cardBgHex: '#27130A',
    controlsSummary: 'Steer corner stick / keys · Hit RAM button for Nitro Smash',
  },
  {
    id: 'pizza-memory',
    title: 'Pizza Memory',
    category: 'Puzzle',
    vibe: 'Order Rush',
    status: 'playable',
    tagline: 'Memorize sizzling orders & serve exact pizza slices fast',
    description: 'Flash-memorize customer pizza tickets and serve the matching specialty slices in exact order!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#F59E0B',
    cardBgHex: '#28180A',
    controlsSummary: '1P: Tap slices or keys 1–6 · 2–4P: Drag corner pad & tap to serve',
  },

  {
    id: 'cup-pong',
    title: 'Cup Pong',
    category: 'Sports',
    vibe: 'Arc Shot',
    status: 'playable',
    tagline: 'Sink curved ping-pong arcs & trick bounces into shaded cups',
    description:
      'Aim across the tournament oak-and-crimson pong table, charge your arc height, and splash rival cup pyramids with direct lobs or +2 bounce shots!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#FF3B5C',
    cardBgHex: '#260D1A',
    controlsSummary: 'Drag pad or A/D to aim · Hold & release corner / Space to shoot arc',
  },
  {
    id: 'wheelie',
    title: 'Wheelie',
    category: 'Sports',
    vibe: 'Balance Stunt',
    status: 'playable',
    tagline: 'Balance sky-high stunt wheelies down a sunset coastal overpass',
    description:
      'Feather throttle and lean balance to hold your front wheel in the golden sweet-spot arc, hit nitro ramps, and rack up distance without flipping!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#38BDF8',
    cardBgHex: '#0D1E32',
    controlsSummary: 'Hold corner / Space to throttle up · Feather & lean left/right to balance',
  },
  {
    id: 'animal-stack',
    title: 'Animal Stack',
    category: 'Action',
    vibe: 'Tower Drop',
    status: 'playable',
    tagline: 'Drop expressive critters onto swaying bamboo canopy towers',
    description:
      'Time swinging crane drops to stack pandas, foxes, frogs, lions & elephants sky-high with golden perfect combos without toppling!',
    minPlayers: 1,
    maxPlayers: 2,
    accentHex: '#FBBF24',
    cardBgHex: '#241A09',
    controlsSummary: 'Tap corner or press action key to drop critter cleanly onto the stack',
  },
  {
    id: 'basketball-hoops',
    title: 'Basketball Hoops',
    category: 'Sports',
    vibe: 'Swish Streak',
    status: 'playable',
    tagline: 'Drain swishes & bank shots on a rippling championship hoop',
    description:
      'Aim your shot arc, release at peak power for clean swishes and flaming moneyball streaks before the buzzer sounds!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#FB923C',
    cardBgHex: '#29130B',
    controlsSummary: 'Drag pad / keys to aim angle · Hold & release corner / Space to shoot',
  },

  {
    id: 'gravity-run',
    title: 'Gravity Run',
    category: 'Action',
    vibe: 'Flip Runner',
    status: 'playable',
    tagline: 'Invert gravity through plasma hazards & golden warp orbs',
    description:
      'Snap-flip floor to ceiling with jet-boot bursts, dodge crystal & laser hazards, and chain overdrive orbs in the final 10 seconds!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#A855F7',
    cardBgHex: '#1C0E32',
    controlsSummary: 'Tap corner or Space / W / ↑ to flip gravity mid-run',
  },
  {
    id: 'sea-battle',
    title: 'Sea Battle',
    category: 'Puzzle',
    vibe: 'Naval Tactics',
    status: 'playable',
    tagline: 'Command armored cruisers & sink rival fleets across rolling waves',
    description:
      'Steer aim across twilight waters, time broadside salvo arcs, hit supply buoys, and unleash double-damage storms in the final 10 seconds!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#0EA5E9',
    cardBgHex: '#091E30',
    controlsSummary: 'Drag pad or keys to aim cannon · Hold & release corner / Space to fire',
  },
  {
    id: 'darts',
    title: 'Darts',
    category: 'Sports',
    vibe: 'Bullseye 301',
    status: 'playable',
    tagline: 'Pin feathered tungsten darts into Triple-20 & Bullseyes',
    description:
      'Guide your swaying reticle across a regulation bristle board, release for pinpoint throws, and chain clutch double-up streaks!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#22C55E',
    cardBgHex: '#0B2316',
    controlsSummary: 'Drag pad / keys to nudge aim · Tap or Hold & release corner / Space to throw',
  },
  {
    id: 'wrestle',
    title: 'Wrestle',
    category: 'Arena',
    vibe: 'Ring Slam',
    status: 'playable',
    tagline: 'Power-slam rivals over elastic ropes & snag the title belt',
    description:
      'Steer across the floodlit wrestling mat, lunge into shockwave slams, pull off dramatic rope saves, and toss rivals out!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#F43F5E',
    cardBgHex: '#290D18',
    controlsSummary: 'Drag pad / steer keys to move · Tap corner / Space for Power Lunge',
  },

  {
    id: 'broken-tiles',
    title: 'Broken Tiles',
    category: 'Arena',
    vibe: 'Hex Survival',
    status: 'playable',
    tagline: 'Hop shattering crystal hexes & snatch risky Sky Gems',
    description:
      'Every stepped crystal hex cracks and plunges into the abyss—dash across gaps, bump rivals, and survive the collapse frenzy!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#22D3EE',
    cardBgHex: '#0B202E',
    controlsSummary: 'Drag pad / steer keys to move · Tap corner / Space to Dash-Leap gaps',
  },
  {
    id: 'ludo',
    title: 'Ludo',
    category: 'Puzzle',
    vibe: 'Classic Board',
    status: 'playable',
    tagline: 'Roll 3D dice, race sculpted crowns home & bump rivals',
    description:
      'Fast-paced 4-quadrant Ludo with sculpted crown pawns, safe star havens, capture bonus rolls, and golden crown finishes!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#FACC15',
    cardBgHex: '#231A0A',
    controlsSummary: 'Tap corner / Space on your turn to roll dice & advance sculpted pawns',
  },
  {
    id: 'pool',
    title: 'Pool',
    category: 'Sports',
    vibe: '8-Ball Clash',
    status: 'playable',
    tagline: 'Aim maple cue bank shots & pocket glossy billiard balls',
    description:
      'Line up cushion angles on emerald tournament baize felt, charge cue power, and sink glossy solids & the golden 8-ball!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#10B981',
    cardBgHex: '#09241B',
    controlsSummary: 'Drag pad / keys to aim cue · Hold & release corner / Space to shoot',
  },
  {
    id: 'tic-tac-toe',
    title: 'Tic Tac Toe',
    category: 'Puzzle',
    vibe: 'Speed X & O',
    status: 'playable',
    tagline: 'Blitz 3-in-a-row duels with shifting 3-piece sudden death',
    description:
      'Place glowing sculpted emblems on a tactile slate-and-brass board—oldest piece shifts after 3 so every round ends in victory!',
    minPlayers: 1,
    maxPlayers: 2,
    accentHex: '#60A5FA',
    cardBgHex: '#0E1C36',
    controlsSummary: 'Steer cursor or tap board · Press corner / Space to place emblem',
  },

  {
    id: 'traffic-jam',
    title: 'Traffic Jam',
    category: 'Puzzle',
    vibe: 'Grid Escape',
    status: 'playable',
    tagline: 'Slide shaded city cruisers to clear the glowing exit ramp',
    description:
      'Unblock the twilight intersection by sliding sedans, buses & vans—rocket the Hero Sports Car out the exit gate!',
    minPlayers: 1,
    maxPlayers: 2,
    accentHex: '#FB7185',
    cardBgHex: '#27101A',
    controlsSummary: 'Select & slide vehicles along lanes · Click/drag or corner pad + keys',
  },
  {
    id: 'dots-and-boxes',
    title: 'Dots and Boxes',
    category: 'Puzzle',
    vibe: 'Territory Grid',
    status: 'playable',
    tagline: 'Connect glowing brass pegs & chain huge territory captures',
    description:
      'Claim stained-glass territories by closing the 4th wall—chain double & triple box combos for bonus turns!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#A78BFA',
    cardBgHex: '#1C1334',
    controlsSummary: 'Tap edge between pegs or steer cursor & press corner / Space',
  },
  {
    id: 'hot-potato',
    title: 'Hot Potato',
    category: 'Action',
    vibe: 'Pass Bomb',
    status: 'playable',
    tagline: 'Pass the sizzling molten core before its fuse detonates!',
    description:
      'Dash across the volcanic foundry arena, tag rivals to pass the overheating core, and survive the blast countdown!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#F97316',
    cardBgHex: '#291409',
    controlsSummary: 'Drag pad / steer keys to sprint · Tap corner / Space for Speed Dash',
  },
  {
    id: 'fruit-duel',
    title: 'Fruit Duel',
    category: 'Action',
    vibe: 'Blade Slice',
    status: 'playable',
    tagline: 'Slash glossy fruits in mid-air & dodge spiked bombs',
    description:
      'Sweep your dojo blade crest across flying melons, pineapples & starfruits for juicy combo chains while dodging iron bombs!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#4ADE80',
    cardBgHex: '#0C2516',
    controlsSummary: 'Steer blade / drag pad & tap corner / Space (or swipe canvas) to Slash!',
  },

  {
    id: 'whack-a-mole',
    title: 'Whack A Mole',
    category: 'Action',
    vibe: 'Meadow Bonk',
    status: 'playable',
    tagline: 'Whack golden moles & dodge helmeted decoys across sunlit burrows',
    description:
      'Race across lush garden burrows with cushioned mallets—chain combos on cheeky moles & +30 golden moles while dodging iron-helmet decoys!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#F59E0B',
    cardBgHex: '#24170B',
    controlsSummary: 'Steer mallet / tap burrows directly · Press corner / Space to Whack!',
  },
  {
    id: 'mini-golf',
    title: 'Mini Golf',
    category: 'Sports',
    vibe: 'Trick Putts',
    status: 'playable',
    tagline: 'Bank scenic putts past spinning windmills, sand bunkers & water',
    description:
      'Tee off simultaneously across 3 colorful mini-golf courses—bank off wooden rails, dodge spinning windmill blades & hazards, and sink the glowing cup!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#34D399',
    cardBgHex: '#0A251D',
    controlsSummary: 'Drag pad / keys to aim angle · Hold & release corner / Space (or drag ball) to Putt',
  },
  {
    id: 'star-catcher',
    title: 'Star Catcher',
    category: 'Action',
    vibe: 'Comet Dash',
    status: 'playable',
    tagline: 'Scoop falling shooting stars & magnets while dodging meteors',
    description:
      'Dash beneath twilight constellations catching luminous stars & radiant comets, activate magnet pulls, and dodge blazing meteors!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#FACC15',
    cardBgHex: '#181432',
    controlsSummary: 'Steer left/right with pad or keys · Tap corner / Space for Star Dash!',
  },
  {
    id: 'frogs-fight',
    title: 'Frogs Fight',
    category: 'Arena',
    vibe: 'Lilypad Tongue',
    status: 'playable',
    tagline: 'Snap elastic tongues to snag golden flies & shove frogs off pads',
    description:
      'Hop across rippling lily pads, launch snapping elastic tongues to catch golden dragonflies, and ripple-shove rivals into the pond!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#22C55E',
    cardBgHex: '#0B241A',
    controlsSummary: 'Drag pad / steer keys to hop · Tap corner / Space to Snap Tongue!',
  },

  {
    id: 'chess',
    title: 'Chess',
    category: 'Puzzle',
    vibe: 'Blitz Strategy',
    status: 'playable',
    tagline: 'Capture high-value pieces & hunt the King in rapid blitz chess',
    description:
      'Command sculpted ivory & obsidian Staunton pieces with glowing legal moves, smart minimax AI, 2v2 team relays, and rapid blitz scoring.',
    minPlayers: 1,
    maxPlayers: 2,
    accentHex: '#CBD5E1',
    cardBgHex: '#16162A',
    controlsSummary: 'Tap board square directly OR drag corner pad + tap to pick & move piece',
  },
  {
    id: 'money-grabber',
    title: 'Money Grabber',
    category: 'Action',
    vibe: 'Vault Rush',
    status: 'playable',
    tagline: 'Scoop falling gold coins, diamonds & tied vault sacks first',
    description:
      'Dash across the steel bank vault floor grabbing golden coins, blue diamonds, and tied $ sacks while bumping rivals & dodging security lasers.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#FACC15',
    cardBgHex: '#261C0A',
    controlsSummary: 'Drag pad / steer keys to run · Tap corner / Space to Vault Dash & bump!',
  },
  {
    id: 'laser-mirror-duel',
    title: 'Laser Mirror Duel',
    category: 'Action',
    vibe: 'Prism Ricochet',
    status: 'playable',
    tagline: 'Bounce blazing photon beams off rotating mirrors for 4x gem hits',
    description:
      'Steer prism emitters, chain multi-mirror bank shots into ruby, sapphire & golden star crystals, and dodge overload mines!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#38BDF8',
    cardBgHex: '#0B122E',
    controlsSummary: 'Drag pad / keys to aim turret · Tap corner / Space to fire bouncing beam!',
  },
  {
    id: 'explosive-festival',
    title: 'Explosive Festival',
    category: 'Arena',
    vibe: 'Firework Blast',
    status: 'playable',
    tagline: 'Launch festival rockets & dodge multi-color plaza blasts',
    description:
      'Sprint through the moonlit lantern plaza firing bamboo rockets, lighting bonus sky lanterns, and leaping clear of starburst chain blasts.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#FB7185',
    cardBgHex: '#2C0E18',
    controlsSummary: 'Drag pad / steer keys to move · Tap corner / Space to Fire Festival Rocket!',
  },

  {
    id: 'piranha-rush',
    title: 'Piranha Rush',
    category: 'Action',
    vibe: 'River Frenzy',
    status: 'playable',
    tagline: 'Outswim snapping river currents & snatch golden scales',
    description:
      'Ride surging river currents as shaded razor-finned piranhas, chomp golden scales and frenzy pearls, and tail-shove rivals into whirlpools!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#2DD4BF',
    cardBgHex: '#082528',
    controlsSummary: 'Drag pad / steer keys to swim · Tap corner / Space to Snap Dash!',
  },
  {
    id: 'frozen-beaks',
    title: 'Frozen Beaks',
    category: 'Arena',
    vibe: 'Penguin Slide',
    status: 'playable',
    tagline: 'Belly-slide rivals off cracking arctic ice floes',
    description:
      'Glide across glossy glacier floes with realistic ice momentum, scoop silver fish, and belly-bump penguins into freezing arctic water!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#38BDF8',
    cardBgHex: '#0A2036',
    controlsSummary: 'Drag pad / steer keys to glide · Tap corner / Space to Belly Slide!',
  },
  {
    id: 'yazy',
    title: 'Yazy',
    category: 'Puzzle',
    vibe: '5-Dice Poker',
    status: 'playable',
    tagline: 'Roll five shaded 3D dice for straights & Yazy combos',
    description:
      'Tumble five beveled ivory dice across a luxury emerald felt table, lock lucky pairs, and chain full houses, straights, and 5-of-a-kind Yazy!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#FACC15',
    cardBgHex: '#251C09',
    controlsSummary: 'Tap dice to Hold/Release · Tap corner / Space to Roll or Bank Combo!',
  },
  {
    id: 'light-fingers',
    title: 'Light Fingers',
    category: 'Action',
    vibe: 'Crystal Heist',
    status: 'playable',
    tagline: 'Snatch glowing crystal prisms while dodging sweeping beams',
    description:
      'Weave through radiant rotating light beams and prism reflections, lock onto sparkling gems, and sprint clear before security lasers zap you!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#A78BFA',
    cardBgHex: '#191033',
    controlsSummary: 'Drag pad / steer keys to sneak · Tap corner / Space to Phase Blink!',
  },
  {
    id: 'happy-birds',
    title: 'Happy Birds',
    category: 'Action',
    vibe: 'Flap Sprint',
    status: 'playable',
    tagline: 'Flap through glowing sky rings & collect golden feathers',
    description:
      'Soar across a sunlit mountain sky course, tap rhythmically to thread radiant sky hoops for combo streaks, and ride tailwind boosts!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#60A5FA',
    cardBgHex: '#0C1E38',
    controlsSummary: 'Tap corner / Space / Enter / U / R to Flap wings & soar!',
  },
  {
    id: 'rat-race',
    title: 'Rat Race',
    category: 'Sports',
    vibe: 'Cheese Dash',
    status: 'playable',
    tagline: 'Scurry past spring traps toward giant golden Swiss cheese',
    description:
      'Sprint down 4 wood-plank cellar lanes as speedy mice, leap snap-traps, snatch mini cheese wedges, and reach the giant Swiss wheel first!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#F59E0B',
    cardBgHex: '#26180A',
    controlsSummary: 'Tap corner / Space / Enter rapidly to Sprint · Steer up/down to Hop Traps!',
  },
  {
    id: 'math-quiz',
    title: 'Math Quiz',
    category: 'Puzzle',
    vibe: 'Speed Brain',
    status: 'playable',
    tagline: 'Solve flash arcade equations & chain streak multipliers',
    description:
      'Race the clock on lightning arithmetic duels—tap the glowing matching answer card or pick with your corner pad to rack up streak bonuses!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#34D399',
    cardBgHex: '#09241B',
    controlsSummary: 'Tap answer card directly OR steer pad + tap to Buzz In!',
  },
  {
    id: 'lava-surfers',
    title: 'Lava Surfers',
    category: 'Action',
    vibe: 'Magma Dash',
    status: 'playable',
    tagline: 'Carve molten magma rivers & hop over volcanic plumes',
    description:
      'Ride flame hover-boards across drifting obsidian islands, leap glowing lava geysers, snag ruby crystals & golden crowns, and rule the caldera!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#F97316',
    cardBgHex: '#2B0B06',
    controlsSummary: 'Drag pad / keys to surf · Tap / Space to Magma Hop!',
  },
  {
    id: 'ghost-busters-dash',
    title: 'Ghost Busters Dash',
    category: 'Arena',
    vibe: 'Spectral Hunt',
    status: 'playable',
    tagline: 'Blast proton beams to capture mischievous courtyard ghosts',
    description:
      'Sprint through a moonlit haunted manor, fire crackling proton dash cones to reel in cheeky wisps & golden king specters, and dodge cursed skulls!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#22D3EE',
    cardBgHex: '#120E2E',
    controlsSummary: 'Drag pad / keys to move · Tap / Space for Proton Dash!',
  },
  {
    id: 'sky-gliders',
    title: 'Sky Gliders',
    category: 'Sports',
    vibe: 'Soar & Swoop',
    status: 'playable',
    tagline: 'Swoop through alpine clouds, updrafts & glowing sky rings',
    description:
      'Master sleek hang-gliders across sunlit peaks—dive for momentum, ride swirling updrafts, thread golden sky rings, and turbo boost past storms!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#38BDF8',
    cardBgHex: '#09213B',
    controlsSummary: 'Drag Up/Down or hold pad to soar · Tap / Space for Aero Boost!',
  },
  {
    id: 'gem-miner-rush',
    title: 'Gem Miner Rush',
    category: 'Action',
    vibe: 'Crystal Grapple',
    status: 'playable',
    tagline: 'Launch energy grapples to reel in giant cavern diamonds',
    description:
      'Aim mechanical grapple claws deep into an amethyst crystal cavern, haul emerald clusters & prismatic diamonds, and outscore rival miners!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#A855F7',
    cardBgHex: '#1B1033',
    controlsSummary: 'Drag Left/Right to aim claw · Tap / Space to Launch Grapple!',
  },
  {
    id: 'meteor-shield',
    title: 'Meteor Shield',
    category: 'Arena',
    vibe: 'Orbital Defense',
    status: 'playable',
    tagline: 'Orbit curved energy shields & smash cosmic meteor barrages',
    description:
      'Guard the glowing Star Reactor Core by sweeping your curved orbital deflector shield and timing explosive Pulse Bashes on incoming comets!',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#60A5FA',
    cardBgHex: '#0A1026',
    controlsSummary: 'Drag Left/Right to orbit shield · Tap / Space for Pulse Smash!',
  },
  {
    id: 'cannon-clash',
    title: 'Cannon Clash',
    category: 'Arena',
    vibe: '3D Siege Duel',
    status: 'playable',
    tagline: 'Aim fortress cannons & blast rival towers across a coastal island',
    description:
      'Command a brass-and-oak naval cannon in a full 3D sea citadel! Drag to aim your ballistic arc, hold to charge shots, shatter stone cover bastions, and claim Triple, Mega, Rapid & Repair crates.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#F97316',
    cardBgHex: '#1B192B',
    controlsSummary: 'Drag corner pad (or A/D) to aim · Hold to charge · Release to fire!',
  },
  {
    id: 'shadow-tag',
    title: 'Shadow Tag',
    category: 'Action',
    vibe: '3D Rooftop Chase',
    status: 'playable',
    tagline: 'Slip into moonlit shadows, dodge searchlights & tag rivals',
    description:
      'Race across lantern-lit medieval rooftops in full 3D! Hunters unleash expanding Sonar Pulses while Runners vanish in purple shadow alcoves and drop Smoke Bombs during Midnight Frenzy.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#A78BFA',
    cardBgHex: '#0F1630',
    controlsSummary: 'Drag pad (or WASD) to run · Tap / Space for Pulse or Smoke Dash!',
  },
  {
    id: 'magma-sumo',
    title: 'Magma Sumo',
    category: 'Arena',
    vibe: '3D Foundry Brawler',
    status: 'playable',
    tagline: 'Charge, feint & slam rivals off a shrinking volcanic ring',
    description:
      'Battle over a swirling molten moat on cracked basalt slabs! Hold to charge thunderous slams, tap to feint-hop around attacks, and survive as the outer ring collapses into lava.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#F97316',
    cardBgHex: '#2A0F0E',
    controlsSummary: 'Drag pad (or WASD) to move · Tap to Feint · Hold Space to Charge Slam!',
  },
  {
    id: 'lava-bridge-blitz',
    title: 'Lava Bridge Blitz',
    category: 'Action',
    vibe: '3D Temple Collapse',
    status: 'playable',
    tagline: 'Memorize safe rune slabs & vault crumbling temple gaps over lava',
    description:
      'Sprint across an ancient volcanic temple bridge toward the Golden Idol! Watch the jade rune telegraph wave, leap crumbling traps, and snag emerald gems along the way.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#34D399',
    cardBgHex: '#2D1216',
    controlsSummary: 'Drag pad (or WASD) to run · Tap / Space to Vault across gaps!',
  },
  {
    id: 'rocket-relay',
    title: 'Rocket Relay',
    category: 'Sports',
    vibe: '3D Stadium Sprint',
    status: 'playable',
    tagline: 'Hit baton-pass timing gates & ride slipstreams to gold',
    description:
      'Race jetpack sprinters down a 4-lane dusk sky-stadium! Chain Perfect Baton Passes inside glowing gates and hit chevron slipstream pads for explosive rocket turbos.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#38BDF8',
    cardBgHex: '#0F1B38',
    controlsSummary: 'Tap pad / Space fast to sprint · Time taps inside glowing gates for Turbo!',
  },
  {
    id: 'portal-panic',
    title: 'Portal Panic',
    category: 'Arena',
    vibe: '3D Rift Delivery',
    status: 'playable',
    tagline: 'Warp through color-linked portals & deliver energy shards',
    description:
      'Dash around a floating crystalline sky-citadel dodging spinning sentinel orbs! Warp through matching Cyan, Magenta, and Gold portals for bonus points at the Center Rift Reactor.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#E879F9',
    cardBgHex: '#130F2D',
    controlsSummary: 'Drag pad (or WASD) to move · Tap / Space for Blink Dash!',
  },
  {
    id: 'crystal-heist',
    title: 'Crystal Heist',
    category: 'Action',
    vibe: '3D Vault Raid',
    status: 'playable',
    tagline: 'Raid glowing crystal vaults, tackle rivals & bank loot in your corner',
    description:
      'Sneak past sweeping laser guard drones inside a grand gilded vault! Grab shimmering emerald & diamond crystals, tackle rival thieves to steal their loot, and bank in your corner vault.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#34D399',
    cardBgHex: '#0A2024',
    controlsSummary: 'Drag pad (or WASD) to move · Tap / Space to Tackle rivals!',
  },
  {
    id: 'skyhook-capture',
    title: 'Skyhook Capture',
    category: 'Action',
    vibe: '3D Island Grapple',
    status: 'playable',
    tagline: 'Swing between floating sky islands & snatch the golden Sky Flag',
    description:
      'Launch brass grapple cables onto floating dirigible buoys high above the clouds! Pump your pendulum momentum across island gaps, steal the Sky Flag mid-air, and return to your beacon.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#38BDF8',
    cardBgHex: '#0E2D4F',
    controlsSummary: 'Hold & drag pad (or Space) to Grapple-Swing · Release to launch!',
  },
  {
    id: 'treasure-train',
    title: 'Treasure Train',
    category: 'Action',
    vibe: '3D Freight Hopper',
    status: 'playable',
    tagline: 'Hop speeding canyon train cars, duck low gantries & loot gold',
    description:
      'Sprint across riveted cargo flatcars roaring behind a golden-hour steam locomotive! Jump open car gaps, duck striped signal gantries, brace for sudden brake jolts, and grab gold & ruby crates.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#FACC15',
    cardBgHex: '#431F10',
    controlsSummary: 'Tap / Space to Jump · Drag down / S to Duck gantries!',
  },
  {
    id: 'reactor-defuse',
    title: 'Reactor Defuse',
    category: 'Puzzle',
    vibe: '3D Control Core',
    status: 'playable',
    tagline: 'Lock glowing sequence consoles, dodge steam vents & zap rivals',
    description:
      'Race rival engineers around a pulsing plasma containment core! Hit the active sequence console to stabilize the reactor, dodge erupting floor steam vents, and unleash EMP sabotage pulses.',
    minPlayers: 1,
    maxPlayers: 4,
    accentHex: '#38BDF8',
    cardBgHex: '#0B192B',
    controlsSummary: 'Drag pad (or WASD) to move · Tap / Space to Lock console or Zap!',
  },
];

export interface LobbyWinScores {
  solo: { player: number; ai: number };
  p2: { 1: number; 2: number };
  p3: { 1: number; 2: number; 3: number };
  p4: { 1: number; 2: number; 3: number; 4: number };
  team2v2: { teamA: number; teamB: number };
}

export const DEFAULT_LOBBY_SCORES: LobbyWinScores = {
  solo: { player: 0, ai: 0 },
  p2: { 1: 0, 2: 0 },
  p3: { 1: 0, 2: 0, 3: 0 },
  p4: { 1: 0, 2: 0, 3: 0, 4: 0 },
  team2v2: { teamA: 0, teamB: 0 },
};

export interface HubStats {
  wins: Record<1 | 2 | 3 | 4, number>;
  lobbyScores: LobbyWinScores;
  sessionsLaunched: number;
  bookmarkedGames: GameId[];
  inspectedGames: GameId[];
  selectedModesUsed: PlayerCount[];
}

const STATS_STORAGE_KEY = 'partybox_hub_stats_v1';

export const DEFAULT_STATS: HubStats = {
  wins: { 1: 0, 2: 0, 3: 0, 4: 0 },
  lobbyScores: {
    solo: { ...DEFAULT_LOBBY_SCORES.solo },
    p2: { ...DEFAULT_LOBBY_SCORES.p2 },
    p3: { ...DEFAULT_LOBBY_SCORES.p3 },
    p4: { ...DEFAULT_LOBBY_SCORES.p4 },
    team2v2: { ...DEFAULT_LOBBY_SCORES.team2v2 },
  },
  sessionsLaunched: 1,
  bookmarkedGames: [],
  inspectedGames: [],
  selectedModesUsed: [2],
};

export function loadHubStats(): HubStats {
  try {
    const raw = localStorage.getItem(STATS_STORAGE_KEY);
    if (!raw) return DEFAULT_STATS;
    const parsed = JSON.parse(raw) as Partial<HubStats>;
    const ls = parsed.lobbyScores;
    return {
      wins: {
        1: Number(parsed.wins?.[1] ?? 0),
        2: Number(parsed.wins?.[2] ?? 0),
        3: Number(parsed.wins?.[3] ?? 0),
        4: Number(parsed.wins?.[4] ?? 0),
      },
      lobbyScores: {
        solo: {
          player: Number(ls?.solo?.player ?? 0),
          ai: Number(ls?.solo?.ai ?? 0),
        },
        p2: {
          1: Number(ls?.p2?.[1] ?? 0),
          2: Number(ls?.p2?.[2] ?? 0),
        },
        p3: {
          1: Number(ls?.p3?.[1] ?? 0),
          2: Number(ls?.p3?.[2] ?? 0),
          3: Number(ls?.p3?.[3] ?? 0),
        },
        p4: {
          1: Number(ls?.p4?.[1] ?? 0),
          2: Number(ls?.p4?.[2] ?? 0),
          3: Number(ls?.p4?.[3] ?? 0),
          4: Number(ls?.p4?.[4] ?? 0),
        },
        team2v2: {
          teamA: Number(ls?.team2v2?.teamA ?? 0),
          teamB: Number(ls?.team2v2?.teamB ?? 0),
        },
      },
      sessionsLaunched: Number(parsed.sessionsLaunched ?? 1),
      bookmarkedGames: Array.isArray(parsed.bookmarkedGames) ? parsed.bookmarkedGames : [],
      inspectedGames: Array.isArray(parsed.inspectedGames) ? parsed.inspectedGames : [],
      selectedModesUsed: Array.isArray(parsed.selectedModesUsed) ? parsed.selectedModesUsed : [2],
    };
  } catch {
    return DEFAULT_STATS;
  }
}

export function saveHubStats(stats: HubStats): void {
  try {
    localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage errors
  }
}
