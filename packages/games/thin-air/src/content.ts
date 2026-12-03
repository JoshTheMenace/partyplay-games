/**
 * The word list. Server only: the build fails if this file enters a browser chunk. Written for this game; the first three
 * tiers can be drawn as a line figure in under a minute, the fiendish tier is scenes, actions and ideas, the charades kind.
 * Each item is `word|alternatives|near words`, comma separated: an alternative also counts as correct, a near word earns
 * "close".
 */
import type { Entry } from './match';

const BANK: Record<string, [easy: string[], medium: string[], tricky: string[], fiendish: string[]]> = {
  animals: [
    ['cat|kitten,kitty', 'dog|puppy', 'fish', 'bird', 'snake', 'snail', 'spider', 'duck', 'bee|bumblebee|wasp', 'rabbit|bunny|hare'],
    ['butterfly||moth', 'elephant', 'giraffe', 'turtle|tortoise', 'octopus||squid', 'penguin', 'shark', 'whale', 'owl', 'crab||lobster'],
    ['dinosaur|t rex,trex', 'kangaroo', 'jellyfish', 'hedgehog||porcupine', 'flamingo', 'crocodile|alligator|lizard', 'peacock', 'seahorse'],
    ['chameleon', 'woodpecker', 'platypus', 'sloth', 'anteater', 'tadpole', 'cocoon', 'stampede', 'praying mantis|mantis'],
  ],
  food: [
    ['apple', 'banana', 'pizza', 'egg', 'carrot', 'cheese', 'cherry', 'lollipop|lolly', 'ice cream', 'donut|doughnut'],
    ['cupcake||muffin,cake', 'hamburger|burger,cheeseburger', 'hot dog|hotdog|sausage', 'pineapple', 'popcorn', 'watermelon||melon', 'sandwich', 'mushroom|toadstool', 'pretzel', 'birthday cake||cake'],
    ['spaghetti|pasta,noodles', 'pancakes', 'sushi', 'taco', 'broccoli', 'gingerbread man|gingerbread'],
    ['fondue', 'chopsticks', 'cotton candy|candy floss,candyfloss', 'food fight', 'picnic', 'barbecue|bbq,barbeque', 'leftovers', 'brain freeze', 'breakfast in bed', 'wedding cake', 'fortune cookie', 'sweet tooth'],
  ],
  home: [
    ['chair||stool', 'table||desk', 'lamp', 'bed', 'clock||watch', 'key', 'cup|mug|glass', 'spoon', 'fork', 'door', 'book', 'window'],
    ['umbrella', 'scissors', 'toothbrush', 'candle', 'ladder', 'telephone|phone', 'television|tv,telly', 'bathtub|bath,tub', 'light bulb|lightbulb,bulb', 'broom||mop,brush', 'teapot||kettle', 'stairs|staircase,steps'],
    ['vacuum cleaner|vacuum,hoover', 'washing machine||washer', 'rocking chair', 'alarm clock', 'paper clip|paperclip', 'toaster'],
    ['spring cleaning', 'power cut|blackout,power outage', 'doorbell', 'chandelier', 'hammock', 'fire alarm|smoke alarm,smoke detector', 'bunk bed|bunk beds', 'cuckoo clock', 'house of cards', 'keyhole', 'mousetrap|mouse trap', 'leaky tap|dripping tap,leaky faucet'],
  ],
  nature: [
    ['sun', 'moon', 'star', 'cloud', 'tree', 'flower', 'mountain||hill', 'rainbow', 'leaf', 'wave||sea,ocean'],
    ['lightning||thunder', 'volcano', 'island', 'cactus', 'snowman', 'snowflake||snow', 'palm tree', 'campfire|bonfire|fire', 'planet|saturn', 'nest'],
    ['waterfall', 'tornado|twister,hurricane', 'spider web|spiderweb,cobweb,web', 'shooting star|comet,meteor', 'iceberg', 'cave'],
    ['avalanche', 'quicksand', 'earthquake', 'solar eclipse|eclipse', 'northern lights|aurora', 'tsunami|tidal wave', 'whirlpool', 'fossil', 'geyser', 'black hole', 'gravity', 'drought'],
  ],
  travel: [
    ['car', 'bus', 'train', 'boat||ship', 'rocket||spaceship'],
    ['airplane|aeroplane,plane,jet', 'helicopter', 'bicycle|bike', 'sailboat|sailing boat,yacht|boat,ship', 'skateboard', 'tractor', 'truck|lorry', 'anchor', 'scooter'],
    ['hot air balloon', 'submarine', 'traffic light|stoplight|lights', 'parachute', 'roller coaster|rollercoaster', 'ferris wheel|big wheel'],
    ['traffic jam', 'jet lag|jetlag', 'hitchhiker|hitchhiking,hitch hiker', 'flat tyre|flat tire,puncture', 'road trip', 'car wash', 'shipwreck', 'speed bump', 'ski lift|chairlift,chair lift', 'zip line|zipline,zip wire', 'lost luggage|lost suitcase'],
  ],
  play: [
    ['ball', 'kite', 'balloon', 'drum', 'robot', 'dice|die', 'swing', 'slide'],
    ['guitar', 'piano|keyboard', 'trumpet||horn', 'teddy bear|teddy|bear', 'yo-yo|yoyo', 'trophy||medal', 'headphones', 'tennis racket|racket,racquet|tennis', 'fishing rod|fishing pole|fishing', 'football|soccer ball|soccer'],
    ['trampoline', 'seesaw|see saw,teeter totter', 'bowling|bowling pins,skittles', 'jack in the box', 'chess|chessboard,chess board', 'juggling|juggler,juggle'],
    ['tug of war', 'hide and seek', 'leapfrog|leap frog', 'pillow fight', 'bungee jump|bungee jumping,bungee', 'limbo', 'karaoke', 'hopscotch', 'musical chairs', 'piggyback|piggy back', 'cartwheel', 'hula hoop', 'arm wrestling|arm wrestle', 'magic trick', 'thumb war|thumb wrestling'],
  ],
  wearing: [
    ['hat||cap', 'sunglasses|shades|spectacles', 'sock', 'shoe||boot', 'crown', 'ring'],
    ['scarf', 'mitten|glove', 'backpack|rucksack,school bag|bag', 'boot||shoe', 'bow tie|bowtie|tie', 'watch|wristwatch|clock', 'necklace'],
    ['moustache|mustache|beard', 'high heels|high heel,stiletto', 'top hat', 'zip|zipper'],
    ['bad hair day', 'fancy dress|costume', 'tuxedo|tux', 'wig', 'disguise', 'sunburn', 'tattoo', 'odd socks|mismatched socks', 'shoelace|laces', 'pyjamas|pajamas,pjs', 'safety pin', 'eye patch|eyepatch'],
  ],
  places: [
    ['house|home', 'tent', 'castle', 'bridge', 'fence', 'igloo'],
    ['lighthouse', 'windmill', 'pyramid', 'barn', 'treehouse|tree house', 'fountain', 'skyscraper|tower block|tower,building', 'church'],
    ['playground', 'drawbridge', 'maze|labyrinth', 'scarecrow', 'wishing well|well', 'tightrope|tight rope'],
    ['haunted house', 'desert island', 'graveyard|cemetery', 'waiting room', 'escape room', 'dead end', 'bouncy castle', 'hall of mirrors', 'secret passage', 'car park|parking lot'],
  ],
  pretend: [
    ['ghost', 'dragon', 'alien', 'monster', 'magic wand|wand'],
    ['unicorn', 'wizard||witch', 'mermaid', 'pirate', 'ufo|flying saucer|spaceship', 'fairy', 'angel', 'treasure chest|treasure'],
    ['superhero', 'vampire', 'genie', 'time machine', 'crystal ball', 'broomstick|witch broom|broom'],
    ['time travel', 'invisible man|invisibility,invisible', 'werewolf', 'zombie', 'mind reader|mind reading,telepathy', 'alien abduction', 'bigfoot|sasquatch,yeti', 'mummy', 'sea monster', 'tooth fairy', 'evil twin', 'magic carpet|flying carpet'],
  ],
  signs: [
    ['heart', 'smile|smiley,smiley face|face', 'hand', 'eye', 'foot|feet', 'arrow'],
    ['skeleton||bones', 'question mark', 'footprint|foot print', 'thumbs up|thumb up|thumb', 'musical note|music note,note|music', 'peace sign|peace'],
    ['fingerprint', 'tooth|teeth', 'brain', 'spiral|swirl', 'infinity', 'knot'],
    ['deja vu', 'brainstorm', 'goosebumps|goose bumps', 'hiccups', 'nightmare|bad dream', 'daydream|daydreaming', 'sleepwalking|sleepwalker,sleepwalk', 'stage fright', 'headache', 'heartbreak|broken heart,heartbroken', 'gossip', 'bad luck', 'echo', 'couch potato', 'cliffhanger', 'photobomb', 'peer pressure', 'homesick', 'cold feet'],
  ],
};
const list = (text?: string) => text ? text.split(',') : undefined;
export const WORDS: readonly Entry[] = Object.entries(BANK).flatMap(([cat, levels]) => levels.flatMap((items, level) => items.map(item => {
  const [word, alts, near] = item.split('|');
  return { word, level: level as Entry['level'], cat, ...(alts ? { alts: list(alts) } : {}), ...(near ? { near: list(near) } : {}) };
})));
/** Real words one slip away from a listed word. A typo is forgiven only when the guess is none of these and no other listed word. */
export const LOOKALIKES = ['boiling', 'bowing', 'traitor', 'toasted', 'desert', 'dessert', 'angle', 'plane', 'crow', 'clown', 'sail', 'nail', 'mouse', 'horse', 'goat', 'coat', 'pear', 'bear', 'beard', 'cable', 'fable', 'block', 'shake', 'handle', 'fridge', 'pocket', 'socket', 'battle', 'cattle', 'kitchen', 'chicken', 'pillow', 'willow', 'towel', 'tower', 'flour', 'floor', 'bowl', 'trail', 'tram', 'crane', 'cane', 'cone', 'bone', 'stone', 'store', 'stork', 'storm', 'start', 'stair', 'chain', 'train', 'brain', 'drain', 'grain', 'rain'] as const;
