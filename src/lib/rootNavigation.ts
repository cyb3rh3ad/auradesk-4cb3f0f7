export const shouldRedirectFromRootToAuth = (
  isStandalone: boolean,
  showLanding: boolean,
): boolean => isStandalone && !showLanding;
