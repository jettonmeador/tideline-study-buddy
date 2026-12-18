// The reading: the one source of truth for the page, Easier reading, the
// word definitions, Demo mode, and the tutor (the Worker imports this file).
//
// After you edit this file, run:  node scripts/build-reading.mjs
// It rebuilds the reading in index.html and js/reading-data.js, and
// `npm run check` fails if you forget.
//
// Bold, tappable words are written [[shown words|glossary key]] or
// [[glossary key]]. Every paragraph has a standard and an easier version with
// the same number; KEY_FACTS lists what both versions must say.

export const READING_TITLE = "The Dust Bowl: When the sky turned to dirt";

const MARKED = [
  {
    standard: "In the 1930s, a large part of the southern Great Plains became known as the Dust Bowl. The worst-hit area included the [[panhandles|panhandle]] of Oklahoma and Texas and parts of Kansas, Colorado, and New Mexico. This is flat, windy country where rain is never certain. For most of the decade, [[drought]] dried out the land, and strong winds picked up loose soil and carried it away. The Dust Bowl happened during the [[Great Depression]], so many families faced two disasters at once: they had little money, and their crops would not grow.",
    easier: "The Dust Bowl was part of the southern Great Plains in the 1930s. It was worst in the [[panhandles|panhandle]] of Oklahoma and Texas. It also hit parts of Kansas, Colorado, and New Mexico. The land there is flat and windy. For most of the 1930s, there was a [[drought]], so it hardly rained. Strong winds blew the dry soil away. This was also the time of the [[Great Depression]]. Many families had little money, and their crops would not grow.",
  },
  {
    standard: "The trouble started years before the dust. For thousands of years, thick [[prairie]] grasses covered the Plains. Their deep roots held the soil in place, even in dry years. In the early 1900s, farmers began plowing up that grass to plant wheat. During World War I, wheat sold for high prices. After the war, prices dropped, but in the 1920s new gasoline tractors let farmers plow even more land. Historians call this the \"[[Great Plow-Up]].\" In rainy years, the wheat grew well. But the plowing left the soil with nothing to hold it down.",
    easier: "The problem started before the dust came. For thousands of years, [[prairie]] grass covered the Plains. Its deep roots held the soil in place. In the early 1900s, farmers plowed up the grass to grow wheat. During World War I, wheat sold for high prices. After the war, prices dropped. But in the 1920s, new gasoline tractors helped farmers plow even more land. This is called the \"[[Great Plow-Up]].\" When it rained, the wheat grew well. But now nothing held the soil down.",
  },
  {
    standard: "Then the rain stopped. By the early 1930s, drought had dried up the fields, and dust storms swept across the Plains. The Weather Bureau counted 14 dust storms in 1932 and 38 in 1933. With the grass gone and the wheat dead, bare fields dried into fine powder. People called the biggest storms \"[[black blizzards]]\" because the dust could turn day into night. In May 1934, one storm carried Plains dust all the way to Washington, D.C., and New York City, and it dropped grit on ships hundreds of miles out in the Atlantic Ocean.",
    easier: "Then the rain stopped. By the early 1930s, the fields were dry. Dust storms blew across the Plains. In 1932, there were 14 dust storms. In 1933, there were 38. The grass was gone and the wheat was dead, so the soil turned to powder. The biggest storms were called \"[[black blizzards]].\" The dust could make the day as dark as night. In May 1934, one storm blew dust all the way to Washington, D.C., and New York City. It even dropped dust on ships hundreds of miles out in the Atlantic Ocean.",
  },
  {
    standard: "The worst storm came on April 14, 1935, a day remembered as \"[[Black Sunday]].\" A huge wall of dust rolled across the Plains. In some towns, it was so dark for a few minutes that people could not see at all. The next day, a news story, probably written by reporter Robert Geiger, used the words \"dust bowl,\" and the name stuck. Daily life became a constant fight against dust. Families hung wet sheets over doors and windows and stuffed rags into cracks, but dust still got into food, beds, and lungs. Many people became sick with a lung illness called \"[[dust pneumonia]],\" and many cattle and crops died.",
    easier: "The worst storm came on April 14, 1935. People call that day \"[[Black Sunday]].\" A giant wall of dust rolled across the Plains. In some towns, it was so dark for a few minutes that people could not see at all. The next day, a news story used the words \"dust bowl.\" A reporter named Robert Geiger probably wrote it. The name stuck. Every day, people fought the dust. They hung wet sheets over doors and windows. They stuffed rags into cracks. But dust still got into food, beds, and lungs. Many people got a lung sickness called \"[[dust pneumonia]].\" Many cattle and crops died.",
  },
  {
    standard: "Most farm families held on: about three out of four farmers stayed on their land. Others decided they had to leave. Historians' counts differ, but a common estimate is that about 2.5 million people moved out of the Plains states by 1940, and around 200,000 of them went to California to look for work. These [[migrants|migrant]] were often called \"[[Okies]],\" even if they came from another state. In California, many found low pay, crowded camps, and people who did not want them there. Writers and musicians told their stories, such as John Steinbeck in his novel The Grapes of Wrath (1939) and Woody Guthrie in his songs.",
    easier: "Most farm families stayed. About three out of four farmers stayed on their land. Others left. Historians do not all agree on the numbers. One common count says about 2.5 million people moved out of the Plains states by 1940. About 200,000 of them went to California to find work. These [[migrants|migrant]] were often called \"[[Okies]],\" even if they were not from Oklahoma. In California, many got low pay and lived in crowded camps. Some people there did not want them. John Steinbeck wrote about them in his book The Grapes of Wrath (1939). Woody Guthrie wrote songs about them.",
  },
  {
    standard: "The government stepped in. Soil scientist Hugh Hammond Bennett warned Congress that the nation was losing its soil. In the spring of 1935, while he was speaking to lawmakers, a dust storm from the Plains darkened the sky over Washington, D.C. On April 27, 1935, President Franklin D. Roosevelt signed a law that created the [[Soil Conservation Service|soil conservation]]. Government programs taught farmers, and sometimes paid them, to protect the soil: plowing along the curves of the land, [[rotating crops|crop rotation]], and letting some fields go back to grass. The government also bought worn-out farms and turned them back into grassland. From 1935 to 1942, workers planted more than 200 million trees in long rows called [[shelterbelts|shelterbelt]] to slow the wind. When the rain finally returned in the fall of 1939, the drought ended and the land began to recover. The Dust Bowl left a lasting lesson: the way people treat the land can turn a natural drought into a human disaster.",
    easier: "The government decided to help. A soil scientist named Hugh Hammond Bennett told Congress that the country was losing its soil. In the spring of 1935, while he was talking to lawmakers, a dust storm from the Plains made the sky dark over Washington, D.C. On April 27, 1935, President Franklin D. Roosevelt signed a law. It started the [[Soil Conservation Service|soil conservation]]. Government programs taught farmers how to protect the soil. Sometimes they paid farmers to do it. Farmers plowed along the curves of the land, used [[crop rotation]], and let some fields turn back into grass. The government also bought worn-out farms and turned them back into grassland. From 1935 to 1942, workers planted more than 200 million trees in long rows called [[shelterbelts|shelterbelt]]. The trees slowed the wind. In the fall of 1939, the rain finally came back. The drought ended, and the land began to heal. The lesson: the way people treat the land can turn a natural drought into a human disaster.",
  },
];

