// import {PlaywrightCrawler} from 'crawlee';

// export function createCrawler(requestHandler){
//     return new PlaywrightCrawler({
//         maxConcurrency: 1, //nbr max de page à traité en meme temps
//         maxRequestRetries: 2, //si 1 page plante, il essai 2 avant de laisser
//         maxRequestsPerCrawl: 20000,
//         requestHandlerTimeoutSecs: 160, // Donne 60 secondes à la page pour charger
//         requestHandler,//fonction qui sera exécuté
//         failedRequestHandler({request}) {
//             console.log(`Impossible de scraper: ${request.url}`);
//         }
//     });
// }



// import { PlaywrightCrawler } from "crawlee";

// export function createCrawler(requestHandler, options = {}) {
//   return new PlaywrightCrawler({
//     requestHandler,
//     launchContext: {
//       useChrome: true,
//       userDataDir: "./chrome-profile", // ajouter chrome-profile au .gitignore
//       launchOptions: {
//         headless: false,
//         ignoreDefaultArgs: ["--enable-automation"],
//         args: ["--disable-blink-features=AutomationControlled"],
//       },
//     },
//     browserPoolOptions: { useFingerprints: false },
//     sessionPoolOptions: { blockedStatusCodes: [] },
//     postNavigationHooks: [
//       async ({ handleCloudflareChallenge }) => {
//         await handleCloudflareChallenge();
//       },
//     ],
//     maxConcurrency: 1,
//     maxRequestsPerMinute: 10, // relever après validation
//     navigationTimeoutSecs: 90,
//     requestHandlerTimeoutSecs: 180,
//     failedRequestHandler({ request }) {
//       console.log(`Impossible de scraper: ${request.url}`);
//     },
//     ...options,
//   });
// }




import { PlaywrightCrawler } from "crawlee";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function createCrawler(requestHandler, options = {}) {
  // Récupération des options personnalisées
  const {
    launchContext: customLaunchContext = {},
    browserPoolOptions: customBrowserPoolOptions = {},
    sessionPoolOptions: customSessionPoolOptions = {},
    postNavigationHooks: customPostNavigationHooks = [],
    ...customOptions
  } = options;

  const crawler = new PlaywrightCrawler({
    // Options générales
    maxConcurrency: 1,
    maxRequestsPerCrawl: 10,
    maxRequestsPerMinute: 10,
    navigationTimeoutSecs: 90,
    requestHandlerTimeoutSecs: 180,

    failedRequestHandler: ({ request }) => {
      console.log(`Impossible de scraper : ${request.url}`);
    },

    ...customOptions,

    // Gestion du navigateur Chrome
    launchContext: {
      ...customLaunchContext,

      useChrome: customLaunchContext.useChrome ?? true,
      userDataDir: customLaunchContext.userDataDir ?? "./chrome-profile",

      launchOptions: {
        headless: false,
        ignoreDefaultArgs: ["--enable-automation"],
        args: ["--disable-blink-features=AutomationControlled"],
        ...customLaunchContext.launchOptions,
      },
    },

    // Gestion du Browser Pool
    browserPoolOptions: {
      useFingerprints: false,
      retireBrowserAfterPageCount: 10000,
      ...customBrowserPoolOptions,
    },

    // Gestion des sessions
    sessionPoolOptions: {
      blockedStatusCodes: [],
      ...customSessionPoolOptions,
    },

    // Gestion des challenges Cloudflare
    postNavigationHooks: [
      async ({ handleCloudflareChallenge }) => {
        await handleCloudflareChallenge();
      },
      ...customPostNavigationHooks,
    ],

    // Fonction de traitement des requêtes
    requestHandler,
  });

  // Conservation de la méthode run originale
  const originalRun = crawler.run.bind(crawler);

  // Ajout d'un délai avant chaque lancement
  crawler.run = async (...args) => {
    await sleep(10000);

    return originalRun(...args);
  };

  return crawler;
}