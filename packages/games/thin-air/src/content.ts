/**
 * The word list. Server only: the build fails if this file enters a browser chunk. Written for this game; every word can
 * be drawn as a line figure in under a minute. Each item is `word|alternatives|near words`, comma separated: an
 * alternative also counts as correct, a near word earns "close".
 */
import type { Entry } from './match';

const BANK: Record<string, [easy: string[], medium: string[], tricky: string[]]> = {
  animals: [
    ['cat|kitten,kitty', 'dog|puppy', 'fish', 'bird', 'snake', 'snail', 'spider', 'duck', 'bee|bumblebee|wasp', 'rabbit|bunny|hare'],
    ['butterfly||moth', 'elephant', 'giraffe', 'turtle|tortoise', 'octopus||squid', 'penguin', 'shark', 'whale', 'owl', 'crab||lobster'],
    ['dinosaur|t rex,trex', 'kangaroo', 'jellyfish', 'hedgehog||porcupine', 'flamingo', 'crocodile|alligator|lizard', 'peacock', 'seahorse'],
  ],
  food: [
    ['apple', 'banana', 'pizza', 'egg', 'carrot', 'cheese', 'cherry', 'lollipop|lolly', 'ice cream', 'donut|doughnut'],
    ['cupcake||muffin,cake', 'hamburger|burger,cheeseburger', 'hot dog|hotdog|sausage', 'pineapple', 'popcorn', 'watermelon||melon', 'sandwich', 'mushroom|toadstool', 'pretzel', 'birthday cake||cake'],
    ['spaghetti|pasta,noodles', 'pancakes', 'sushi', 'taco', 'broccoli', 'gingerbread man|gingerbread'],
  ],
  home: [
    ['chair||stool', 'table||desk', 'lamp', 'bed', 'clock||watch', 'key', 'cup|mug|glass', 'spoon', 'fork', 'door', 'book', 'window'],
    ['umbrella', 'scissors', 'toothbrush', 'candle', 'ladder', 'telephone|phone', 'television|tv,telly', 'bathtub|bath,tub', 'light bulb|lightbulb,bulb', 'broom||mop,brush', 'teapot||kettle', 'stairs|staircase,steps'],
    ['vacuum cleaner|vacuum,hoover', 'washing machine||washer', 'rocking chair', 'alarm clock', 'paper clip|paperclip', 'toaster'],
  ],
  nature: [
    ['sun', 'moon', 'star', 'cloud', 'tree', 'flower', 'mountain||hill', 'rainbow', 'leaf', 'wave||sea,ocean'],
    ['lightning||thunder', 'volcano', 'island', 'cactus', 'snowman', 'snowflake||snow', 'palm tree', 'campfire|bonfire|fire', 'planet|saturn', 'nest'],
    ['waterfall', 'tornado|twister,hurricane', 'spider web|spiderweb,cobweb,web', 'shooting star|comet,meteor', 'iceberg', 'cave'],
  ],
  travel: [
    ['car', 'bus', 'train', 'boat||ship', 'rocket||spaceship'],
    ['airplane|aeroplane,plane,jet', 'helicopter', 'bicycle|bike', 'sailboat|sailing boat,yacht|boat,ship', 'skateboard', 'tractor', 'truck|lorry', 'anchor', 'scooter'],
    ['hot air balloon', 'submarine', 'traffic light|stoplight|lights', 'parachute', 'roller coaster|rollercoaster', 'ferris wheel|big wheel'],
  ],
  play: [
    ['ball', 'kite', 'balloon', 'drum', 'robot', 'dice|die', 'swing', 'slide'],
    ['guitar', 'piano|keyboard', 'trumpet||horn', 'teddy bear|teddy|bear', 'yo-yo|yoyo', 'trophy||medal', 'headphones', 'tennis racket|racket,racquet|tennis', 'fishing rod|fishing pole|fishing', 'football|soccer ball|soccer'],
    ['trampoline', 'seesaw|see saw,teeter totter', 'bowling|bowling pins,skittles', 'jack in the box', 'chess|chessboard,chess board', 'juggling|juggler,juggle'],
  ],
  wearing: [
    ['hat||cap', 'sunglasses|shades|spectacles', 'sock', 'shoe||boot', 'crown', 'ring'],
    ['scarf', 'mitten|glove', 'backpack|rucksack,school bag|bag', 'boot||shoe', 'bow tie|bowtie|tie', 'watch|wristwatch|clock', 'necklace'],
    ['moustache|mustache|beard', 'high heels|high heel,stiletto', 'top hat', 'zip|zipper'],
  ],
  places: [
    ['house|home', 'tent', 'castle', 'bridge', 'fence', 'igloo'],
    ['lighthouse', 'windmill', 'pyramid', 'barn', 'treehouse|tree house', 'fountain', 'skyscraper|tower block|tower,building', 'church'],
    ['playground', 'drawbridge', 'maze|labyrinth', 'scarecrow', 'wishing well|well', 'tightrope|tight rope'],
  ],
  pretend: [
    ['ghost', 'dragon', 'alien', 'monster', 'magic wand|wand'],
    ['unicorn', 'wizard||witch', 'mermaid', 'pirate', 'ufo|flying saucer|spaceship', 'fairy', 'angel', 'treasure chest|treasure'],
    ['superhero', 'vampire', 'genie', 'time machine', 'crystal ball', 'broomstick|witch broom|broom'],
  ],
  signs: [
    ['heart', 'smile|smiley,smiley face|face', 'hand', 'eye', 'foot|feet', 'arrow'],
    ['skeleton||bones', 'question mark', 'footprint|foot print', 'thumbs up|thumb up|thumb', 'musical note|music note,note|music', 'peace sign|peace'],
    ['fingerprint', 'tooth|teeth', 'brain', 'spiral|swirl', 'infinity', 'knot'],
  ],
};
const list = (text?: string) => text ? text.split(',') : undefined;
export const WORDS: readonly Entry[] = Object.entries(BANK).flatMap(([cat, levels]) => levels.flatMap((items, level) => items.map(item => {
  const [word, alts, near] = item.split('|');
  return { word, level: level as 0 | 1 | 2, cat, ...(alts ? { alts: list(alts) } : {}), ...(near ? { near: list(near) } : {}) };
})));
/** Real words one slip away from a listed word. A typo is forgiven only when the guess is none of these and no other listed word. */
export const LOOKALIKES = ['boiling', 'bowing', 'traitor', 'toasted', 'desert', 'dessert', 'angle', 'plane', 'crow', 'clown', 'sail', 'nail', 'mouse', 'horse', 'goat', 'coat', 'pear', 'bear', 'beard', 'cable', 'fable', 'block', 'shake', 'handle', 'fridge', 'pocket', 'socket', 'battle', 'cattle', 'kitchen', 'chicken', 'pillow', 'willow', 'towel', 'tower', 'flour', 'floor', 'bowl', 'trail', 'tram', 'crane', 'cane', 'cone', 'bone', 'stone', 'store', 'stork', 'storm', 'start', 'stair', 'chain', 'train', 'brain', 'drain', 'grain', 'rain'] as const;