/** Bold, tappable words: a short definition each, and the paragraph it's in. */
export const GLOSSARY = {
  panhandle: { term: "panhandle", para: 1, def: "A narrow strip of a state that sticks out from the rest, like the handle of a pan. Oklahoma and Texas both have one." },
  drought: { term: "drought", para: 1, def: "A long time with much less rain than normal, so the land dries out." },
  "great depression": { term: "Great Depression", para: 1, def: "A hard time in the 1930s when many Americans lost their jobs, farms, and savings." },
  prairie: { term: "prairie", para: 2, def: "Wide, mostly flat land covered by grass, with few trees." },
  "great plow-up": { term: "Great Plow-Up", para: 2, def: "The years when farmers plowed up huge areas of prairie grass on the Plains to plant wheat." },
  "black blizzards": { term: "black blizzards", para: 3, def: "A name for the biggest dust storms. They carried so much dust that they could turn day into night." },
  "black sunday": { term: "Black Sunday", para: 4, def: "April 14, 1935, the day of the worst dust storm of the Dust Bowl." },
  "dust pneumonia": { term: "dust pneumonia", para: 4, def: "A lung sickness people got from breathing in so much dust." },
  migrant: { term: "migrant", para: 5, def: "A person who moves from one place to another, often to find work." },
  okies: { term: "Okies", para: 5, def: "A name, often meant to be unkind, for people who moved west from the Dust Bowl states. Not all of them came from Oklahoma." },
  "soil conservation": { term: "soil conservation", para: 6, def: "Protecting soil so it isn't washed or blown away. The Soil Conservation Service, started in 1935, was the government agency that helped farmers do it." },
  "crop rotation": { term: "crop rotation", para: 6, def: "Planting different crops in a field from year to year, which helps keep the soil healthy." },
  shelterbelt: { term: "shelterbelt", para: 6, def: "A long row of trees planted to slow the wind and keep soil from blowing away." },
};

