// Random username generator with Telugu-themed words

const adjectives = [
  'Anonymous', 'Secret', 'Hidden', 'Silent', 'Mysterious',
  'Unknown', 'Quiet', 'Shadow', 'Midnight', 'Velvet',
  'Lonely', 'Wild', 'Dark', 'Golden', 'Silver',
  'Crimson', 'Azure', 'Cosmic', 'Dreamy', 'Enchanted',
];

const nouns = [
  'Confessor', 'Soul', 'Heart', 'Spirit', 'Wanderer',
  'Dreamer', 'Seeker', 'Whisper', 'Echo', 'Shadow',
  'Phoenix', 'Storm', 'Ocean', 'Moon', 'Star',
  'Flame', 'River', 'Cloud', 'Thunder', 'Breeze',
];

const teluguAdjectives = [
  'Rahasyam', 'Mauna', 'Nidra', 'Swapna', 'Chandana',
  'Madhura', 'Prema', 'Shanti', 'Ananda', 'Sundara',
];

const teluguNouns = [
  'Hridayam', 'Manasu', 'Atma', 'Kala', 'Nela',
  'Vaana', 'Akasha', 'Samudram', 'Megham', 'Nakshatra',
];

export const generateRandomUsername = (): string => {
  // 50% chance to use Telugu words
  const useTelugu = Math.random() < 0.5;

  const adjList = useTelugu ? teluguAdjectives : adjectives;
  const nounList = useTelugu ? teluguNouns : nouns;

  const adj = adjList[Math.floor(Math.random() * adjList.length)];
  const noun = nounList[Math.floor(Math.random() * nounList.length)];
  const num = Math.floor(Math.random() * 9999);

  return `${adj}${noun}${num}`;
};

export const isValidUsername = (username: string): boolean => {
  // 3-20 characters, alphanumeric and underscores only
  const usernameRegex = /^[a-zA-Z0-9_]{3,20}$/;
  return usernameRegex.test(username);
};
