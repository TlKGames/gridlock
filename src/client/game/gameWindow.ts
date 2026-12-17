// Input hint only. The desktop host disables its own menu accelerators.
export const gameWindow = () => typeof navigator !== 'undefined' && !!navigator.userAgent?.includes(' GridlockWindow/1');