/**
 * Facts both versions of each paragraph must keep (checked by
 * tests/reading/easier.test.mjs). Each entry is a list of acceptable wordings.
 */
export const KEY_FACTS = [
  [["1930s"], ["southern Great Plains"], ["Oklahoma"], ["Texas"], ["Kansas"], ["Colorado"], ["New Mexico"], ["drought"], ["Great Depression"], ["little money"]],
  [["thousands of years"], ["prairie"], ["roots"], ["early 1900s"], ["wheat"], ["World War I"], ["high prices"], ["prices dropped"], ["1920s"], ["tractors"], ["Great Plow-Up"]],
  [["early 1930s"], ["14"], ["1932"], ["38"], ["1933"], ["dust storms"], ["black blizzards"], ["day into night", "day as dark as night"], ["May 1934"], ["Washington, D.C."], ["New York City"], ["hundreds of miles"], ["Atlantic Ocean"]],
  [["April 14, 1935"], ["Black Sunday"], ["wall of dust"], ["few minutes"], ["could not see"], ["next day"], ["probably"], ["Robert Geiger"], ["dust bowl"], ["wet sheets"], ["rags"], ["dust pneumonia"], ["cattle"]],
  [["three out of four"], ["stayed"], ["2.5 million"], ["1940"], ["200,000"], ["California"], ["Okies"], ["low pay"], ["crowded camps"], ["John Steinbeck"], ["The Grapes of Wrath"], ["1939"], ["Woody Guthrie"]],
  [["Hugh Hammond Bennett"], ["Congress"], ["spring of 1935"], ["Washington, D.C."], ["April 27, 1935"], ["Franklin D. Roosevelt"], ["Soil Conservation Service"], ["paid"], ["curves of the land"], ["crop", "crops"], ["back to grass", "back into grass"], ["bought"], ["grassland"], ["1935 to 1942"], ["200 million"], ["shelterbelts"], ["fall of 1939"], ["drought ended"], ["natural drought into a human disaster"]],
];

const strip = (s) => s.replace(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g, "$1");

/** Paragraph text with bold-word markers, for building the page. */
export const MARKED_PARAGRAPHS = MARKED;
/** Plain standard text, one string per paragraph. */
export const PARAGRAPHS = MARKED.map((p) => strip(p.standard));
/** Plain easier text, one string per paragraph. */
export const EASIER_PARAGRAPHS = MARKED.map((p) => strip(p.easier));

export const SOURCES = [
  { name: "National Weather Service (NOAA), Norman, Oklahoma office, \"The Black Sunday Dust Storm of April 14, 1935\"", url: "https://www.weather.gov/oun/events-19350414" },
  { name: "National Weather Service (NOAA), Dodge City, Kansas office, \"Black Sunday, April 14, 1935\"", url: "https://www.weather.gov/ddc/BlackSunday1935" },
  { name: "Library of Congress, Worlds Revealed blog, \"Climate Migrants of the 1930s Dust Bowl\" (2023)", url: "https://blogs.loc.gov/maps/2023/12/climate-migrants-of-the-1930s-dust-bowl/" },
  { name: "PBS American Experience, \"Surviving the Dust Bowl\" features: \"Black Sunday\", \"Drought\", \"Mass Exodus from the Plains\", and \"Hugh Hammond Bennett\"", url: "https://www.pbs.org/wgbh/americanexperience/features/dust-bowl-black-sunday/" },
  { name: "USDA Natural Resources Conservation Service, \"A Brief History of NRCS\"", url: "https://www.nrcs.usda.gov/about/history/brief-history-nrcs" },
  { name: "USDA Forest Service, Northern Research Station, research highlight on the Prairie States Forestry Project (2018)", url: "https://www.fs.usda.gov/nrs/highlights/2018/307" },
];

/** The reading as the tutor sees it: both versions, with paragraph numbers. */
export function readingForPrompt() {
  return [
    `Title: ${READING_TITLE}`,
    "",
    "Standard version:",
    ...PARAGRAPHS.map((p, i) => `[para ${i + 1}] ${p}`),
    "",
    "Easier version (same facts and paragraph numbers, simpler sentences; some students read this one):",
    ...EASIER_PARAGRAPHS.map((p, i) => `[para ${i + 1}] ${p}`),
    "",
    "Bold words in the reading, with the definitions students see when they tap them:",
    ...Object.values(GLOSSARY).map((g) => `- ${g.term} (para ${g.para}): ${g.def}`),
  ].join("\n");
}
