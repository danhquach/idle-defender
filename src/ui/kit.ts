// The UI kit's buttons (design §15, ID-056): primary and secondary.

export const BUTTON_VARIANTS = ['primary', 'secondary'] as const;
export type ButtonVariant = (typeof BUTTON_VARIANTS)[number];

/** Puts `button` in `variant`. Safe to call again on the same button. */
export function setVariant(button: HTMLButtonElement, variant: ButtonVariant): void {
  for (const v of BUTTON_VARIANTS) button.classList.toggle(`btn-${v}`, v === variant);
}
