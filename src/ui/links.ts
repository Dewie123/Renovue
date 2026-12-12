// Places outside the app that it sends people to. In the installed app the main process opens
// them in the computer's own browser (electron/main.cjs allows only the sites listed there).

/** The app's community: questions, finished designs, ideas for the app. */
export const REDDIT_URL = 'https://www.reddit.com/r/Renovue/';
export const REDDIT_NAME = 'r/Renovue';

export function openExternal(url: string) {
  window.open(url, '_blank', 'noopener,noreferrer');
}
