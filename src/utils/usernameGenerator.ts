// Random username generator with Hindi-themed words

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

// Hindi words (romanized) for usernames
const hindiAdjectives = [
  'Rahasya', 'Mauna', 'Sapna', 'Chandra', 'Madhur',
  'Prem', 'Shanti', 'Anand', 'Sundar', 'Gehri',
  'Pyaari', 'Narm', 'Chanchal', 'Nirmal', 'Pavitra',
];

const hindiNouns = [
  'Dil', 'Mann', 'Aatma', 'Kala', 'Dharti',
  'Baarish', 'Aasman', 'Sagar', 'Badal', 'Sitara',
  'Raaz', 'Khwaab', 'Kahani', 'Ikraar', 'Jazbaat',
];

// Punjabi words (romanized) for usernames
const punjabiAdjectives = [
  'Pyaar', 'Sohna', 'Sukhi', 'Changa', 'Vadda',
  'Gehri', 'Mitha', 'Sajra', 'Nikka', 'Ucha',
];

const punjabiNouns = [
  'Dil', 'Rooh', 'Ishq', 'Sapna', 'Taara',
  'Chaand', 'Viah', 'Akhiya', 'Yaari', 'Dard',
];

export const generateRandomUsername = (): string => {
  // 40% Hindi, 40% English, 20% Punjabi
  const rand = Math.random();

  let adjList: string[];
  let nounList: string[];

  if (rand < 0.4) {
    adjList = hindiAdjectives;
    nounList = hindiNouns;
  } else if (rand < 0.8) {
    adjList = adjectives;
    nounList = nouns;
  } else {
    adjList = punjabiAdjectives;
    nounList = punjabiNouns;
  }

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
