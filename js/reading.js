// The reading: one source of truth for the page check and for the tutor.
// The Worker imports this file, so the tutor only ever sees this text.
// If you change a paragraph here, change the same paragraph in index.html
// (npm run check will tell you if they drift apart).

export const READING_TITLE = "The Dust Bowl: When the sky turned to dirt";

export const PARAGRAPHS = [
  "In the 1930s, a large part of the southern Great Plains became known as the Dust Bowl. The worst-hit area included the panhandles of Oklahoma and Texas and parts of Kansas, Colorado, and New Mexico. This is flat, windy country where rain is never certain. For most of the decade, drought dried out the land, and strong winds picked up loose soil and carried it away. The Dust Bowl happened during the Great Depression, so many families faced two disasters at once: they had little money, and their crops would not grow.",
  "The trouble started years before the dust. For thousands of years, thick prairie grasses covered the Plains. Their deep roots held the soil in place, even in dry years. In the early 1900s, farmers began plowing up that grass to plant wheat. During and after World War I, wheat sold for high prices, and new gasoline tractors let farmers plow much more land than before. Historians call this the \"Great Plow-Up.\" In rainy years, the wheat grew well. But the plowing left the soil with nothing to hold it down.",
  "Then the rain stopped. Drought ruined the wheat crop in 1931, and dust storms began in early 1932. With the grass gone and the wheat dead, bare fields dried into fine powder. People called the biggest storms \"black blizzards\" because the dust could turn day into night. In May 1934, one storm carried Plains dust all the way to Washington, D.C., and New York City, and it dropped grit on ships far out in the Atlantic Ocean.",
  "The worst storm came on April 14, 1935, a day remembered as \"Black Sunday.\" A huge wall of dust rolled across the Plains, and some people said they could not see their own hands. After the storm, a news story by reporter Robert Geiger used the words \"dust bowl,\" and the name stuck. Daily life became a constant fight against dust. Families hung wet sheets over doors and windows and stuffed rags into cracks, but dust still got into food, beds, and lungs. Many people became sick with a lung illness called \"dust pneumonia,\" and many cattle and crops died.",
  "Many families held on and stayed on their farms. Others decided they had to leave. Historians' counts differ, but a common estimate is that about 2.5 million people moved out of the Plains states by 1940, and around 200,000 of them went to California to look for work. Migrants were often called \"Okies,\" even if they came from another state. In California, many found low pay, crowded camps, and people who did not want them there. Writers and musicians told their stories, such as John Steinbeck in his novel The Grapes of Wrath (1939) and Woody Guthrie in his songs.",
  "The government stepped in. Soil scientist Hugh Hammond Bennett warned Congress that the nation was losing its soil. In the spring of 1935, while he was speaking to lawmakers, a dust storm from the Plains darkened the sky over Washington, D.C. On April 27, 1935, President Franklin D. Roosevelt signed a law that created the Soil Conservation Service. Government programs taught farmers, and sometimes paid them, to protect the soil: plowing along the curves of the land, rotating crops, and letting some fields go back to grass. From 1935 to 1942, workers also planted more than 220 million trees in long rows called shelterbelts to slow the wind. When more normal rain returned around 1939 and 1940, the land began to recover. The Dust Bowl left a lasting lesson: the way people treat the land can turn a natural drought into a human disaster.",
];

export const SOURCES = [
  { name: "National Weather Service (NOAA), \"The Black Sunday Dust Storm of April 14, 1935\"", url: "https://www.weather.gov/oun/events-19350414" },
  { name: "PBS American Experience, \"Surviving the Dust Bowl\": \"Black Sunday\", \"Mass Exodus from the Plains\", and \"Hugh Hammond Bennett\"", url: "https://www.pbs.org/wgbh/americanexperience/features/dust-bowl-black-sunday/" },
  { name: "USDA Natural Resources Conservation Service, \"A Brief History of NRCS\" and \"Hugh Hammond Bennett\"", url: "https://www.nrcs.usda.gov/about/history/brief-history-nrcs" },
  { name: "Library of Congress, Worlds Revealed blog, \"Climate Migrants of the 1930s Dust Bowl\" (2023)", url: "https://blogs.loc.gov/maps/2023/12/climate-migrants-of-the-1930s-dust-bowl/" },
  { name: "USDA Forest Service, Northern Research Station, research highlight on the Prairie States Forestry Project (2018)", url: "https://www.fs.usda.gov/nrs/highlights/2018/307" },
  { name: "National Drought Mitigation Center, University of Nebraska–Lincoln, \"The Dust Bowl\"", url: "https://drought.unl.edu/dustbowl/" },
];

/** The reading as the tutor sees it, with paragraph numbers. */
export function readingForPrompt() {
  return [
    `Title: ${READING_TITLE}`,
    "",
    ...PARAGRAPHS.map((p, i) => `[para ${i + 1}] ${p}`),
  ].join("\n");
}
