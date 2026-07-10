/**
 * @param {string | undefined} url
 * @returns {boolean}
 */
export function isAuthRedirectUrl(url) {
  if (!url) {
    return false;
  }

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  const pathname = parsed.pathname.toLowerCase();
  const authMarkers = [
    '/login',
    '/checkpoint',
    '/recover',
    '/two_step_verification',
    '/auth_platform',
  ];

  return authMarkers.some((marker) => pathname.includes(marker));
}

/**
 * @param {string} html
 * @returns {boolean}
 */
export function htmlIndicatesAuthRequired(html) {
  const lower = html.toLowerCase();
  return (
    lower.includes('id="loginform"') ||
    lower.includes('data-testid="royal_login_form"') ||
    lower.includes('name="login"') && lower.includes('log in to facebook')
  );
}

/**
 * Facebook commonly turns an expired or incomplete Marketplace session into
 * a redirect loop before it renders a login document. Treat that as a
 * sign-in requirement so the native app presents the recovery action instead
 * of a misleading scraper failure.
 *
 * @param {unknown} error
 * @returns {boolean}
 */
export function isAuthNavigationFailure(error) {
  const message = error instanceof Error ? error.message : String(error);
  return message.toLowerCase().includes('err_too_many_redirects');
}
