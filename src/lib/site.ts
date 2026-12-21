export const PRODUCTION_SITE_URL = "https://movethemadam.com";
export const SITE_TITLE = "Move them, Adam.";
export const SITE_DESCRIPTION =
  "We know it's you. Move the fucking coins.";
export const SITE_NAME = "Move Them, Adam";
export const SOCIAL_IMAGE_PATH = "/movethemadam-og.jpg";
export const SOCIAL_IMAGE_URL = `${PRODUCTION_SITE_URL}${SOCIAL_IMAGE_PATH}`;
export const SOCIAL_IMAGE_ALT =
  "Move them, Adam. We know it's you.";

export function allowSearchIndexing(
  vercelEnv = process.env.VERCEL_ENV,
): boolean {
  return vercelEnv === "production";
}
